"""Percorso creato dalla traccia di una corsa."""
import os

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

from datetime import datetime

import gpxpy
import polyline
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app import paths
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, User

LINE = polyline.encode([(45.0, 9.0), (45.01, 9.01), (45.02, 9.0)])


@pytest.fixture
def as_user(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    stored = []
    monkeypatch.setattr(paths, "_store_gpx", lambda b: stored.append(b) or "gpx/x.gpx")
    with Session(engine) as db:
        for i in (1, 2):
            db.add(User(id=i, name=f"u{i}", email=f"u{i}@x.it", hashed_password="x"))
        db.commit()
        for i, line in ((1, LINE), (2, None)):
            db.add(Activity(id=i, garmin_id=i, name="Corsa", user_id=1, activity_type="running", distance=2500,
                            elevation=40, summary_polyline=line, date=datetime(2027, 1, 1)))
        db.commit()
        app = FastAPI()
        app.include_router(paths.router, prefix="/paths")
        app.dependency_overrides[get_session] = lambda: db

        def client(user_id):
            app.dependency_overrides[get_current_user] = lambda: db.get(User, user_id)
            c = TestClient(app)
            c.stored = stored
            return c
        yield client


def test_path_from_run(as_user):
    me = as_user(1)
    res = me.post("/paths/from_activity/1", json={"name": " Anello & lago "})
    assert res.status_code == 200
    path = res.json()
    assert (path["name"], path["distance"], path["elevation_gain"]) == ("Anello & lago", 2500, 40)
    assert path["summary_polyline"] == LINE and path["gpx_url"] == "gpx/x.gpx"
    track = gpxpy.parse(me.stored[0].decode()).tracks[0]
    assert track.name == "Anello & lago" and len(track.segments[0].points) == 3
    assert len(me.get("/paths/").json()) == 1


def test_path_from_run_refused(as_user):
    assert as_user(2).post("/paths/from_activity/1", json={"name": "x"}).status_code == 404  # corsa altrui
    me = as_user(1)
    assert me.post("/paths/from_activity/2", json={"name": "x"}).status_code == 400  # senza traccia
    assert me.post("/paths/from_activity/1", json={"name": " "}).status_code == 400
    assert me.post("/paths/from_activity/1", json={"name": "x"}).status_code == 200
    assert me.post("/paths/from_activity/1", json={"name": "y"}).status_code == 409  # doppione
    assert len(me.stored) == 1
