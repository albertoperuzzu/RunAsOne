"""Esecuzione: python -m pytest tests (serve pytest, non incluso in requirements.txt)."""
import os
from datetime import datetime
from types import SimpleNamespace

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

import garminconnect
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from app import garmin_api
from app.activity_streams import ActivityStream
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, User

DETAILS = {
    "metricDescriptors": [
        {"metricsIndex": 0, "key": "sumDuration"}, {"metricsIndex": 1, "key": "sumDistance"},
        {"metricsIndex": 2, "key": "directHeartRate"},
    ],
    "activityDetailMetrics": [{"metrics": [0, 0, 140]}, {"metrics": [2500, 10000, 150]}],
}


def summary(garmin_id, **extra):
    return {
        "activityId": garmin_id, "activityName": "Corsa", "activityType": {"typeKey": "running"},
        "startTimeLocal": "2026-05-01 08:00:00", "distance": 10000, "averageSpeed": 4.0,
        "duration": 2500.0, "averageHR": 148.0, "maxHR": 171.0, **extra,
    }


class FakeGarmin:
    def __init__(self, activities=(), broken=None):
        self.activities, self.broken, self.asked, self.gpx = list(activities), broken or {}, [], []

    def get_activities(self, start, limit):
        return self.activities[start:start + limit]

    def get_activity_details(self, garmin_id, **_):
        self.asked.append(garmin_id)
        if garmin_id in self.broken:
            raise self.broken[garmin_id]
        return DETAILS


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for i in (1, 2):
            session.add(User(id=i, name=f"u{i}", email=f"u{i}@x.it", hashed_password="x", garmin_connected=True))
        session.commit()
        yield session


@pytest.fixture
def client(db):
    app = FastAPI()
    app.include_router(garmin_api.router, prefix="/garmin_api")
    app.dependency_overrides[get_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: db.get(User, 1)
    return TestClient(app)


@pytest.fixture
def use(monkeypatch):
    def install(garmin):
        monkeypatch.setattr(garmin_api, "get_garmin_client", lambda user: garmin)
        monkeypatch.setattr(garmin_api, "persist_refreshed_tokens", lambda *a: None)
        monkeypatch.setattr(garmin_api, "_fetch_polyline", lambda g, i: g.gpx.append(i))
        return garmin
    return install


def add_runs(db, n, user_id=1):
    for i in range(1, n + 1):
        db.add(Activity(garmin_id=user_id * 1000 + i, name="Corsa", distance=10000, user_id=user_id,
                        activity_type="running", date=datetime(2026, 5, i), avg_speed=4.0))
    db.commit()


def run_details(client):
    """Come il frontend: un blocco dopo l'altro fino a done."""
    skip, out = 0, []
    for _ in range(10):
        r = client.post(f"/garmin_api/importDetails?skip={skip}")
        assert r.status_code == 200, r.text
        out.append(r.json())
        skip = out[-1]["next_skip"]
        if out[-1]["done"]:
            return out
    raise AssertionError("non finisce mai")


def test_history_saves_duration_and_heart(client, db, use):
    use(FakeGarmin([summary(1), summary(2, averageHR=None, maxHR=None)]))
    assert client.post("/garmin_api/importHistory").json()["imported"] == 2
    a, b = db.exec(select(Activity).order_by(Activity.garmin_id)).all()
    assert (a.duration, a.avg_hr, a.max_hr) == (2500, 148, 171)
    assert (b.duration, b.avg_hr, b.max_hr) == (2500, None, None)


def test_history_completes_old_runs_without_gpx(client, db, use):
    add_runs(db, 1)
    garmin = use(FakeGarmin([summary(1001)]))
    assert client.post("/garmin_api/importHistory").json()["imported"] == 0
    run = db.exec(select(Activity)).one()
    assert (run.duration, run.avg_hr, run.max_hr) == (2500, 148, 171)
    assert garmin.gpx == []


def test_details_in_batches_only_own(client, db, use):
    add_runs(db, 12)
    add_runs(db, 1, user_id=2)
    garmin = use(FakeGarmin())
    assert [r["remaining"] for r in run_details(client)] == [2, 0]
    assert garmin.asked == list(range(1012, 1000, -1))  # dalla più recente
    assert len(db.exec(select(ActivityStream)).all()) == 12
    assert client.post("/garmin_api/importDetails").json() == {"saved": 0, "next_skip": 0, "remaining": 0, "done": True}


def test_details_step_over_runs_garmin_does_not_have(client, db, use):
    add_runs(db, 12)
    missing = garminconnect.GarminConnectNotFoundError("404")
    garmin = use(FakeGarmin(broken={1012: missing, 1005: missing, 1001: missing}))
    assert sum(r["saved"] for r in run_details(client)) == 9
    assert len(garmin.asked) == 12  # ognuna chiesta una volta sola


def test_details_stop_when_garmin_limits(client, db, use):
    add_runs(db, 3)
    use(FakeGarmin(broken={1002: garminconnect.GarminConnectTooManyRequestsError("429")}))
    assert client.post("/garmin_api/importDetails").status_code == 429
    assert len(db.exec(select(ActivityStream)).all()) == 1  # quella già scaricata resta


def test_details_stop_when_garmin_is_down(client, db, use):
    add_runs(db, 5)
    down = garminconnect.GarminConnectConnectionError("giù")
    garmin = use(FakeGarmin(broken={1000 + i: down for i in range(1, 6)}))
    assert client.post("/garmin_api/importDetails").status_code == 502
    assert len(garmin.asked) == 3


def test_details_respect_time_budget(client, db, use, monkeypatch):
    add_runs(db, 2)
    use(FakeGarmin())
    clock = iter([0, 0, 1000])
    monkeypatch.setattr(garmin_api, "time", SimpleNamespace(monotonic=lambda: next(clock)))
    assert client.post("/garmin_api/importDetails").json() == {"saved": 1, "next_skip": 0, "remaining": 1, "done": False}
