"""Collegamento Garmin Connect (non ufficiale) con python-garminconnect >= 0.3.

I token (DI OAuth) sono salvati come JSON in User.garmin_session_data: niente file,
quindi funziona anche sul filesystem in sola lettura di Vercel.
Le sessioni nel vecchio formato garth (< 0.3) non sono compatibili: l'utente deve ricollegarsi.
"""
import json
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import User
from pydantic import BaseModel
import garminconnect

router = APIRouter()
logger = logging.getLogger(__name__)


class GarminCredentials(BaseModel):
    email: str
    password: str


class GarminMfaCode(BaseModel):
    code: str


def _raise_login_error(e: Exception):
    if isinstance(e, HTTPException):
        raise e
    if isinstance(e, garminconnect.GarminConnectTooManyRequestsError):
        raise HTTPException(
            status_code=429,
            detail="Garmin ha bloccato temporaneamente i tentativi di accesso. Riprova tra 15-30 minuti."
        )
    if isinstance(e, garminconnect.GarminConnectAuthenticationError):
        raise HTTPException(status_code=401, detail="Credenziali o codice Garmin non validi.")
    logger.warning("Garmin login error: %s", type(e).__name__)
    raise HTTPException(status_code=502, detail=f"Errore di connessione a Garmin: {e}")


def _save_tokens(garmin: garminconnect.Garmin, user: User, db: Session):
    user.garmin_session_data = garmin.client.dumps()
    user.garmin_connected = True
    user.garmin_mfa_state = None
    db.add(user)
    db.commit()


@router.post("/connect")
def connect_garmin(
    credentials: GarminCredentials,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    try:
        garmin = garminconnect.Garmin(
            email=credentials.email,
            password=credentials.password,
            return_on_mfa=True,
        )
        status, client_state = garmin.login()
    except Exception as e:
        _raise_login_error(e)

    if status == "needs_mfa":
        # Lo stato contiene i cookie di sessione: lo teniamo solo fino all'inserimento del codice.
        current_user.garmin_mfa_state = json.dumps(client_state)
        db.add(current_user)
        db.commit()
        return {"mfa_required": True, "message": "Inserisci il codice di verifica inviato da Garmin."}

    _save_tokens(garmin, current_user, db)
    return {"mfa_required": False, "message": "Account Garmin collegato con successo"}


@router.post("/connect/mfa")
def connect_garmin_mfa(
    payload: GarminMfaCode,
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    if not current_user.garmin_mfa_state:
        raise HTTPException(status_code=400, detail="Nessun accesso Garmin in attesa del codice. Ricomincia.")
    try:
        garmin = garminconnect.Garmin(return_on_mfa=True)
        garmin.resume_login(json.loads(current_user.garmin_mfa_state), payload.code.strip())
    except Exception as e:
        _raise_login_error(e)

    _save_tokens(garmin, current_user, db)
    return {"mfa_required": False, "message": "Account Garmin collegato con successo"}


@router.delete("/disconnect")
def disconnect_garmin(
    db: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    current_user.garmin_connected = False
    current_user.garmin_session_data = None
    current_user.garmin_mfa_state = None
    db.add(current_user)
    db.commit()
    return {"message": "Account Garmin disconnesso"}


def get_garmin_client(user: User) -> garminconnect.Garmin:
    if not user.garmin_session_data:
        raise HTTPException(status_code=401, detail="Account Garmin non collegato")
    try:
        garmin = garminconnect.Garmin()
        garmin.login(tokenstore=user.garmin_session_data)
        return garmin
    except garminconnect.GarminConnectTooManyRequestsError:
        raise HTTPException(status_code=429, detail="Garmin sta limitando le richieste. Riprova tra qualche minuto.")
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Sessione Garmin scaduta. Ricollegare l'account Garmin dal profilo."
        )


def persist_refreshed_tokens(garmin: garminconnect.Garmin, user: User, db: Session):
    """I token vengono rinnovati in memoria durante l'uso: salviamo quelli nuovi."""
    try:
        current = garmin.client.dumps()
    except Exception:
        return
    if current != user.garmin_session_data:
        user.garmin_session_data = current
        db.add(user)
        db.commit()
