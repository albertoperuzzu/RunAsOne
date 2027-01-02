"""Esecuzione: python -m pytest tests (serve pytest, non incluso in requirements.txt)."""
import os
from datetime import datetime

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app import activity_streams
from app.activity_streams import StreamsUnavailable, normalize_streams, parse_garmin_details, save_streams
from app.analysis import category, compute_best_efforts, compute_splits, router, summarize
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, User


def steady(n=251, speed=4.0, step=10):
    t = [i * step for i in range(n)]
    return {"time_s": t, "distance_m": [x * speed for x in t]}


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for i in (1, 2):
            session.add(User(id=i, name=f"u{i}", email=f"u{i}@x.it", hashed_password="x"))
        for i, owner in ((1, 1), (2, 2)):
            session.add(Activity(id=i, garmin_id=i, name="Corsa", distance=10000, user_id=owner,
                                 activity_type="running", date=datetime(2026, 5, i), avg_speed=4.0))
        session.commit()
        yield session


@pytest.fixture
def client(db):
    app = FastAPI()
    app.include_router(router, prefix="/analysis")
    app.dependency_overrides[get_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: db.get(User, 1)
    return TestClient(app)


def test_splits_steady_pace_and_partial_last():
    s = steady(n=261)  # 10,4 km a 4 m/s
    splits = compute_splits(s)
    assert len(splits) == 11
    assert all(x["pace_s_km"] == pytest.approx(250) for x in splits)
    assert splits[-1]["distance_m"] == pytest.approx(400)


def test_best_effort_finds_fast_section():
    # 2 km a 4 m/s, 1 km a 5 m/s, 2 km a 4 m/s
    t, d = [0.0], [0.0]
    for speed, metres in ((4, 2000), (5, 1000), (4, 2000)):
        for _ in range(metres // 20):
            d.append(d[-1] + 20)
            t.append(t[-1] + 20 / speed)
    best = {e["distance_m"]: e for e in compute_best_efforts({"time_s": t, "distance_m": d})}
    assert best[1000]["duration_s"] == pytest.approx(200)
    assert best[1000]["start_m"] == pytest.approx(2000)
    assert 10000 not in best


def test_split_elevation_ignores_noise():
    s = steady()
    s["altitude_m"] = [100 + (i % 2) for i in range(251)]
    assert compute_splits(s)[0]["elevation_gain_m"] == 0


def test_normalize_drops_bad_samples_and_empty_series():
    out = normalize_streams({
        "time_s": [0, 1, 1, None, 3], "distance_m": [0, 3, 4, 5, 9],
        "heart_rate": [None] * 5, "altitude_m": [1, 2, 3, 4, 5],
    })
    assert out == {"time_s": [0, 1, 3], "distance_m": [0, 3, 9], "altitude_m": [1, 2, 5]}


GARMIN = {
    "metricDescriptors": [
        {"metricsIndex": 2, "key": "sumDistance"}, {"metricsIndex": 0, "key": "sumDuration"},
        {"metricsIndex": 1, "key": "directRunCadence"},
    ],
    "activityDetailMetrics": [{"metrics": [0, 80, 0]}, {"metrics": [2500, 85, 10000]}],
}


def test_garmin_parser_uses_descriptors():
    s = parse_garmin_details(GARMIN, 10000)
    assert s == {"time_s": [0, 2500], "distance_m": [0, 10000], "cadence_spm": [160, 170]}


def test_garmin_parser_rejects_wrong_units():
    with pytest.raises(StreamsUnavailable):
        parse_garmin_details(GARMIN, 100)


def test_summary_keeps_the_source_type():
    act = Activity(id=1, name="Giro", user_id=1, activity_type="mountain_biking", distance=1000, date=datetime(2027, 1, 1))
    found = summarize(act)
    assert (found["category"], found["activity_type"]) == ("ride", "mountain_biking")  # la MTB si riconosce solo dal tipo


def test_category_across_sources():
    assert [category(x) for x in ("trail_running", "Run", "HKWorkoutActivityTypeRunning", "mountain_biking", None)] \
        == ["trail", "run", "run", "ride", "other"]


def test_list_only_own_and_derives_duration(client):
    rows = client.get("/analysis/activities").json()
    assert [r["id"] for r in rows] == [1]
    assert rows[0]["duration_s"] == 2500


def test_detail_is_private(client):
    assert client.get("/analysis/activities/2").status_code == 404


def test_detail_fetches_once_then_uses_cache(client, monkeypatch):
    calls = []
    monkeypatch.setitem(activity_streams.PROVIDERS, "garmin", lambda *a: calls.append(1) or steady())
    for _ in range(2):
        body = client.get("/analysis/activities/1").json()
        assert len(body["splits"]) == 10
    assert len(calls) == 1


def test_detail_without_garmin_still_returns_summary(client):
    body = client.get("/analysis/activities/1").json()
    assert body["streams"] is None and "Garmin" in body["streams_error"]
    assert body["activity"]["distance_m"] == 10000


def test_save_streams_is_source_agnostic(client, db):
    s = steady()
    s["heart_rate"] = [150] * 251
    save_streams(db, db.get(Activity, 1), "apple_health", s)
    assert client.get("/analysis/activities").json()[0]["avg_hr"] == 150


def test_routes_only_own_and_reduced(client, db):
    import polyline
    line = polyline.encode([(45 + i / 1000, 7.0) for i in range(1000)])
    for i in (1, 2):
        a = db.get(Activity, i)
        a.summary_polyline = line
        db.add(a)
    db.commit()
    body = client.get("/analysis/routes?ids=1&ids=2").json()
    assert list(body) == ["1"]
    assert 100 <= len(body["1"]) <= 110 and body["1"][-1] == [45.999, 7.0]
