"""Ultrahuman via OAuth ufficiale: sonno, HRV, battito a riposo, recupero, passi.

Sono dati sulla salute: si leggono in diretta, si mostrano solo al proprietario e non si salvano
(i termini API consentono di conservare solo il necessario).
Gli allenamenti richiedono lo scope "workout", ma il loro formato non è documentato: non li leggiamo.
"""
import logging
import os
import time
from datetime import date
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlmodel import Session

from app.auth_helpers import get_current_user
from app.config import FRONTEND_URL
from app.database import get_session
from app.models import UltrahumanConnection, User
from app.oauth_state import check_state, create_state

router = APIRouter()
logger = logging.getLogger(__name__)

CLIENT_ID = os.getenv("ULTRAHUMAN_CLIENT_ID")
CLIENT_SECRET = os.getenv("ULTRAHUMAN_CLIENT_SECRET")
REDIRECT_URI = os.getenv("ULTRAHUMAN_REDIRECT_URI") or f"{FRONTEND_URL}/ultrahuman-redirect"

AUTHORIZE_URL = "https://auth.ultrahuman.com/authorise"
API_BASE = "https://partner.ultrahuman.com/api/partners"
SCOPE = "ring_data"
TIMEOUT = 15
UNAVAILABLE = "Ultrahuman non risponde. Riprova più tardi."


class UltrahumanCode(BaseModel):
    code: str
    state: str


def is_configured() -> bool:
    return bool(CLIENT_ID and CLIENT_SECRET)


def _require_configured():
    if not is_configured():
        raise HTTPException(status_code=503, detail="Integrazione Ultrahuman non configurata")


def _post(path: str, data: dict) -> httpx.Response:
    try:
        return httpx.post(
            f"{API_BASE}/oauth/{path}",
            data={"client_id": CLIENT_ID, "client_secret": CLIENT_SECRET, **data},
            timeout=TIMEOUT,
        )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail=UNAVAILABLE)


def _store_tokens(conn: UltrahumanConnection, data: dict, db: Session):
    conn.access_token = data["access_token"]
    conn.refresh_token = data.get("refresh_token") or conn.refresh_token
    conn.expires_at = int(time.time()) + int(data.get("expires_in") or 86400)
    db.add(conn)
    db.commit()


def _drop_connection(conn: UltrahumanConnection, db: Session):
    db.delete(conn)
    db.commit()
    raise HTTPException(status_code=409, detail="Il collegamento con Ultrahuman non è più valido. Ricollega l'account.")


def _valid_connection(user: User, db: Session) -> UltrahumanConnection:
    _require_configured()
    conn = db.get(UltrahumanConnection, user.id)
    if not conn:
        raise HTTPException(status_code=409, detail="Account Ultrahuman non collegato")
    if conn.expires_at > time.time() + 60:
        return conn
    res = _post("token", {"grant_type": "refresh_token", "refresh_token": conn.refresh_token})
    # Altri errori (es. invalid_client) dipendono da noi: non scollegare l'utente
    if res.status_code in (400, 401) and "invalid_grant" in res.text:
        _drop_connection(conn, db)
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail=UNAVAILABLE)
    _store_tokens(conn, res.json(), db)
    return conn


@router.get("/status")
def status(db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return {
        "configured": is_configured(),
        "connected": db.get(UltrahumanConnection, current_user.id) is not None,
    }


@router.get("/authorize_url")
def authorize_url(current_user: User = Depends(get_current_user)):
    _require_configured()
    params = {
        "response_type": "code",
        "client_id": CLIENT_ID,
        "redirect_uri": REDIRECT_URI,
        "scope": SCOPE,
        "state": create_state("ultrahuman", current_user.id),
    }
    return {"url": f"{AUTHORIZE_URL}?{urlencode(params)}"}


@router.post("/connect")
def connect(
    payload: UltrahumanCode,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    _require_configured()
    check_state("ultrahuman", payload.state, current_user.id)
    res = _post("token", {
        "grant_type": "authorization_code",
        "code": payload.code,
        "redirect_uri": REDIRECT_URI,
    })
    if res.status_code != 200:
        logger.warning("Ultrahuman token exchange: HTTP %s", res.status_code)
        raise HTTPException(status_code=400, detail="Ultrahuman ha rifiutato il collegamento. Riprova.")
    conn = db.get(UltrahumanConnection, current_user.id) or UltrahumanConnection(user_id=current_user.id)
    _store_tokens(conn, res.json(), db)
    return {"message": "Account Ultrahuman collegato con successo"}


@router.delete("/disconnect")
def disconnect(db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    conn = db.get(UltrahumanConnection, current_user.id)
    if conn:
        for token in (conn.refresh_token, conn.access_token):
            try:
                res = _post("revoke", {"token": token})
                if res.status_code != 200:
                    logger.warning("Ultrahuman revoke: HTTP %s", res.status_code)
            except HTTPException:
                logger.warning("Ultrahuman revoke: nessuna risposta")
        # I token si cancellano comunque: l'utente ha chiesto di scollegarsi
        db.delete(conn)
        db.commit()
    return {"message": "Account Ultrahuman scollegato"}


def _parse_day(payload: dict) -> dict:
    metrics = {
        m["type"].lower(): m.get("object") or {}
        for m in (payload.get("data") or {}).get("metric_data") or []
        if m.get("type")
    }

    def get(name: str, key: str = "value") -> Optional[float]:
        return metrics.get(name, {}).get(key)

    sleep = {q.get("type"): q.get("value") for q in metrics.get("sleep", {}).get("quick_metrics") or []}
    return {
        "sleep_seconds": sleep.get("total_sleep"),
        "sleep_efficiency": sleep.get("sleep_efic"),
        "hrv": get("avg_sleep_hrv"),
        "resting_hr": get("sleep_rhr"),
        "recovery": get("recovery_index"),
        "movement": get("movement_index"),
        "steps": get("steps", "total"),
        "vo2_max": get("vo2_max"),
    }


@router.get("/daily")
def daily(
    day: date,
    response: Response,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    conn = _valid_connection(current_user, db)
    try:
        res = httpx.get(
            f"{API_BASE}/v1/user_data/metrics",
            headers={"Authorization": f"Bearer {conn.access_token}"},
            params={"date": day.isoformat()},
            timeout=TIMEOUT,
        )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail=UNAVAILABLE)
    if res.status_code == 401:
        _drop_connection(conn, db)
    if res.status_code == 429:
        raise HTTPException(status_code=429, detail="Limite di richieste Ultrahuman raggiunto. Riprova più tardi.")
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail="Errore nella lettura dei dati da Ultrahuman.")
    response.headers["Cache-Control"] = "no-store"
    return {"day": day.isoformat(), **_parse_day(res.json())}
