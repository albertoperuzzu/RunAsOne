"""Gare e promemoria personali, e inviti alle uscite."""
import os

os.environ.setdefault("SECRET_KEY", "test")
os.environ.setdefault("ALGORITHM", "HS256")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from app import calendar_items, db_search
from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import Notification, Team, User, UserTeamLink


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for i in (1, 2, 3):
            session.add(User(id=i, name=f"u{i}", email=f"u{i}@x.it", hashed_password="x"))
        session.add(Team(id=1, name="Lupi"))
        session.commit()
        for i in (1, 2, 3):
            session.add(UserTeamLink(user_id=i, team_id=1))
        session.commit()
        yield session


@pytest.fixture
def as_user(db):
    app = FastAPI()
    app.include_router(calendar_items.router, prefix="/calendar_items")
    app.include_router(db_search.router, prefix="/db")
    app.dependency_overrides[get_session] = lambda: db

    def client(user_id):
        app.dependency_overrides[get_current_user] = lambda: db.get(User, user_id)
        return TestClient(app)
    return client


def test_race_fields_are_optional(as_user):
    res = as_user(1).post("/calendar_items", json={"kind": "race", "date": "2027-04-04", "title": " ", "hour": None})
    assert res.status_code == 201
    assert res.json()["title"] is None


def test_race_keeps_all_fields(as_user):
    race = {"kind": "race", "date": "2027-04-04", "title": "Maratona", "place": "Milano", "hour": "09:10:00",
            "url": "https://gara.it", "distance_km": 42.195, "elevation_m": 120}
    as_user(1).post("/calendar_items", json=race)
    saved = as_user(1).get("/calendar_items").json()
    assert len(saved) == 1 and race.items() <= saved[0].items()


@pytest.mark.parametrize("bad", [
    {"kind": "bib", "title": "  "},
    {"kind": "bib"},
    {"kind": "race", "url": "javascript:alert(1)"},
    {"kind": "race", "distance_km": -1},
    {"kind": "altro"},
])
def test_rejects_invalid(as_user, bad):
    assert as_user(1).post("/calendar_items", json={"date": "2027-04-04", **bad}).status_code == 422


def test_items_are_private(as_user):
    bib = {"kind": "bib", "date": "2027-02-01", "title": "Pettorale", "notes": "Entro le 12"}
    item = as_user(1).post("/calendar_items", json=bib).json()["id"]
    other = as_user(2)
    assert other.get("/calendar_items").json() == []
    assert other.put(f"/calendar_items/{item}", json=bib).status_code == 404
    assert other.delete(f"/calendar_items/{item}").status_code == 404
    owner = as_user(1)
    assert owner.put(f"/calendar_items/{item}", json={**bib, "title": "Nuovo"}).json()["title"] == "Nuovo"
    assert owner.delete(f"/calendar_items/{item}").status_code == 204
    assert owner.get("/calendar_items").json() == []


@pytest.mark.parametrize("invite, expected", [(None, {2, 3}), ("all", {2, 3}), ("3", {3}), ("none", set()), ("1,99", set())])
def test_event_invites(as_user, db, invite, expected):
    form = {"date": "2027-02-01", "hour": "09:15", "name": "Lungo", "description": "Piano", "start_place": "Darsena"}
    res = as_user(1).post("/db/teams/1/create_event", data={**form, **({"invite": invite} if invite else {})})
    assert res.status_code == 200
    assert {n.user_id for n in db.exec(select(Notification)).all()} == expected


def test_event_rejects_bad_invites(as_user):
    form = {"date": "2027-02-01", "hour": "09:15", "name": "Lungo", "description": "Piano", "start_place": "Darsena", "invite": "x"}
    assert as_user(1).post("/db/teams/1/create_event", data=form).status_code == 422
