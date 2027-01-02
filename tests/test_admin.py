"""Pagina admin: solo l'utente admin, e mai dati segreti."""
import os

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

from datetime import datetime

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app import admin
from app.auth_helpers import create_access_token, create_refresh_token
from app.config import ADMIN_EMAIL
from app.database import get_session
from app.models import Activity, StravaConnection, Team, TeamInvite, User, UserTeamLink


@pytest.fixture
def client():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(User(id=1, name="Capo", email=ADMIN_EMAIL, hashed_password="SEGRETO"))
        db.add(User(id=2, name="Bea", email="bea@x.it", hashed_password="SEGRETO", garmin_connected=True,
                    garmin_session_data="SEGRETO", garmin_mfa_state="SEGRETO",
                    last_seen_at=datetime(2027, 1, 2, 9, 30)))
        db.add(User(id=3, name="Finto", email=ADMIN_EMAIL.upper(), hashed_password="SEGRETO"))
        db.add(Team(id=1, name="Lupi"))
        db.commit()
        db.add(UserTeamLink(user_id=2, team_id=1, role="admin"))
        db.add(TeamInvite(team_id=1, user_id=1))
        db.add(TeamInvite(team_id=1, user_id=2, accepted=True))
        db.add(StravaConnection(user_id=2, access_token="SEGRETO", refresh_token="SEGRETO", expires_at=0))
        db.add(Activity(garmin_id=1, name="a", user_id=2, activity_type="running", date=datetime(2027, 1, 1)))
        db.add(Activity(source=admin.APPLE_SOURCE, external_id="x", name="b", user_id=2, activity_type="running",
                        date=datetime(2026, 12, 1)))
        db.commit()
        app = FastAPI()
        app.include_router(admin.router, prefix="/admin")
        app.dependency_overrides[get_session] = lambda: db
        yield TestClient(app)


def get(client, token=None):
    return client.get("/admin/overview", headers={"Authorization": f"Bearer {token}"} if token else {})


def test_only_the_admin_gets_in(client):
    assert get(client).status_code == 401
    assert get(client, create_refresh_token({"user_id": 1})).status_code == 401
    for other in (2, 3):  # il 3 ha la stessa email in maiuscolo
        res = get(client, create_access_token({"user_id": other}))
        assert res.status_code == 404 and res.json() == {"detail": "Not Found"}
    assert get(client, create_access_token({"user_id": 1})).status_code == 200


def test_overview_content(client):
    res = get(client, create_access_token({"user_id": 1}))
    assert "SEGRETO" not in res.text
    data = res.json()
    assert [u["id"] for u in data["users"]] == [3, 2, 1]
    bea = data["users"][1]
    assert bea["email"] == "bea@x.it"
    assert (bea["garmin"], bea["strava"], bea["apple"], bea["ultrahuman"]) == (True, True, True, False)
    assert bea["activities"] == 2 and bea["last_activity"].startswith("2027-01-01")
    assert bea["teams"] == [{"id": 1, "name": "Lupi", "role": "admin"}]
    assert bea["last_seen"] == "2027-01-02T09:30:00Z"
    assert data["users"][2]["last_activity"] is None and data["users"][2]["last_seen"] is None
    team = data["teams"][0]
    assert team["members"] == [{"id": 2, "name": "Bea", "email": "bea@x.it", "role": "admin"}]
    assert (team["events"], team["posts"], team["pending_invites"]) == (0, 0, 1)
