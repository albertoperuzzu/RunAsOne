"""Ricezione degli allenamenti di Apple Salute.

Salute si legge solo da un'app iOS (HealthKit): è quella in ios/. Fa login su RunAsOne come il
sito e invia qui un allenamento alla volta. Lo stesso allenamento può arrivare più volte, perché
l'orologio consegna percorso e battito anche dopo: vale l'UUID di HealthKit e si aggiorna.
A differenza di Strava, questi dati si salvano e contano per team e classifiche.
"""
from bisect import bisect_right
from datetime import timedelta
from math import cos, hypot, radians
from typing import List, Literal, Optional, Tuple

import polyline as polyline_encoder
from fastapi import APIRouter, Depends
from pydantic import AwareDatetime, BaseModel, Field, model_validator
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.activity_streams import Streams, StreamsUnavailable, save_streams
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, User

router = APIRouter()

SOURCE = "apple_health"
NAMES = {"running": "Corsa", "hiking": "Escursione"}
# Garmin Connect scrive in Salute gli stessi allenamenti che già importiamo da Garmin
IGNORED_ORIGINS = ("com.garmin.",)
SAME_WORKOUT = timedelta(minutes=5)

MAX_POINTS = 2000           # come le serie Garmin
ROUTE_TOLERANCE = 4         # metri: la traccia finisce negli elenchi, va tenuta leggera
MAX_GAP = 30                # secondi senza campioni oltre i quali la serie resta vuota
SPEED_WINDOW = 10           # secondi prima e dopo, se la velocità va ricavata dalla distanza


Seconds = List[float]  # secondi trascorsi dall'inizio, pause comprese


def _check_lengths(*lists):
    if len({len(x) for x in lists}) > 1:
        raise ValueError("Le liste devono avere la stessa lunghezza")


class Samples(BaseModel):
    """Campioni istantanei: battito, velocità, potenza."""
    t: Seconds = Field(default_factory=list, max_length=100_000)
    v: List[float] = Field(default_factory=list, max_length=100_000)

    @model_validator(mode="after")
    def check(self):
        _check_lengths(self.t, self.v)
        return self


class Amounts(BaseModel):
    """Quantità accumulate in un intervallo: metri, passi."""
    start: Seconds = Field(default_factory=list, max_length=100_000)
    end: Seconds = Field(default_factory=list, max_length=100_000)
    v: List[float] = Field(default_factory=list, max_length=100_000)

    @model_validator(mode="after")
    def check(self):
        _check_lengths(self.start, self.end, self.v)
        return self


class Route(BaseModel):
    t: Seconds = Field(default_factory=list, max_length=100_000)
    lat: List[float] = Field(default_factory=list, max_length=100_000)
    lng: List[float] = Field(default_factory=list, max_length=100_000)
    alt: List[float] = Field(default_factory=list, max_length=100_000)

    @model_validator(mode="after")
    def check(self):
        _check_lengths(self.t, self.lat, self.lng, self.alt)
        if any(abs(x) > 90 for x in self.lat) or any(abs(x) > 180 for x in self.lng):
            raise ValueError("Coordinate non valide")
        return self


class Workout(BaseModel):
    uuid: str = Field(min_length=1, max_length=64)
    type: Literal["running", "hiking"]
    start: AwareDatetime  # con il fuso di dove si è corso
    end: AwareDatetime
    origin: str = ""      # bundle id dell'app che ha registrato l'allenamento
    duration: float = Field(gt=0)                     # secondi, pause escluse
    distance: float = Field(ge=0, le=1_000_000)       # metri
    elevation: Optional[float] = Field(default=None, ge=0)
    avg_hr: Optional[float] = Field(default=None, gt=0, lt=300)
    max_hr: Optional[float] = Field(default=None, gt=0, lt=300)
    pauses: List[Tuple[float, float]] = Field(default_factory=list, max_length=10_000)
    route: Route = Field(default_factory=Route)
    heart_rate: Samples = Field(default_factory=Samples)
    speed: Samples = Field(default_factory=Samples)
    power: Samples = Field(default_factory=Samples)
    meters: Amounts = Field(default_factory=Amounts)
    steps: Amounts = Field(default_factory=Amounts)

    @model_validator(mode="after")
    def check_times(self):
        if self.end <= self.start:
            raise ValueError("end deve essere dopo start")
        return self


# ── Serie ───────────────────────────────────────────────────────────────────

def _active_clock(pauses):
    """Da secondi trascorsi a secondi di attività. None se il momento cade in una pausa."""
    merged = []
    for start, end in sorted(p for p in pauses if p[1] > p[0]):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])

    starts, ends, before = [], [], []  # before: pausa accumulata prima di ogni pausa
    total = 0.0
    for start, end in merged:
        starts.append(start)
        ends.append(end)
        before.append(total)
        total += end - start

    def clock(t: float, inside=None) -> Optional[float]:
        i = bisect_right(starts, t) - 1
        if i < 0:
            return t
        if starts[i] < t < ends[i]:
            return starts[i] - before[i] if inside == "clamp" else None
        return t - before[i] - (min(t, ends[i]) - starts[i])

    return clock


def _interpolate(ts, vs, grid, max_gap=None):
    """Valori sulla griglia. Con max_gap, None dove mancano campioni vicini."""
    out = []
    for t in grid:
        i = bisect_right(ts, t)
        if i == 0 or i == len(ts):
            j = 0 if i == 0 else -1
            near = bool(ts) and (max_gap is None or abs(ts[j] - t) <= max_gap / 2)
            out.append(vs[j] if near else None)
            continue
        t0, t1 = ts[i - 1], ts[i]
        if max_gap is not None and t1 - t0 > max_gap:
            out.append(None)
            continue
        share = (t - t0) / (t1 - t0) if t1 > t0 else 0
        out.append(vs[i - 1] + (vs[i] - vs[i - 1]) * share)
    return out


def build_streams(w: Workout) -> Streams:
    """Porta campioni con orari diversi su un'unica griglia di secondi di attività."""
    clock = _active_clock(w.pauses)
    total = clock((w.end - w.start).total_seconds(), inside="clamp")

    # Distanza cumulata alla fine di ogni intervallo
    dist_t, dist_v, covered = [0.0], [0.0], 0.0
    for end, meters in sorted(zip(w.meters.end, w.meters.v)):
        covered += max(meters, 0)
        t = clock(end, inside="clamp")
        if t > dist_t[-1]:
            dist_t.append(t)
            dist_v.append(covered)
        else:
            dist_v[-1] = covered
    if len(dist_t) < 2 or total <= 1:
        raise StreamsUnavailable("Questa attività non ha dati di tempo e distanza.")

    step = max(1.0, total / (MAX_POINTS - 1))
    grid = [i * step for i in range(int(total / step) + 1)]

    def column(ts, vs):
        pairs = sorted((a, v) for a, v in ((clock(t), v) for t, v in zip(ts, vs)) if a is not None)
        return _interpolate([p[0] for p in pairs], [p[1] for p in pairs], grid, MAX_GAP)

    speed = column(w.speed.t, w.speed.v)
    if all(v is None for v in speed):
        ahead = _interpolate(dist_t, dist_v, [min(t + SPEED_WINDOW, total) for t in grid])
        behind = _interpolate(dist_t, dist_v, [max(t - SPEED_WINDOW, 0) for t in grid])
        speed = [(a - b) / (min(t + SPEED_WINDOW, total) - max(t - SPEED_WINDOW, 0))
                 for t, a, b in zip(grid, ahead, behind)]

    cadence_t, cadence_v = [], []
    for start, end, steps in zip(w.steps.start, w.steps.end, w.steps.v):
        a, b = clock(start, inside="clamp"), clock(end, inside="clamp")
        if b > a and steps / (b - a) * 60 < 300:
            cadence_t.append((start + end) / 2)
            cadence_v.append(steps / (b - a) * 60)

    def rounded(values, digits):
        return [round(v, digits) if v is not None else None for v in values]

    return {
        "time_s": rounded(grid, 1),
        "distance_m": rounded(_interpolate(dist_t, dist_v, grid), 1),
        "altitude_m": rounded(column(w.route.t, w.route.alt), 1),
        "heart_rate": rounded(column(w.heart_rate.t, w.heart_rate.v), 0),
        "cadence_spm": rounded(column(cadence_t, cadence_v), 0),
        "speed_mps": rounded(speed, 3),
        "power_w": rounded(column(w.power.t, w.power.v), 0),
        "lat": rounded(column(w.route.t, w.route.lat), 6),
        "lng": rounded(column(w.route.t, w.route.lng), 6),
    }


def simplify(points: List[Tuple[float, float]]) -> List[Tuple[float, float]]:
    """Douglas-Peucker: toglie i punti che spostano la traccia meno di ROUTE_TOLERANCE metri."""
    k = cos(radians(points[0][0]))
    flat = [(lng * 111_320 * k, lat * 111_320) for lat, lng in points]
    keep = {0, len(points) - 1}
    todo = [(0, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        (ax, ay), (bx, by) = flat[a], flat[b]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        far, at = ROUTE_TOLERANCE, None
        for i in range(a + 1, b):
            px, py = flat[i][0] - ax, flat[i][1] - ay
            t = min(1.0, max(0.0, (px * dx + py * dy) / length)) if length else 0
            d = hypot(px - t * dx, py - t * dy)
            if d > far:
                far, at = d, i
        if at is not None:
            keep.add(at)
            todo += [(a, at), (at, b)]
    return [points[i] for i in sorted(keep)]


# ── Salvataggio ─────────────────────────────────────────────────────────────

def _fill(activity: Activity, w: Workout):
    activity.duration = w.duration
    activity.distance = w.distance
    activity.elevation = w.elevation
    activity.avg_speed = w.distance / w.duration
    activity.avg_hr = w.avg_hr
    activity.max_hr = w.max_hr
    if w.speed.v:
        activity.max_speed = max(w.speed.v)
    points = list(zip(w.route.lat, w.route.lng))
    if len(points) > 1:
        activity.summary_polyline = polyline_encoder.encode(simplify(points))
        activity.start_act, activity.end_act = list(points[0]), list(points[-1])
        activity.elev_high = max(w.route.alt)


def _find(w: Workout, user_id: int, db: Session) -> Optional[Activity]:
    return db.exec(
        select(Activity).where(
            Activity.user_id == user_id, Activity.source == SOURCE, Activity.external_id == w.uuid
        )
    ).first()


def _recorded_elsewhere(w: Workout, user_id: int, db: Session) -> bool:
    """La stessa corsa da un'altra app o da Garmin. Il riscaldamento salvato a parte non conta:
    due corse sono la stessa se si sovrappongono per più di metà della più breve."""
    start = w.start.replace(tzinfo=None)
    end = w.end.replace(tzinfo=None)
    nearby = db.exec(
        select(Activity).where(
            Activity.user_id == user_id, Activity.date > start - timedelta(days=1), Activity.date < end,
        )
    ).all()
    for other in nearby:
        seconds = other.duration or (other.distance / other.avg_speed if other.distance and other.avg_speed else 0)
        if not seconds:
            if abs(other.date - start) <= SAME_WORKOUT:
                return True
            continue
        overlap = (min(end, other.date + timedelta(seconds=seconds)) - max(start, other.date)).total_seconds()
        if overlap > min(w.duration, seconds) / 2:
            return True
    return False


@router.post("/workouts")
def import_workout(
    w: Workout,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    activity = _find(w, user_id, db)
    result = "updated"
    if activity is None:
        if w.origin.startswith(IGNORED_ORIGINS) or _recorded_elsewhere(w, user_id, db):
            return {"result": "skipped"}
        result = "imported"
        activity = Activity(
            source=SOURCE,
            external_id=w.uuid,
            user_id=user_id,
            name=NAMES[w.type],
            activity_type=w.type,
            date=w.start.replace(tzinfo=None),  # ora locale, come per Garmin
        )
    _fill(activity, w)
    db.add(activity)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # stesso allenamento inviato due volte in contemporanea
        return {"result": "skipped"}
    try:
        save_streams(db, activity, SOURCE, build_streams(w))
    except StreamsUnavailable:
        pass  # resta il riepilogo
    return {"result": result}
