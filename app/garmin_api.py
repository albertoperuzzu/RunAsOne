from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
from app.database import get_session
from app.activity_streams import ActivityStream
from app.paths import _build_gpx
from app.models import User, Activity
from app.db_utils import save_activities
from sqlmodel import Session, select
from app.auth_helpers import get_current_user
from app.garmin_auth import get_garmin_client, persist_refreshed_tokens
from datetime import date, timedelta
from typing import Optional
import gpxpy
import polyline as polyline_encoder
import garminconnect

router = APIRouter()

GARMIN_ACTIVITY_TYPES = {
    "running", "hiking", "trail_running", "mountain_biking", "cycling", "road_biking", "gravel_cycling",
}

# Import storico a blocchi: ogni richiesta deve stare nei 60 s di una funzione Vercel
# (ogni attività nuova richiede anche il download del GPX).
HISTORY_BATCH_SIZE = 20


def _is_supported(act: dict) -> bool:
    return act.get("activityType", {}).get("typeKey", "").lower() in GARMIN_ACTIVITY_TYPES


def _fetch_polyline(garmin: garminconnect.Garmin, garmin_id: int) -> Optional[str]:
    try:
        gpx_bytes = garmin.download_activity(
            garmin_id,
            dl_fmt=garminconnect.Garmin.ActivityDownloadFormat.GPX
        )
        gpx = gpxpy.parse(gpx_bytes)
        points = []
        for track in gpx.tracks:
            for segment in track.segments:
                for point in segment.points:
                    points.append((point.latitude, point.longitude))
        if len(points) < 2:
            return None
        return polyline_encoder.encode(points)
    except Exception:
        return None


@router.get("/syncActivities")
def sync_activities(
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    if not current_user.garmin_connected:
        raise HTTPException(status_code=401, detail="Account Garmin non collegato")

    garmin = get_garmin_client(current_user)

    end_date = date.today()
    start_date = end_date - timedelta(days=30)

    try:
        activities = garmin.get_activities_by_date(
            start_date.isoformat(),
            end_date.isoformat()
        )
        filtered = [a for a in activities if _is_supported(a)]

        for act in filtered:
            garmin_id = act.get("activityId")
            if garmin_id:
                act["_polyline"] = _fetch_polyline(garmin, garmin_id)

        save_activities(filtered, user_id=current_user.id, db=db)
        persist_refreshed_tokens(garmin, current_user, db)
        return {"message": f"Sincronizzate {len(filtered)} attività da Garmin."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Errore durante la sincronizzazione con Garmin: {str(e)}")


@router.post("/importHistory")
def import_history(
    start: int = 0,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    """Importa lo storico Garmin un blocco alla volta, dalla più recente alla più vecchia.

    Il frontend richiama l'endpoint con start=next_start finché done è true.
    Le attività già presenti (stesso garmin_id) vengono saltate senza riscaricare il GPX.
    """
    if not current_user.garmin_connected:
        raise HTTPException(status_code=401, detail="Account Garmin non collegato")
    if start < 0:
        raise HTTPException(status_code=400, detail="start non valido")

    garmin = get_garmin_client(current_user)

    try:
        batch = garmin.get_activities(start, HISTORY_BATCH_SIZE)
        supported = [a for a in batch if _is_supported(a) and a.get("activityId")]

        ids = [a["activityId"] for a in supported]
        existing_ids = set()
        if ids:
            existing_ids = set(db.exec(
                select(Activity.garmin_id).where(
                    Activity.user_id == current_user.id,
                    Activity.garmin_id.in_(ids)
                )
            ).all())

        new_acts = [a for a in supported if a["activityId"] not in existing_ids]
        for act in new_acts:
            act["_polyline"] = _fetch_polyline(garmin, act["activityId"])

        save_activities(new_acts, user_id=current_user.id, db=db)
        persist_refreshed_tokens(garmin, current_user, db)

        oldest = batch[-1].get("startTimeLocal") if batch else None
        return {
            "processed": len(batch),
            "imported": len(new_acts),
            "next_start": start + len(batch),
            "done": len(batch) < HISTORY_BATCH_SIZE,
            "oldest_date": oldest,
        }
    except HTTPException:
        raise
    except garminconnect.GarminConnectTooManyRequestsError:
        raise HTTPException(status_code=429, detail="Garmin sta limitando le richieste. Riprova tra qualche minuto.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Errore durante l'import dello storico Garmin: {str(e)}")


def _gpx_response(activity_id: int, gpx: bytes):
    return StreamingResponse(
        content=iter([gpx]),
        media_type="application/gpx+xml",
        headers={"Content-Disposition": f"attachment; filename=activity_{activity_id}.gpx"}
    )


def _saved_gpx(activity: Activity, db: Session) -> bytes:
    """Corse non Garmin: il GPX si costruisce dai dati salvati."""
    row = db.get(ActivityStream, activity.id)
    points = []
    if row and "lat" in row.data and "lng" in row.data:
        altitude = row.data.get("altitude_m") or [None] * len(row.data["lat"])
        points = [p for p in zip(row.data["lat"], row.data["lng"], altitude) if p[0] is not None and p[1] is not None]
    if not points and activity.summary_polyline:
        points = polyline_encoder.decode(activity.summary_polyline)
    if len(points) < 2:
        raise HTTPException(status_code=404, detail="Questa corsa non ha una traccia GPS.")
    return _build_gpx(activity.name, points)


@router.get("/{activity_id}/export_gpx")
def export_gpx(
    activity_id: int,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    activity = db.exec(
        select(Activity).where(
            Activity.id == activity_id,
            Activity.user_id == current_user.id
        )
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Attività non trovata")
    if activity.garmin_id is None:
        return _gpx_response(activity_id, _saved_gpx(activity, db))

    garmin = get_garmin_client(current_user)

    try:
        gpx_data = garmin.download_activity(
            activity.garmin_id,
            dl_fmt=garminconnect.Garmin.ActivityDownloadFormat.GPX
        )
        return _gpx_response(activity_id, gpx_data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Errore durante il download GPX: {str(e)}")
