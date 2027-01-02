"""Analisi delle attività del singolo utente (viste desktop /analysis)."""
from bisect import bisect_left
from datetime import timedelta
from typing import Dict, List, Optional

import polyline
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from app.activity_streams import (
    ActivityStream, StreamsUnavailable, activity_source, get_or_fetch_streams, time_weighted_mean,
)
from app.auth_helpers import get_current_user
from app.database import get_session
from app.insights import analyze
from app.models import Activity, User

router = APIRouter()

BEST_EFFORT_DISTANCES = (400, 1000, 5000, 10000, 21097.5, 42195)
SPLIT_M = 1000
MIN_LAST_SPLIT_M = 50
# Variazioni di quota sotto questa soglia sono rumore del sensore
ELEVATION_NOISE_M = 2


def category(activity_type: Optional[str]) -> str:
    """Riporta i tipi delle varie fonti (trail_running, TrailRun, ...) a poche categorie."""
    t = (activity_type or "").lower()
    if "trail" in t:
        return "trail"
    if "run" in t:
        return "run"
    if "hik" in t or "walk" in t:
        return "hike"
    if "bik" in t or "cycl" in t or "ride" in t:
        return "ride"
    return "other"


def summarize(
    activity: Activity, duration_s=None, avg_hr=None, max_hr=None, avg_power=None, avg_cadence=None, has_streams=False,
) -> dict:
    distance = activity.distance or 0
    # Durata: colonna dedicata se esiste, poi serie, poi distanza / velocità media
    duration = getattr(activity, "duration", None) or duration_s
    if not duration and distance and activity.avg_speed:
        duration = distance / activity.avg_speed
    return {
        "id": activity.id,
        "name": activity.name,
        "category": category(activity.activity_type),
        "activity_type": activity.activity_type,
        "date": activity.date.isoformat(),
        "distance_m": distance,
        "duration_s": duration,
        "elevation_gain_m": activity.elevation,
        "avg_speed_mps": activity.avg_speed or (distance / duration if duration and distance else None),
        "avg_hr": getattr(activity, "avg_hr", None) or avg_hr,
        "max_hr": getattr(activity, "max_hr", None) or max_hr,
        "avg_power": avg_power,
        "avg_cadence": avg_cadence,
        "source": activity_source(activity),
        "has_streams": has_streams,
    }


def value_at(xs: List[float], ys: List[float], x: float) -> float:
    """Interpolazione lineare con xs non decrescente e x dentro l'intervallo."""
    i = bisect_left(xs, x)
    if i == 0:
        return ys[0]
    x0, x1 = xs[i - 1], xs[i]
    return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - x0) / (x1 - x0)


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


def compute_best_efforts(data: dict) -> List[dict]:
    """Tratto continuo più veloce per ciascuna distanza classica."""
    time_s, dist = data["time_s"], data["distance_m"]
    efforts = []
    for target in BEST_EFFORT_DISTANCES:
        best = None
        for i, d in enumerate(dist):
            if d + target > dist[-1]:
                break
            duration = value_at(dist, time_s, d + target) - time_s[i]
            if best is None or duration < best[0]:
                best = (duration, d - dist[0])
        if best:
            efforts.append({
                "distance_m": target,
                "duration_s": best[0],
                "pace_s_km": best[0] / target * 1000,
                "start_m": best[1],
            })
    return efforts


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


@router.get("/activities")
def list_activities(db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    rows = db.exec(
        select(
            Activity, ActivityStream.activity_id, ActivityStream.duration_s,
            ActivityStream.avg_hr, ActivityStream.max_hr, ActivityStream.avg_power, ActivityStream.avg_cadence,
        )
        .join(ActivityStream, ActivityStream.activity_id == Activity.id, isouter=True)
        .where(Activity.user_id == current_user.id)
        .order_by(Activity.date)
    ).all()
    return [
        summarize(act, *measures, has_streams=stream_id is not None)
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

    result = {"streams": None, "streams_error": None, "splits": [], "best_efforts": [], "analysis": None}
    row = None
    try:
        row = get_or_fetch_streams(activity, current_user, db)
    except StreamsUnavailable as e:
        result["streams_error"] = str(e)
    if row:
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
        *((row.duration_s, row.avg_hr, row.max_hr, row.avg_power, row.avg_cadence) if row else ()),
        has_streams=row is not None,
    )
    result["polyline"] = activity.summary_polyline
    return result
