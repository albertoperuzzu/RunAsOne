"""Esecuzione: python -m pytest tests (serve pytest, non incluso in requirements.txt)."""
import os
from datetime import datetime, timedelta

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.activity_streams import ActivityStream, save_streams
from app.analysis import router
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Activity, User
from app.training import compute_best_efforts, compute_metrics, hr_points, training_load, zone_limits, zone_seconds

THRESHOLD = {"pace_s_km": 250, "hr": 170}  # 4 m/s


def steady(minutes=60, speed=4.0, hr=None, slope=0.0):
    t = list(range(0, minutes * 60 + 1, 10))
    d = [x * speed for x in t]
    out = {"time_s": t, "distance_m": d, "altitude_m": [x * slope for x in d]}
    if hr:
        out["heart_rate"] = [hr] * len(t)
    return out


def load(data, kind="run", threshold=THRESHOLD):
    return training_load(kind, data["time_s"][-1], compute_metrics(data, kind), None, None, threshold)


def test_one_hour_at_threshold_is_100():
    assert load(steady())["score"] == pytest.approx(100, abs=0.5)
    assert load(steady(hr=170), kind="ride")["score"] == pytest.approx(100, abs=0.5)


def test_intensity_counts_more_than_distance():
    easy, hard = load(steady(minutes=60, speed=3.0)), load(steady(minutes=45, speed=4.0))  # stessi km
    assert easy["score"] == pytest.approx(56.25, abs=0.5) and hard["score"] == pytest.approx(75, abs=0.5)
    assert easy["intensity"] == pytest.approx(0.75, abs=0.01)


def test_climbing_counts_as_faster_pace():
    assert load(steady(speed=3.0, slope=0.05))["score"] > load(steady(speed=3.0))["score"] * 1.3


def test_intervals_score_more_than_even_pace():
    """Stessa distanza e stesso tempo: 3 minuti forti e 3 piano contro passo costante."""
    t, d = [0], [0.0]
    for i in range(1, 361):
        t.append(i * 10)
        d.append(d[-1] + 10 * (4.5 if (i // 18) % 2 else 2.5))
    assert load({"time_s": t, "distance_m": d})["score"] > load(steady(speed=3.5))["score"] * 1.1


def test_hr_points_follow_friel():
    assert [round(hr_points(x)) for x in (0.4, 0.7, 0.85, 0.9, 1.0, 1.3)] == [0, 20, 40, 60, 100, 140]


def test_which_measure_is_used():
    data = steady(hr=150)
    assert load(data)["method"] == "pace"
    assert load(data, kind="trail")["method"] == "heart"
    assert load(steady(), kind="trail")["method"] == "pace"  # senza battito
    assert load(data, threshold={"pace_s_km": None, "hr": 170})["method"] == "heart"
    assert load(steady(), kind="hike") is None
    assert load(data, threshold={"pace_s_km": None, "hr": None}) is None


def test_without_streams_it_is_rough():
    out = training_load("run", 3600, None, 4.0, None, THRESHOLD)
    assert out["rough"] and out["score"] == pytest.approx(100)


def test_zone_limits_from_threshold():
    assert zone_limits(THRESHOLD) == {"heart": [145, 153, 162, 170], "pace": [322, 285, 265, 250]}
    assert zone_limits({"pace_s_km": None, "hr": None}) == {"heart": None, "pace": None}


@pytest.mark.parametrize("hr, speed, zone", [
    (144, 1000 / 330, 0), (145, 1000 / 322, 1), (152, 1000 / 290, 1), (153, 1000 / 285, 2), (169, 1000 / 255, 3), (170, 4.0, 4),
])
def test_time_goes_to_the_right_zone(hr, speed, zone):
    zones = zone_seconds(compute_metrics(steady(minutes=40, speed=speed, hr=hr), "run"), THRESHOLD)
    expected = [2400 if i == zone else 0 for i in range(5)]
    assert zones == {"heart": expected, "pace": expected}


def test_zones_need_data_and_threshold():
    metrics = compute_metrics(steady(hr=150), "ride")
    assert zone_seconds(metrics, THRESHOLD)["pace"] is None and sum(zone_seconds(metrics, THRESHOLD)["heart"]) == 3600
    assert zone_seconds(None, THRESHOLD) == {"heart": None, "pace": None}
    assert zone_seconds(metrics, {"pace_s_km": None, "hr": None})["heart"] is None


def test_stops_are_not_in_pace_zones():
    t = list(range(0, 1201, 5))
    d = [min(x, 600) * 4.0 for x in t]  # 10 minuti di corsa, 10 da fermo
    assert sum(zone_seconds(compute_metrics({"time_s": t, "distance_m": d}, "run"), THRESHOLD)["pace"]) == pytest.approx(600, abs=30)


def test_gps_jump_is_not_a_record():
    data = steady(minutes=30)
    jump = [x + (600 if i > 60 else 0) for i, x in enumerate(data["distance_m"])]  # 600 m in 10 secondi
    efforts = {e["distance_m"]: e["duration_s"] for e in compute_best_efforts({**data, "distance_m": jump})}
    assert efforts[400] == pytest.approx(100)


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for i in (1, 2):
            session.add(User(id=i, name=f"u{i}", email=f"u{i}@x.it", hashed_password="x"))
        session.commit()
        yield session


def client_of(db, user_id=1):
    app = FastAPI()
    app.include_router(router, prefix="/analysis")
    app.dependency_overrides[get_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: db.get(User, user_id)
    return TestClient(app)


def add_run(db, data, days_ago=1, user_id=1):
    a = Activity(garmin_id=None, name="Corsa", distance=data["distance_m"][-1], user_id=user_id, activity_type="running",
                 date=datetime.now() - timedelta(days=days_ago))
    db.add(a)
    db.commit()
    save_streams(db, a, "garmin", data)
    return a.id


def test_estimate_from_best_recent_half_hour(db):
    add_run(db, steady(minutes=40, speed=3.0, hr=140))
    fast = add_run(db, steady(minutes=35, speed=4.0, hr=168))
    add_run(db, steady(minutes=35, speed=5.0), days_ago=120)   # troppo vecchia
    add_run(db, steady(minutes=20, speed=5.0))                 # troppo breve
    add_run(db, steady(minutes=35, speed=5.0), user_id=2)      # di un altro
    body = client_of(db).get("/analysis/threshold").json()
    assert (body["pace_s_km"], body["hr"], body["proposal"]["activity_id"]) == (250, 168, fast)
    assert body["pace_s_km_estimated"] and body["hr_estimated"]


def test_saved_threshold_changes_scores_and_is_private(db):
    run = add_run(db, steady(speed=4.0, hr=160))
    client = client_of(db)
    assert client.get("/analysis/activities").json()[0]["load"]["score"] == pytest.approx(100, abs=0.5)
    body = client.put("/analysis/threshold", json={"pace_s_km": 200, "hr": None}).json()
    assert body["pace_s_km"] == 200 and not body["pace_s_km_estimated"] and body["hr_estimated"]
    for score in (client.get("/analysis/activities").json()[0], client.get(f"/analysis/activities/{run}").json()["activity"]):
        assert score["load"]["score"] == pytest.approx(64, abs=0.5)
    assert client_of(db, 2).get("/analysis/threshold").json()["pace_s_km"] is None
    assert client.put("/analysis/threshold", json={}).json()["pace_s_km"] == 250  # si torna alla stima


@pytest.mark.parametrize("bad", [{"pace_s_km": 20}, {"hr": 300}, {"pace_s_km": "x"}])
def test_rejects_impossible_threshold(db, bad):
    assert client_of(db).put("/analysis/threshold", json=bad).status_code == 422


def test_list_carries_efforts_and_zones(db):
    run = add_run(db, steady(minutes=45, hr=160))
    client = client_of(db)
    row = client.get("/analysis/activities").json()[0]
    assert row["efforts"] == {"400": 100, "1000": 250, "5000": 1250, "10000": 2500}
    assert row["zones"] == {"heart": [0, 0, 0, 0, 2700], "pace": [0, 0, 0, 0, 2700]}
    detail = client.get(f"/analysis/activities/{run}").json()
    assert detail["activity"]["zones"] == row["zones"] and detail["threshold"]["zones"]["heart"][3] == 160


def test_old_streams_are_completed(db):
    run = add_run(db, steady())
    row = db.get(ActivityStream, run)
    row.metrics = {"v": 1, "norm_speed_mps": 3}  # di una versione precedente
    db.add(row)
    db.commit()
    body = client_of(db).get("/analysis/activities").json()[0]
    assert not body["load"]["rough"] and body["efforts"]["1000"] == 250
    db.expire_all()
    assert db.get(ActivityStream, run).metrics["norm_speed_mps"] == pytest.approx(4, abs=0.01)
