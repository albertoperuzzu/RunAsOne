"""Analisi delle attività del singolo utente (viste desktop /analysis)."""
import time
from bisect import bisect_left
from datetime import timedelta
from typing import Dict, List, Optional

import polyline
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from app.activity_streams import (
    ActivityStream, StreamsUnavailable, activity_source, get_or_fetch_streams, time_weighted_mean,
)
from app.auth_helpers import get_current_user
from app.database import get_session
from app.insights import analyze
from app.models import Activity, TrainingThreshold, User
from app.training import (
    category, compute_best_efforts, fill_metrics, get_threshold, is_current, training_load, value_at, zone_seconds,
)

router = APIRouter()

SPLIT_M = 1000
MIN_LAST_SPLIT_M = 50
# Variazioni di quota sotto questa soglia sono rumore del sensore
ELEVATION_NOISE_M = 2
# Le serie già salvate senza misure si completano un po' per volta, all'apertura dell'elenco
METRICS_BUDGET_S = 4


def summarize(
    activity: Activity, duration_s=None, avg_hr=None, max_hr=None, avg_power=None, avg_cadence=None, metrics=None,
    has_streams=False, threshold=None,
) -> dict:
    distance = activity.distance or 0
    # Durata: colonna dedicata se esiste, poi serie, poi distanza / velocità media
    duration = getattr(activity, "duration", None) or duration_s
    if not duration and distance and activity.avg_speed:
        duration = distance / activity.avg_speed
    kind = category(activity.activity_type)
    avg_speed = activity.avg_speed or (distance / duration if duration and distance else None)
    avg_hr = activity.avg_hr or avg_hr
    return {
        "id": activity.id,
        "name": activity.name,
        "category": kind,
        "date": activity.date.isoformat(),
        "distance_m": distance,
        "duration_s": duration,
        "elevation_gain_m": activity.elevation,
        "avg_speed_mps": avg_speed,
        "avg_hr": avg_hr,
        "max_hr": getattr(activity, "max_hr", None) or max_hr,
        "avg_power": avg_power,
        "avg_cadence": avg_cadence,
        "source": activity_source(activity),
        "has_streams": has_streams,
        "load": training_load(kind, duration, metrics, avg_speed, avg_hr, threshold) if threshold else None,
        "zones": zone_seconds(metrics, threshold) if threshold else None,
        # Tempo migliore per distanza (metri -> secondi). None: dettagli mancanti o attività non di corsa
        "efforts": metrics.get("efforts") if is_current(metrics) else None,
    }


def elevation_change(altitude, start: int, end: int):
    """(salita, discesa) in metri, ignorando le oscillazioni sotto soglia."""
    up = down = 0.0
    ref = None
    for v in altitude[start:end]:
        if v is None:
            continue
        if ref is None:
            ref = v
        elif abs(v - ref) >= ELEVATION_NOISE_M:
            if v > ref:
                up += v - ref
            else:
                down += ref - v
            ref = v
    return up, down


def compute_splits(data: dict) -> List[dict]:
    time_s, dist = data["time_s"], data["distance_m"]
    hr, alt, cad = data.get("heart_rate"), data.get("altitude_m"), data.get("cadence_spm")
    splits = []
    start_d = dist[0]
    while dist[-1] - start_d >= MIN_LAST_SPLIT_M:
        end_d = min(start_d + SPLIT_M, dist[-1])
        length = end_d - start_d
        duration = value_at(dist, time_s, end_d) - value_at(dist, time_s, start_d)
        i, j = bisect_left(dist, start_d), bisect_left(dist, end_d) + 1
        up, down = elevation_change(alt, i, j) if alt else (None, None)
        splits.append({
            "index": len(splits) + 1,
            "start_m": start_d - dist[0],
            "distance_m": length,
            "duration_s": duration,
            "pace_s_km": duration / length * 1000,
            "elevation_gain_m": up,
            "elevation_loss_m": down,
            "avg_hr": time_weighted_mean(time_s, hr, i, j) if hr else None,
            "avg_cadence": time_weighted_mean(time_s, cad, i, j) if cad else None,
        })
        start_d = end_d
    return splits


def similar_runs(activity: Activity, db: Session) -> List[dict]:
    """Uscite dei 90 giorni precedenti con distanza (±20%) e salita al km (±10 m) paragonabili."""
    if not activity.distance or not activity.avg_speed:
        return []
    rows = db.exec(
        select(Activity, ActivityStream.avg_hr)
        .join(ActivityStream, ActivityStream.activity_id == Activity.id, isouter=True)
        .where(
            Activity.user_id == activity.user_id, Activity.id != activity.id, Activity.avg_speed > 0,
            Activity.date < activity.date, Activity.date >= activity.date - timedelta(days=90),
            Activity.distance >= activity.distance * 0.8, Activity.distance <= activity.distance * 1.2,
        )
    ).all()

    def climb(a):
        return (a.elevation or 0) / a.distance * 1000

    return [
        {"speed_mps": a.avg_speed, "avg_hr": getattr(a, "avg_hr", None) or avg_hr}
        for a, avg_hr in rows
        if category(a.activity_type) == category(activity.activity_type) and abs(climb(a) - climb(activity)) <= 10
    ]


class ThresholdIn(BaseModel):
    """None = usa la stima."""
    pace_s_km: Optional[float] = Field(default=None, ge=150, le=720)
    hr: Optional[float] = Field(default=None, ge=100, le=220)


@router.get("/threshold")
def read_threshold(db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return get_threshold(current_user.id, db)


@router.put("/threshold")
def save_threshold(
    payload: ThresholdIn,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    row = db.get(TrainingThreshold, user_id) or TrainingThreshold(user_id=user_id)
    row.pace_s_km, row.hr = payload.pace_s_km, payload.hr
    db.add(row)
    db.commit()
    return get_threshold(user_id, db)


def complete_metrics(user_id: int, db: Session):
    """Dalla più recente, perché la soglia si stima sugli ultimi 90 giorni."""
    found = db.exec(
        select(Activity.id, Activity.activity_type, ActivityStream.metrics)
        .join(ActivityStream, ActivityStream.activity_id == Activity.id)
        .where(Activity.user_id == user_id)
        .order_by(Activity.date.desc())
    ).all()
    kinds = {i: category(t) for i, t, metrics in found if not is_current(metrics)}
    deadline = time.monotonic() + METRICS_BUDGET_S
    for activity_id in kinds:
        if time.monotonic() > deadline:
            break
        fill_metrics([db.get(ActivityStream, activity_id)], kinds, db)


@router.get("/activities")
def list_activities(db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    user_id = current_user.id
    complete_metrics(user_id, db)
    threshold = get_threshold(user_id, db)
    rows = db.exec(
        select(
            Activity, ActivityStream.activity_id, ActivityStream.duration_s,
            ActivityStream.avg_hr, ActivityStream.max_hr, ActivityStream.avg_power, ActivityStream.avg_cadence,
            ActivityStream.metrics,
        )
        .join(ActivityStream, ActivityStream.activity_id == Activity.id, isouter=True)
        .where(Activity.user_id == user_id)
        .order_by(Activity.date)
    ).all()
    return [
        summarize(act, *measures, has_streams=stream_id is not None, threshold=threshold)
        for act, stream_id, *measures in rows
    ]


@router.get("/routes")
def routes(
    ids: List[int] = Query(max_length=12),
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> Dict[int, List[List[float]]]:
    """Tracce ridotte a un centinaio di punti, per le miniature."""
    rows = db.exec(
        select(Activity.id, Activity.summary_polyline)
        .where(Activity.user_id == current_user.id, Activity.id.in_(ids), Activity.summary_polyline.is_not(None))
    ).all()
    out = {}
    for activity_id, encoded in rows:
        points = polyline.decode(encoded)
        step = max(1, len(points) // 100)
        out[activity_id] = [list(p) for p in points[::step]] + [list(points[-1])]
    return out


@router.get("/activities/{activity_id}")
def activity_detail(
    activity_id: int,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    activity = db.exec(
        select(Activity).where(Activity.id == activity_id, Activity.user_id == current_user.id)
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Attività non trovata")

    result = {"streams": None, "streams_error": None, "splits": [], "best_efforts": [], "analysis": None,
              "threshold": get_threshold(current_user.id, db)}
    row = None
    try:
        row = get_or_fetch_streams(activity, current_user, db)
    except StreamsUnavailable as e:
        result["streams_error"] = str(e)
    if row:
        if not is_current(row.metrics):
            fill_metrics([row], {row.activity_id: category(activity.activity_type)}, db)
        result.update(
            streams=row.data,
            splits=compute_splits(row.data),
            best_efforts=compute_best_efforts(row.data),
            analysis=analyze(
                row.data,
                on_foot=category(activity.activity_type) in ("run", "trail"),
                similar=similar_runs(activity, db),
                this={"speed_mps": activity.avg_speed, "avg_hr": row.avg_hr} if activity.avg_speed else None,
            ),
        )
    result["activity"] = summarize(
        activity,
        *((row.duration_s, row.avg_hr, row.max_hr, row.avg_power, row.avg_cadence, row.metrics) if row else ()),
        has_streams=row is not None,
        threshold=result["threshold"],
    )
    result["polyline"] = activity.summary_polyline
    return result
