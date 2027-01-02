"""Esecuzione: python -m pytest tests (serve pytest, non incluso in requirements.txt)."""
import os

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

import gpxpy
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from app import analysis, apple_health, db_search, garmin_api
from app.activity_streams import ActivityStream, normalize_streams
from app.apple_health import Workout, build_streams
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, Team, User, UserTeamLink


def workout(uuid="u1", day=1, seconds=1200, pause=None, **extra):
    """Corsa a 3 m/s. Con pause=(inizio, fine) l'orologio non registra metri in quell'intervallo."""
    moving = [t for t in range(0, seconds, 5) if not (pause and pause[0] <= t < pause[1])]
    every = list(range(0, seconds + 1, 5))
    return {
        "uuid": uuid, "type": "running", "origin": "com.apple.health",
        "start": f"2026-12-{day:02d}T18:00:00+01:00",
        "end": f"2026-12-{day:02d}T18:{seconds // 60:02d}:00+01:00",
        "duration": len(moving) * 5, "distance": len(moving) * 15, "avg_hr": 150, "max_hr": 170,
        "pauses": [pause] if pause else [],
        "meters": {"start": moving, "end": [t + 5 for t in moving], "v": [15] * len(moving)},
        "steps": {"start": moving, "end": [t + 5 for t in moving], "v": [14] * len(moving)},
        "heart_rate": {"t": every, "v": [150] * len(every)},
        "power": {"t": every, "v": [240] * len(every)},
        "route": {"t": every, "lat": [45 + t / 1e5 for t in every], "lng": [9] * len(every), "alt": [100 + t / 100 for t in every]},
        **extra,
    }


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for i in (1, 2):
            session.add(User(id=i, name=f"u{i}", email=f"u{i}@x.it", hashed_password="x"))
        session.add(Team(id=1, name="t"))
        session.commit()
        for i in (1, 2):
            session.add(UserTeamLink(user_id=i, team_id=1))
        session.commit()
        yield session


def client_of(db, user_id):
    app = FastAPI()
    app.include_router(apple_health.router, prefix="/apple_health")
    app.include_router(analysis.router, prefix="/analysis")
    app.include_router(db_search.router, prefix="/db")
    app.include_router(garmin_api.router, prefix="/garmin_api")
    app.dependency_overrides[get_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: db.get(User, user_id)
    return TestClient(app)


@pytest.fixture
def client(db):
    return client_of(db, 1)


def send(client, **kw):
    return client.post("/apple_health/workouts", json=workout(**kw))


def test_streams_on_one_grid():
    s = normalize_streams(build_streams(Workout(**workout())))
    assert s["time_s"][-1] == 1200 and s["distance_m"][-1] == 3600
    assert s["distance_m"][300] == pytest.approx(900)
    assert s["speed_mps"][600] == pytest.approx(3)  # ricavata dalla distanza
    assert s["cadence_spm"][600] == 168
    assert s["heart_rate"][600] == 150 and s["power_w"][600] == 240
    assert s["lat"][500] == pytest.approx(45.005) and s["altitude_m"][500] == 105


def test_pause_is_removed_from_time():
    s = normalize_streams(build_streams(Workout(**workout(pause=(300, 600)))))
    assert s["time_s"][-1] == 900 and s["distance_m"][-1] == 2700
    assert s["speed_mps"][300] == pytest.approx(3)      # nessun rallentamento finto
    assert s["lat"][400] == pytest.approx(45.007)       # 400 s di corsa = 700 s trascorsi


def test_missing_samples_stay_empty_and_long_runs_are_thinned():
    w = workout(heart_rate={"t": [0, 5, 400, 405], "v": [100, 100, 160, 160]})
    hr = build_streams(Workout(**w))["heart_rate"]
    assert hr[3] == 100 and hr[200] is None and hr[402] == 160
    w = workout()
    w["end"] = "2026-12-01T23:00:00+01:00"
    assert len(build_streams(Workout(**w))["time_s"]) <= 2000


def test_import_then_update_with_late_route(db, client):
    late = {"t": [], "lat": [], "lng": [], "alt": []}
    assert send(client, route=late).json() == {"result": "imported"}
    a = db.exec(select(Activity)).one()
    assert a.summary_polyline is None and a.date.hour == 18 and a.source == "apple_health"
    assert send(client).json() == {"result": "updated"}
    db.refresh(a)
    assert a.summary_polyline and a.elev_high == 112
    assert "lat" in db.exec(select(ActivityStream)).one().data
    detail = client.get(f"/analysis/activities/{a.id}").json()
    assert detail["activity"]["source"] == "apple_health" and detail["activity"]["avg_hr"] == 150
    assert detail["streams"]["power_w"][0] == 240 and detail["splits"]


def test_duplicates(db, client):
    db.add(Activity(garmin_id=9, name="g", user_id=1, activity_type="running",
                    date=apple_health.Workout(**workout(day=2)).start.replace(tzinfo=None)))
    db.commit()
    assert send(client, day=2).json() == {"result": "skipped"}
    assert send(client, uuid="g", day=3, origin="com.garmin.connect.mobile").json() == {"result": "skipped"}
    assert send(client_of(db, 2), day=2).json() == {"result": "imported"}


def test_summary_survives_without_samples(db, client):
    empty = {"start": [], "end": [], "v": []}
    assert send(client, meters=empty).json() == {"result": "imported"}
    assert db.exec(select(ActivityStream)).first() is None


@pytest.mark.parametrize("bad", [
    {"start": "2026-12-01T18:00:00"}, {"distance": -1}, {"type": "yoga"}, {"end": "2026-12-01T17:00:00+01:00"},
    {"heart_rate": {"t": [1, 2], "v": [1]}}, {"route": {"t": [1], "lat": [91], "lng": [0], "alt": [0]}},
])
def test_rejects_invalid(client, bad):
    assert send(client, **bad).status_code == 422


def test_team_page_does_not_carry_runs(db, client):
    """Né battito né tracce: con lo storico di tutti la risposta supererebbe il limite di Vercel."""
    send(client)
    team = client_of(db, 2).get("/db/teams/1").json()
    assert len(team["members"]) == 2
    assert "activities" not in team and all("activities" not in m for m in team["members"])


def test_warm_up_is_a_separate_run(db, client):
    assert send(client, seconds=240).json() == {"result": "imported"}
    later = {"start": "2026-12-01T18:04:10+01:00", "end": "2026-12-01T18:30:00+01:00"}
    assert send(client, uuid="u2", **later).json() == {"result": "imported"}
    twin = {"start": "2026-12-01T18:06:00+01:00", "end": "2026-12-01T18:29:00+01:00"}
    assert send(client, uuid="u3", **twin).json() == {"result": "skipped"}


def test_route_is_light_but_faithful():
    square = [(45 + min(i, 100) / 1e4, 9 + max(0, i - 100) / 1e4) for i in range(201)]
    assert apple_health.simplify(square) == [square[0], square[100], square[200]]


def test_gpx_from_saved_run(db, client):
    send(client)
    a = db.exec(select(Activity)).one()
    res = client.get(f"/garmin_api/{a.id}/export_gpx")
    points = gpxpy.parse(res.text).tracks[0].segments[0].points
    assert res.status_code == 200 and len(points) > 1000 and points[0].elevation == 100
    assert client_of(db, 2).get(f"/garmin_api/{a.id}/export_gpx").status_code == 404
