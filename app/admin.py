"""Pagina /admin: utenti e squadre, in sola lettura e solo per ADMIN_EMAIL.

Agli altri utenti risponde 404, come se l'indirizzo non esistesse.
Si leggono solo le colonne elencate: mai token o hash delle password.
"""
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, func, select

from app.apple_health import SOURCE as APPLE_SOURCE
from app.auth_helpers import get_current_user
from app.config import ADMIN_EMAIL
from app.database import get_session
from app.models import (
    Activity, StravaConnection, Team, TeamEvent, TeamInvite, TeamPost,
    UltrahumanConnection, User, UserTeamLink,
)


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    # Confronto esatto: l'email è univoca nel DB ma distingue le maiuscole,
    # quindi una variante registrata da altri non deve valere.
    if current_user.email != ADMIN_EMAIL:
        raise HTTPException(status_code=404, detail="Not Found")
    return current_user


router = APIRouter(dependencies=[Depends(require_admin)], include_in_schema=False)


@router.get("/overview")
def overview(db: Session = Depends(get_session)):
    users = db.exec(
        select(User.id, User.name, User.email, User.profile_img_url, User.garmin_connected, User.last_seen_at)
        .order_by(User.id.desc())
    ).all()
    teams = db.exec(select(Team.id, Team.name, Team.image_url).order_by(Team.name)).all()
    links = db.exec(select(UserTeamLink.user_id, UserTeamLink.team_id, UserTeamLink.role)).all()

    strava = set(db.exec(select(StravaConnection.user_id)).all())
    ultrahuman = set(db.exec(select(UltrahumanConnection.user_id)).all())

    activities = defaultdict(int)
    last_activity = {}
    apple = set()
    for user_id, source, count, last in db.exec(
        select(Activity.user_id, Activity.source, func.count(), func.max(Activity.date))
        .group_by(Activity.user_id, Activity.source)
    ).all():
        activities[user_id] += count
        last_activity[user_id] = max(last, last_activity.get(user_id, last))
        if source == APPLE_SOURCE:
            apple.add(user_id)

    def per_team(model, *where):
        return dict(db.exec(select(model.team_id, func.count()).where(*where).group_by(model.team_id)).all())

    events = per_team(TeamEvent)
    posts = per_team(TeamPost)
    invites = per_team(TeamInvite, TeamInvite.accepted == False)  # noqa: E712

    user_by_id = {u.id: u for u in users}
    team_by_id = {t.id: t for t in teams}
    user_teams, members = defaultdict(list), defaultdict(list)
    for user_id, team_id, role in links:
        user, team = user_by_id.get(user_id), team_by_id.get(team_id)
        if not user or not team:
            continue
        user_teams[user_id].append({"id": team_id, "name": team.name, "role": role})
        members[team_id].append({"id": user_id, "name": user.name, "email": user.email, "role": role})

    return {
        "users": [
            {
                "id": u.id,
                "name": u.name,
                "email": u.email,
                "profile_img_url": u.profile_img_url,
                "garmin": bool(u.garmin_connected),
                "strava": u.id in strava,
                "ultrahuman": u.id in ultrahuman,
                "apple": u.id in apple,
                "activities": activities[u.id],
                "last_activity": last_activity.get(u.id),
                "last_seen": f"{u.last_seen_at.isoformat()}Z" if u.last_seen_at else None,
                "teams": user_teams[u.id],
            }
            for u in users
        ],
        "teams": [
            {
                "id": t.id,
                "name": t.name,
                "image_url": t.image_url,
                "members": members[t.id],
                "events": events.get(t.id, 0),
                "posts": posts.get(t.id, 0),
                "pending_invites": invites.get(t.id, 0),
            }
            for t in teams
        ],
    }
