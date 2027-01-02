from fastapi import FastAPI, Depends, HTTPException, Response, status, Cookie
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from sqlmodel import select
from app.models import User, UserCreate
from app.utils import hash_password, verify_password
from app.database import engine, create_db_and_tables, migrate_db, get_session
from fastapi.middleware.cors import CORSMiddleware
from app.garmin_auth import router as garmin_auth_router
from app.garmin_api import router as garmin_router
from app.strava_auth import router as strava_auth_router
from app.strava_api import router as strava_router
from app.ultrahuman import router as ultrahuman_router
from app.apple_health import router as apple_health_router
from app.db_search import router as db_router
from app.invites import router as invites_router
from app.profile import router as profile_router
from app.paths import router as paths_router
from app.notifications import router as notifications_router
from app.analysis import router as analysis_router
from app.calendar_items import router as calendar_items_router
from app.admin import router as admin_router
from app.db_search import UPLOAD_DIR
from sqlalchemy.orm import Session
from jose import jwt
from datetime import datetime
import os
import atexit
from app.auth_helpers import create_access_token, create_refresh_token, verify_token, is_refresh_token, REFRESH_TOKEN_EXPIRE_DAYS
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
import logging

from fastapi import Header
from app.config import IS_PRODUCTION, ON_VERCEL, ON_RENDER, FRONTEND_URL

# debug=True restituirebbe i traceback completi nelle risposte 500: solo in locale
app = FastAPI(debug=not IS_PRODUCTION)
create_db_and_tables()
migrate_db()
if not IS_PRODUCTION:
    os.makedirs("uploads", exist_ok=True)


def _check_concluded_events():
    """Midnight job: logga gli eventi conclusi nelle ultime 24 ore."""
    from datetime import timedelta
    from sqlmodel import Session
    from app.models import TeamEvent
    from app.database import engine

    with Session(engine) as session:
        from sqlmodel import select as _select
        all_events = session.exec(_select(TeamEvent)).all()
        from datetime import datetime as _dt
        now = _dt.now()
        yesterday = now - timedelta(hours=24)
        just_concluded = [
            e for e in all_events
            if yesterday <= _dt.combine(e.date, e.hour) < now
        ]
        if just_concluded:
            logging.info(
                "[scheduler] %d evento/i concluso/i nelle ultime 24h: %s",
                len(just_concluded),
                ", ".join(f"#{e.id} '{e.name}'" for e in just_concluded),
            )
        else:
            logging.info("[scheduler] Nessun evento concluso nelle ultime 24h.")


if ON_VERCEL:
    # Serverless: niente processi in background. Il job gira via Vercel Cron
    # (vercel.json -> /api/cron/concluded-events).
    @app.get("/cron/concluded-events", include_in_schema=False)
    def cron_concluded_events(authorization: str | None = Header(default=None)):
        secret = os.getenv("CRON_SECRET")
        if not secret or authorization != f"Bearer {secret}":
            raise HTTPException(status_code=401, detail="Unauthorized")
        _check_concluded_events()
        return {"ok": True}
else:
    _scheduler = BackgroundScheduler(timezone="Europe/Rome")
    _scheduler.add_job(_check_concluded_events, CronTrigger(hour=0, minute=0, timezone="Europe/Rome"))
    _scheduler.start()
    atexit.register(lambda: _scheduler.shutdown(wait=False))

if not IS_PRODUCTION:  # in produzione i media stanno su Cloudinary
    app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s"
)

origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://runasone.onrender.com",
    "https://runasone-backend.onrender.com"
]
if FRONTEND_URL not in origins:
    origins.append(FRONTEND_URL)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ===========================
# API
# ===========================
@app.post("/register")
def register(user_input: UserCreate, session=Depends(get_session)):
    existing_user = session.exec(
        select(User).where(User.email == user_input.email)
    ).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Email già registrata.")

    new_user = User(
        email=user_input.email,
        name=user_input.name,
        hashed_password=hash_password(user_input.password)
    )
    session.add(new_user)
    session.commit()
    session.refresh(new_user)
    return {"id": new_user.id, "email": new_user.email, "nickname": new_user.name}


@app.post("/login")
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_session)):
    user = db.exec(select(User).where(User.email == form.username)).first()
    if not user or verify_password(form.password, user.hashed_password) is False:
        raise HTTPException(status_code=401, detail="Credenziali errate")

    _mark_seen(user, db)
    access_token = create_access_token({"user_id": user.id})

    response_body = {
        "access_token": access_token,
        "token_type": "bearer",
        "nickname": user.name,
        "profile_img_url": user.profile_img_url,
        "garmin_connected": bool(user.garmin_connected)
    }

    response = JSONResponse(content=response_body)
    _set_refresh_cookie(response, user.id)
    return response


def _mark_seen(user: User, db):
    """Ultimo accesso: al login, a ogni apertura dell'app e mentre resta aperta (chiama /me ogni 8 minuti)."""
    user.last_seen_at = datetime.utcnow()
    db.add(user)
    db.commit()


def _set_refresh_cookie(response: Response, user_id: int):
    """Cookie di refresh persistente. Expires oltre a Max-Age: la PWA su iOS
    (app salvata nella Home) è più affidabile con una scadenza esplicita."""
    max_age = REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600
    response.set_cookie(
        key="refresh_token",
        value=create_refresh_token({"user_id": user_id}),
        httponly=True,
        secure=IS_PRODUCTION,
        samesite="lax",
        max_age=max_age,
        expires=max_age,
        path="/"
    )


@app.get("/me")
def me(
    authorization: str | None = None,
    refresh_token: str | None = Cookie(default=None),
    db = Depends(get_session)
):
    user_id = None

    # Tenta con access token
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() == "bearer" and token:
            try:
                payload = verify_token(token)
                user_id = payload.get("user_id")
            except Exception:
                # token scaduto
                pass

    # Access token non valido -> tenta refresh token
    if not user_id and refresh_token:
        try:
            payload = verify_token(refresh_token)
            if not is_refresh_token(payload):
                raise Exception("Invalid refresh token")
            user_id = payload.get("user_id")
        except Exception:
            raise HTTPException(status_code=401, detail="Not authenticated")

    # Nessun token valido
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")

    user = db.exec(select(User).where(User.id == user_id)).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    _mark_seen(user, db)

    # Se è entrato tramite refresh token, genera un nuovo access token
    new_access_token = None
    if authorization is None:
        new_access_token = create_access_token({"user_id": user_id})

    response = JSONResponse(content={
        "user_id": user.id,
        "email": user.email,
        "nickname": user.name,
        "profile_img_url": user.profile_img_url,
        "garmin_connected": bool(user.garmin_connected),
        "new_access_token": new_access_token
    })
    # Sessione "scorrevole": a ogni apertura dell'app il cookie riparte da 30 giorni
    if refresh_token and authorization is None:
        _set_refresh_cookie(response, user.id)
    return response


@app.post("/refresh")
def refresh_token_endpoint(refresh_token: str | None = Cookie(default=None), db_session: Session = Depends(get_session)):
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Missing refresh token")
    try:
        payload = verify_token(refresh_token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    if not is_refresh_token(payload):
        raise HTTPException(status_code=401, detail="Invalid token type")

    user_id = payload.get("user_id")
    # controlla che l'utente esista:
    user = db_session.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    new_access = create_access_token({"user_id": user_id})
    return {"access_token": new_access, "token_type": "bearer", "nickname": user.name, "profile_img_url": user.profile_img_url, "garmin_connected": bool(user.garmin_connected)}


@app.post("/logout")
def logout():
    resp = JSONResponse(content={"msg": "logged out"})
    resp.delete_cookie("refresh_token", path="/")
    return resp


app.include_router(garmin_auth_router, prefix="/garmin")
app.include_router(garmin_router, prefix="/garmin_api")
app.include_router(strava_auth_router, prefix="/strava")
app.include_router(strava_router, prefix="/strava_api")
app.include_router(ultrahuman_router, prefix="/ultrahuman")
app.include_router(apple_health_router, prefix="/apple_health")
app.include_router(db_router, prefix="/db")
app.include_router(invites_router, prefix="/handle_invites")
app.include_router(profile_router, prefix="/handle_profile")
app.include_router(paths_router, prefix="/paths")
app.include_router(notifications_router, prefix="/notifications")
app.include_router(analysis_router, prefix="/analysis")
app.include_router(calendar_items_router, prefix="/calendar_items")
app.include_router(admin_router, prefix="/admin")

# ===========================
# SERVE FRONTEND SOLO SU RENDER (su Vercel lo serve la CDN)
# ===========================
if ON_RENDER:

    from fastapi.responses import FileResponse
    
    frontend_dir = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
    public_dir = os.path.join(os.path.dirname(__file__), "..", "frontend", "public")

    app.mount("/assets", StaticFiles(directory=os.path.join(frontend_dir, "assets")), name="assets")
    app.mount("/public", StaticFiles(directory=public_dir), name="public")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa_fallback(path: str):
        file_path = os.path.join(frontend_dir, path)
        if os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(frontend_dir, "index.html"))