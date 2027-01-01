"""Ricezione degli allenamenti di Apple Salute.

Salute si legge solo da un'app iOS (HealthKit). L'app fa login su RunAsOne come il sito e invia
qui i nuovi allenamenti; può reinviarli senza creare doppioni (vale l'UUID di HealthKit).
A differenza di Strava, questi dati si salvano e contano per team e classifiche.
"""
from datetime import datetime, timedelta
from typing import Literal, Optional

import polyline as polyline_encoder
from fastapi import APIRouter, Depends
from pydantic import AwareDatetime, BaseModel, Field, model_validator
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, User

router = APIRouter()

SOURCE = "apple_health"
NAMES = {"running": "Corsa", "hiking": "Escursione"}
# Garmin Connect scrive in Salute gli stessi allenamenti che già importiamo da Garmin
IGNORED_ORIGINS = ("com.garmin.",)
SAME_WORKOUT = timedelta(minutes=5)


class RoutePoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    altitude: Optional[float] = None


class Workout(BaseModel):
    uuid: str = Field(min_length=1, max_length=64)
    type: Literal["running", "hiking"]
    start: AwareDatetime  # con il fuso di dove si è corso
    end: AwareDatetime
    origin: str = ""      # bundle id dell'app che ha registrato l'allenamento
    name: Optional[str] = Field(default=None, max_length=200)
    duration: float = Field(gt=0)                     # secondi in movimento
    distance: float = Field(ge=0, le=1_000_000)       # metri
    elevation: Optional[float] = Field(default=None, ge=0)
    avg_hr: Optional[float] = Field(default=None, gt=0, lt=300)
    max_hr: Optional[float] = Field(default=None, gt=0, lt=300)
    max_speed: Optional[float] = Field(default=None, ge=0, lt=50)  # m/s
    route: list[RoutePoint] = Field(default_factory=list, max_length=50_000)

    @model_validator(mode="after")
    def check_times(self):
        if self.end <= self.start:
            raise ValueError("end deve essere dopo start")
        return self


class WorkoutBatch(BaseModel):
    workouts: list[Workout] = Field(max_length=50)


def _to_activity(w: Workout, user_id: int) -> Activity:
    points = [(p.lat, p.lng) for p in w.route]
    altitudes = [p.altitude for p in w.route if p.altitude is not None]
    return Activity(
        source=SOURCE,
        external_id=w.uuid,
        user_id=user_id,
        name=w.name or NAMES[w.type],
        activity_type=w.type,
        date=w.start.replace(tzinfo=None),  # ora locale, come per Garmin
        duration=w.duration,
        distance=w.distance,
        elevation=w.elevation,
        avg_speed=w.distance / w.duration,
        max_speed=w.max_speed,
        avg_hr=w.avg_hr,
        max_hr=w.max_hr,
        elev_high=max(altitudes, default=None),
        start_act=list(points[0]) if points else None,
        end_act=list(points[-1]) if points else None,
        summary_polyline=polyline_encoder.encode(points) if len(points) > 1 else None,
    )


def _already_present(w: Workout, user_id: int, db: Session) -> bool:
    start = w.start.replace(tzinfo=None)
    return db.exec(
        select(Activity.id).where(
            Activity.user_id == user_id,
            (Activity.external_id == w.uuid)
            | Activity.date.between(start - SAME_WORKOUT, start + SAME_WORKOUT),
        )
    ).first() is not None


@router.post("/workouts")
def import_workouts(
    batch: WorkoutBatch,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    imported = 0
    for w in batch.workouts:
        if w.origin.startswith(IGNORED_ORIGINS) or _already_present(w, user_id, db):
            continue
        db.add(_to_activity(w, user_id))
        try:
            db.commit()
            imported += 1
        except IntegrityError:
            db.rollback()  # stesso allenamento inviato due volte in contemporanea
    return {"imported": imported, "skipped": len(batch.workouts) - imported}
