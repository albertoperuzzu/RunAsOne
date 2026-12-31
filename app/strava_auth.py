"""Collegamento OAuth con Strava.

Regole dell'API Policy di Strava (giugno 2026) da rispettare in tutto il codice:
- i dati di un atleta si mostrano solo a quell'atleta: mai in team, classifiche o statistiche;
- niente archiviazione: per questo le attività non vengono salvate nel DB (vedi strava_api.py).
"""
import logging
import os
import time
from urllib.parse import urlencode

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session

from app.auth_helpers import get_current_user
from app.config import FRONTEND_URL
from app.database import get_session
from app.models import StravaConnection, User
from app.oauth_state import check_state, create_state

load_dotenv()

router = APIRouter()
logger = logging.getLogger(__name__)

CLIENT_ID = os.getenv("STRAVA_CLIENT_ID")
CLIENT_SECRET = os.getenv("STRAVA_CLIENT_SECRET")
# Pagina del frontend: il codice viene poi inviato a /strava/connect dall'utente loggato.
REDIRECT_URI = os.getenv("STRAVA_REDIRECT_URI") or f"{FRONTEND_URL}/strava-redirect"

OAUTH_BASE = "https://www.strava.com/oauth"
SCOPE = "activity:read"
TIMEOUT = 15

NOT_CONNECTED = "Account Strava non collegato"
EXPIRED = "Il collegamento con Strava non è più valido. Ricollega l'account."


class StravaCode(BaseModel):
    code: str
    state: str
    scope: str = ""


def is_configured() -> bool:
    return bool(CLIENT_ID and CLIENT_SECRET)


def _require_configured():
    if not is_configured():
        raise HTTPException(status_code=503, detail="Integrazione Strava non configurata")


def _token_request(data: dict) -> httpx.Response:
    try:
        return httpx.post(
            f"{OAUTH_BASE}/token",
            data={"client_id": CLIENT_ID, "client_secret": CLIENT_SECRET, **data},
            timeout=TIMEOUT,
        )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Strava non risponde. Riprova più tardi.")


@router.get("/status")
def status(
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    return {
        "configured": is_configured(),
        "connected": db.get(StravaConnection, current_user.id) is not None,
    }


@router.get("/authorize_url")
def authorize_url(current_user: User = Depends(get_current_user)):
    _require_configured()
    params = {
        "client_id": CLIENT_ID,
        "redirect_uri": REDIRECT_URI,
        "response_type": "code",
        "approval_prompt": "auto",
        "scope": SCOPE,
        "state": create_state("strava", current_user.id),
    }
    return {"url": f"{OAUTH_BASE}/authorize?{urlencode(params)}"}


@router.post("/connect")
def connect(
    payload: StravaCode,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    _require_configured()
    check_state("strava", payload.state, current_user.id)
    # Nella schermata di Strava l'utente può togliere la spunta ai permessi
    if SCOPE not in payload.scope.split(","):
        raise HTTPException(
            status_code=400,
            detail="Per collegare Strava devi consentire l'accesso alle attività.",
        )

    res = _token_request({"code": payload.code, "grant_type": "authorization_code"})
    if res.status_code != 200:
        logger.warning("Strava token exchange: HTTP %s", res.status_code)
        raise HTTPException(status_code=400, detail="Strava ha rifiutato il collegamento. Riprova.")
    data = res.json()

    conn = db.get(StravaConnection, current_user.id) or StravaConnection(user_id=current_user.id)
    _store_tokens(conn, data, db)
    return {"message": "Account Strava collegato con successo"}


@router.delete("/disconnect")
def disconnect(
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    conn = db.get(StravaConnection, current_user.id)
    if conn:
        try:
            res = httpx.post(
                f"{OAUTH_BASE}/revoke",
                auth=(CLIENT_ID or "", CLIENT_SECRET or ""),
                data={"token": conn.refresh_token, "token_type_hint": "refresh_token"},
                timeout=TIMEOUT,
            )
            if res.status_code != 200:
                logger.warning("Strava revoke: HTTP %s", res.status_code)
        except httpx.HTTPError as e:
            logger.warning("Strava revoke: %s", type(e).__name__)
        # I token si cancellano comunque: l'utente ha chiesto di scollegarsi
        db.delete(conn)
        db.commit()
    return {"message": "Account Strava scollegato"}


def _store_tokens(conn: StravaConnection, data: dict, db: Session):
    conn.access_token = data["access_token"]
    conn.refresh_token = data["refresh_token"]
    conn.expires_at = data["expires_at"]
    db.add(conn)
    db.commit()


def drop_connection(conn: StravaConnection, db: Session):
    """L'utente ha revocato l'accesso da Strava: i token non servono più."""
    db.delete(conn)
    db.commit()
    raise HTTPException(status_code=409, detail=EXPIRED)


def get_valid_connection(user: User, db: Session) -> StravaConnection:
    _require_configured()
    conn = db.get(StravaConnection, user.id)
    if not conn:
        raise HTTPException(status_code=409, detail=NOT_CONNECTED)
    if conn.expires_at > time.time() + 60:
        return conn

    res = _token_request({"grant_type": "refresh_token", "refresh_token": conn.refresh_token})
    # Solo se è il refresh token a non valere: un client secret sbagliato
    # non deve scollegare tutti gli utenti
    if res.status_code in (400, 401) and "RefreshToken" in res.text:
        drop_connection(conn, db)
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail="Strava non risponde. Riprova più tardi.")
    _store_tokens(conn, res.json(), db)
    return conn
