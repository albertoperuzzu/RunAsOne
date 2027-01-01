"""Voci personali del calendario: gare e promemoria per il pettorale. Le vede solo chi le crea."""
from datetime import date as DateType, time as TimeType
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlmodel import Session, select

from app.auth_helpers import get_current_user
from app.database import get_session
from app.models import CalendarItem, User

router = APIRouter()


class CalendarItemInput(BaseModel):
    kind: Literal["race", "bib"]
    date: DateType
    title: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=2000)
    place: Optional[str] = Field(default=None, max_length=200)
    hour: Optional[TimeType] = None
    url: Optional[str] = Field(default=None, max_length=500)
    distance_km: Optional[float] = Field(default=None, ge=0)
    elevation_m: Optional[float] = Field(default=None, ge=0)

    @field_validator("title", "notes", "place", "url")
    @classmethod
    def blank_is_none(cls, v):
        return (v or "").strip() or None

    @field_validator("url")
    @classmethod
    def only_web_links(cls, v):
        # Il link diventa un href: niente "javascript:" e simili
        if v and not v.lower().startswith(("http://", "https://")):
            raise ValueError("Il link deve iniziare con http:// o https://")
        return v

    @model_validator(mode="after")
    def bib_needs_title(self):
        if self.kind == "bib" and not self.title:
            raise ValueError("Il titolo è obbligatorio")
        return self


def _own(item_id: int, user: User, db: Session) -> CalendarItem:
    item = db.get(CalendarItem, item_id)
    if not item or item.user_id != user.id:
        raise HTTPException(status_code=404, detail="Voce non trovata")
    return item


@router.get("")
def list_items(db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return db.exec(
        select(CalendarItem).where(CalendarItem.user_id == current_user.id).order_by(CalendarItem.date, CalendarItem.id)
    ).all()


@router.post("", status_code=201)
def create_item(data: CalendarItemInput, db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    item = CalendarItem(user_id=current_user.id, **data.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.put("/{item_id}")
def update_item(item_id: int, data: CalendarItemInput, db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    item = _own(item_id, current_user, db)
    for key, value in data.model_dump().items():
        setattr(item, key, value)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/{item_id}", status_code=204)
def delete_item(item_id: int, db: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    db.delete(_own(item_id, current_user, db))
    db.commit()
