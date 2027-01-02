"""Attività Strava lette in diretta e restituite solo al proprietario.

Non salvarle in Activity: team e classifiche leggono da lì, e la policy di Strava
vieta sia di mostrarle ad altri utenti sia di archiviarle.
"""
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlmodel import Session

from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import User
from app.strava_auth import TIMEOUT, drop_connection, get_valid_connection

router = APIRouter()

# Strava cambia indirizzo base entro il 1 giugno 2027: basta impostare la variabile.
API_BASE = os.getenv("STRAVA_API_BASE") or "https://www.strava.com/api/v3"
SPORT_TYPES = {"Run", "TrailRun", "Hike", "MountainBikeRide"}  # da Garmin arriva anche la bici da strada
PER_PAGE = 30


def _to_activity(a: dict) -> dict:
    return {
        "id": a["id"],
        "name": a.get("name") or "Attività",
        "sport_type": a.get("sport_type"),
        "date": a.get("start_date_local"),
        "distance": a.get("distance") or 0,           # metri
        "elevation": a.get("total_elevation_gain"),   # metri
        "duration": a.get("moving_time"),             # secondi
        "avg_hr": a.get("average_heartrate"),
        "summary_polyline": (a.get("map") or {}).get("summary_polyline") or None,
        "device_name": a.get("device_name"),
        "url": f"https://www.strava.com/activities/{a['id']}",
    }


@router.get("/activities")
def list_activities(
    response: Response,
    page: int = Query(default=1, ge=1),
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    conn = get_valid_connection(current_user, db)
    try:
        res = httpx.get(
            f"{API_BASE}/athlete/activities",
            headers={"Authorization": f"Bearer {conn.access_token}"},
            params={"page": page, "per_page": PER_PAGE},
            timeout=TIMEOUT,
        )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Strava non risponde. Riprova più tardi.")

    if res.status_code == 401:
        drop_connection(conn, db)
    if res.status_code == 429:
        raise HTTPException(status_code=429, detail="Limite di richieste Strava raggiunto. Riprova tra 15 minuti.")
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail="Errore nella lettura delle attività da Strava.")

    batch = res.json()
    response.headers["Cache-Control"] = "no-store"
    return {
        "activities": [_to_activity(a) for a in batch if a.get("sport_type") in SPORT_TYPES],
        "has_more": len(batch) == PER_PAGE,
    }
