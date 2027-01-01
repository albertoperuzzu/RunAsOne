"""State OAuth firmato: lega il collegamento all'utente loggato che l'ha avviato."""
from datetime import datetime, timedelta

from fastapi import HTTPException
from jose import JWTError, jwt

from app.auth_helpers import ALGORITHM, SECRET_KEY

STATE_MINUTES = 15


def create_state(provider: str, user_id: int) -> str:
    # Niente chiave "user_id": get_current_user accetterebbe lo state come access token.
    return jwt.encode(
        {
            "oauth_uid": user_id,
            "type": f"{provider}_state",
            "exp": datetime.utcnow() + timedelta(minutes=STATE_MINUTES),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )


def check_state(provider: str, state: str, user_id: int):
    try:
        payload = jwt.decode(state, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=400, detail="Richiesta di collegamento scaduta. Riprova.")
    if payload.get("type") != f"{provider}_state" or payload.get("oauth_uid") != user_id:
        raise HTTPException(status_code=400, detail="Richiesta di collegamento non valida. Riprova.")
