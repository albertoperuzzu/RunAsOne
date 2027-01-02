import os
from sqlmodel import SQLModel, Field, Relationship, UniqueConstraint
from sqlalchemy import Column, Index, JSON, BigInteger
from sqlalchemy.dialects.postgresql import JSONB
from typing import Optional, List
from datetime import datetime
from datetime import time as TimeType
from datetime import date as DateType

if os.environ.get("DATABASE_URL", "").startswith("postgres"):
    JsonType = JSONB
else:
    JsonType = JSON


class Activity(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    garmin_id: Optional[int] = Field(default=None, sa_column=Column(BigInteger, nullable=True, index=True))
    source: str = Field(default="garmin", sa_column_kwargs={"server_default": "garmin"})
    external_id: Optional[str] = Field(default=None)  # id nella fonte, se non è Garmin
    name: str
    distance: Optional[float] = Field(default=None)
    elevation : Optional[float] = Field(default=None)
    user_id: int = Field(foreign_key="user.id", nullable=False)
    activity_type: str = Field(default=None, alias="type")
    date: datetime
    start_act: Optional[List[float]] = Field(sa_column=Column(JsonType), default=None)
    end_act: Optional[List[float]] = Field(sa_column=Column(JsonType), default=None)
    summary_polyline: Optional[str] = Field(default=None)
    avg_speed : Optional[float] = Field(default=None)
    max_speed : Optional[float] = Field(default=None)
    elev_high : Optional[float] = Field(default=None)
    duration: Optional[float] = Field(default=None)  # secondi
    avg_hr: Optional[float] = Field(default=None)    # bpm
    max_hr: Optional[float] = Field(default=None)    # bpm
    __table_args__ = (
        UniqueConstraint("garmin_id", "user_id"),
        Index("ux_activity_user_source_external", "user_id", "source", "external_id", unique=True),
    )
    user: Optional["User"] = Relationship(back_populates="activities")


class UserTeamLink(SQLModel, table=True):
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    team_id: int = Field(foreign_key="team.id", primary_key=True)
    role: str = Field(default="member")


class Team(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(nullable=False, unique=True)
    image_url: Optional[str] = Field(default=None)
    members: List["User"] = Relationship(back_populates="teams", link_model=UserTeamLink)
    events: List["TeamEvent"] = Relationship(back_populates="team")


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    email: str = Field(index=True, nullable=False, unique=True)
    hashed_password: str
    garmin_connected: bool = Field(default=False)
    garmin_session_data: Optional[str] = Field(default=None, repr=False)
    garmin_mfa_state: Optional[str] = Field(default=None, repr=False)  # login Garmin in attesa del codice MFA
    profile_img_url: Optional[str] = Field(nullable=False, default="/public/default_user_img.jpg")
    last_seen_at: Optional[datetime] = Field(default=None)  # UTC; la vede solo l'admin
    activities: List[Activity] = Relationship(back_populates="user")
    teams: List["Team"] = Relationship(back_populates="members", link_model=UserTeamLink)


class StravaConnection(SQLModel, table=True):
    """Solo i token: le attività Strava non si salvano (vedi strava_auth.py)."""
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    access_token: str = Field(repr=False)
    refresh_token: str = Field(repr=False)
    expires_at: int


class UltrahumanConnection(SQLModel, table=True):
    """Solo i token: i dati di salute non si salvano (vedi ultrahuman.py)."""
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    access_token: str = Field(repr=False)
    refresh_token: str = Field(repr=False)
    expires_at: int


class TrainingThreshold(SQLModel, table=True):
    """Soglia scelta dall'utente. Tabella a parte e non in User: è un dato solo suo."""
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    pace_s_km: Optional[float] = Field(default=None)
    hr: Optional[float] = Field(default=None)


class UserCreate(SQLModel):
    email: str
    name: str
    password: str


class TeamInvite(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    team_id: int = Field(foreign_key="team.id")
    user_id: int = Field(foreign_key="user.id")
    accepted: bool = Field(default=False)
    team: Optional["Team"] = Relationship()
    user: Optional["User"] = Relationship()


class TeamEvent(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    team_id: int = Field(foreign_key="team.id")
    creator_id: int = Field(foreign_key="user.id")
    date: DateType = Field(nullable=False)
    hour: TimeType = Field(nullable=False)
    name: str = Field(nullable=False)
    description: str = Field(nullable=False)
    start_place: str = Field(nullable=False)
    end_place: Optional[str] = None
    event_type: Optional[str] = None
    distance_km: Optional[float] = None
    event_img_url: Optional[str] = Field(default=None)
    path_id: Optional[int] = Field(default=None, foreign_key="userpath.id")
    team: Optional["Team"] = Relationship(back_populates="events")


class CalendarItem(SQLModel, table=True):
    """Gara ("race") o promemoria per il pettorale ("bib"). Personale: la vede solo chi la crea."""
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    kind: str
    date: DateType = Field(nullable=False)
    title: Optional[str] = None
    notes: Optional[str] = None
    place: Optional[str] = None
    hour: Optional[TimeType] = None
    url: Optional[str] = None
    distance_km: Optional[float] = None
    elevation_m: Optional[float] = None


class UserPath(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    name: str
    photo_url: Optional[str] = Field(default=None)
    summary_polyline: Optional[str] = Field(default=None)
    distance: Optional[float] = Field(default=None)       # metres
    elevation_gain: Optional[float] = Field(default=None) # D+ metres
    gpx_url: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class EventPhoto(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    event_id: int = Field(foreign_key="teamevent.id")
    user_id: int = Field(foreign_key="user.id")
    photo_url: str
    created_at: datetime = Field(default_factory=datetime.utcnow)


class PostPhoto(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    post_id: int = Field(foreign_key="teampost.id")
    user_id: int = Field(foreign_key="user.id")
    photo_url: str
    created_at: datetime = Field(default_factory=datetime.utcnow)


class TeamPost(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    team_id: int = Field(foreign_key="team.id")
    user_id: int = Field(foreign_key="user.id")
    title: str
    description: str
    photo_url: Optional[str] = Field(default=None)
    event_id: Optional[int] = Field(default=None, foreign_key="teamevent.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)


class Notification(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    team_id: int = Field(foreign_key="team.id")
    post_id: Optional[int] = Field(default=None, foreign_key="teampost.id")
    message: str
    is_read: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)