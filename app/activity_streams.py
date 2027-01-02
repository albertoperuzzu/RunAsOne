"""Serie temporali di un'attività (passo, frequenza cardiaca, quota...), indipendenti dalla fonte.

Ogni fonte converte i propri dati nelle chiavi di STREAM_KEYS e li salva con save_streams().
Chi le legge (app/analysis.py) non sa da dove arrivano.

Due modi per alimentarle:
- all'import, chiamando save_streams() (es. file o export che contengono già le serie);
- su richiesta, registrando un downloader in PROVIDERS: viene chiamato alla prima
  apertura del dettaglio e il risultato resta in cache nel DB.

Strava non va aggiunto qui: le sue regole API non permettono di archiviare i dati.
"""
import logging
from datetime import datetime
from typing import Callable, Dict, List, Optional

import garminconnect
from fastapi import HTTPException
from sqlalchemy import Column
from sqlalchemy.exc import IntegrityError
from sqlmodel import Field, Session, SQLModel

from app.garmin_auth import get_garmin_client, persist_refreshed_tokens
from app.models import Activity, JsonType, User

logger = logging.getLogger(__name__)

# Liste parallele, tutte della stessa lunghezza, None dove il campione manca.
# time_s: secondi di attività, pause escluse. cadence_spm: passi al minuto (entrambi i piedi).
STREAM_KEYS = (
    "time_s", "distance_m", "altitude_m", "heart_rate", "cadence_spm",
    "speed_mps", "power_w", "lat", "lng",
)

Streams = Dict[str, List[Optional[float]]]


class StreamsUnavailable(Exception):
    """Serie non disponibili. Il messaggio viene mostrato all'utente."""


class ActivityStream(SQLModel, table=True):
    activity_id: int = Field(foreign_key="activity.id", primary_key=True, ondelete="CASCADE")
    source: str
    data: dict = Field(sa_column=Column(JsonType, nullable=False))
    # Duplicati fuori dal JSON: servono agli elenchi senza caricare le serie.
    duration_s: Optional[float] = Field(default=None)
    avg_hr: Optional[float] = Field(default=None)
    max_hr: Optional[float] = Field(default=None)
    avg_power: Optional[float] = Field(default=None)
    avg_cadence: Optional[float] = Field(default=None)
    # Misure per il carico, vedi app/training.py
    metrics: Optional[dict] = Field(default=None, sa_column=Column(JsonType(none_as_null=True)))
    fetched_at: datetime = Field(default_factory=datetime.utcnow)


def normalize_streams(raw: Streams) -> Streams:
    """Valida le serie: tempo e distanza obbligatori e mai decrescenti."""
    unknown = set(raw) - set(STREAM_KEYS)
    if unknown:
        raise ValueError(f"Serie sconosciute: {sorted(unknown)}")
    if not raw.get("time_s") or not raw.get("distance_m"):
        raise StreamsUnavailable("Questa attività non ha dati di tempo e distanza.")
    if len({len(v) for v in raw.values() if v}) != 1:
        raise ValueError("Le serie devono avere la stessa lunghezza")

    keep = []
    last_t, last_d = float("-inf"), float("-inf")
    for i, (t, d) in enumerate(zip(raw["time_s"], raw["distance_m"])):
        if t is None or d is None or t <= last_t or d < last_d:
            continue
        keep.append(i)
        last_t, last_d = t, d
    if len(keep) < 2:
        raise StreamsUnavailable("Questa attività ha troppi pochi campioni.")

    out = {}
    for key in STREAM_KEYS:
        values = [raw[key][i] for i in keep] if raw.get(key) else []
        if any(v is not None for v in values):
            out[key] = values
    return out


def time_weighted_mean(time_s, values, start=0, end=None) -> Optional[float]:
    """Media pesata sul tempo: i campioni non sono a intervalli regolari."""
    end = len(time_s) if end is None else end
    total = weight = 0.0
    for i in range(max(start, 1), end):
        if values[i] is None:
            continue
        dt = time_s[i] - time_s[i - 1]
        total += values[i] * dt
        weight += dt
    return total / weight if weight else None


def save_streams(db: Session, activity: Activity, source: str, streams: Streams) -> ActivityStream:
    """Salva (o sostituisce) le serie di un'attività già presente nel DB."""
    from app.training import category, compute_metrics  # qui: training importa questo modulo

    data = normalize_streams(streams)
    hr = data.get("heart_rate")

    def average(key):
        return time_weighted_mean(data["time_s"], data[key]) if data.get(key) else None

    activity_id = activity.id
    values = dict(
        source=source,
        data=data,
        duration_s=data["time_s"][-1] - data["time_s"][0],
        avg_hr=average("heart_rate"),
        max_hr=max((v for v in hr if v is not None), default=None) if hr else None,
        avg_power=average("power_w"),
        avg_cadence=average("cadence_spm"),
        metrics=compute_metrics(data, category(activity.activity_type)),
        fetched_at=datetime.utcnow(),
    )
    row = db.get(ActivityStream, activity_id) or ActivityStream(activity_id=activity_id, source=source, data=data)
    for key, value in values.items():
        setattr(row, key, value)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        # Due richieste contemporanee per la stessa attività: vale quella arrivata prima.
        db.rollback()
        row = db.get(ActivityStream, activity_id)
        if row is None:
            raise
    db.refresh(row)
    return row


# ── Garmin ──────────────────────────────────────────────────────────────────

GARMIN_KEYS = {
    "time_s": ("sumDuration",),
    "distance_m": ("sumDistance",),
    "altitude_m": ("directElevation",),
    "heart_rate": ("directHeartRate",),
    "cadence_spm": ("directDoubleCadence",),
    "speed_mps": ("directSpeed",),
    "power_w": ("directPower",),
    "lat": ("directLatitude",),
    "lng": ("directLongitude",),
}


def parse_garmin_details(details: dict, expected_distance: Optional[float] = None) -> Streams:
    """Converte la risposta di get_activity_details. La posizione dei valori cambia
    da un dispositivo all'altro ed è descritta da metricDescriptors."""
    index = {
        d["key"]: d["metricsIndex"]
        for d in details.get("metricDescriptors") or []
        if d.get("key") is not None and d.get("metricsIndex") is not None
    }
    samples = [s.get("metrics") or [] for s in details.get("activityDetailMetrics") or []]

    def column(key):
        i = index[key]
        return [s[i] if i < len(s) else None for s in samples]

    streams = {}
    for name, candidates in GARMIN_KEYS.items():
        for key in candidates:
            if key in index:
                streams[name] = column(key)
                break
    if "cadence_spm" not in streams and "directRunCadence" in index:
        # directRunCadence conta un piede solo
        streams["cadence_spm"] = [v * 2 if v is not None else None for v in column("directRunCadence")]

    # API non ufficiale: se le unità cambiassero, meglio nessun grafico che grafici sbagliati.
    last = next((d for d in reversed(streams.get("distance_m") or []) if d is not None), None)
    if expected_distance and last is not None and not 0.5 < last / expected_distance < 2:
        logger.warning("Garmin: distanza della serie %s incoerente con il riepilogo %s", last, expected_distance)
        raise StreamsUnavailable("Garmin ha restituito dati incoerenti per questa attività.")
    return streams


def download_garmin_streams(garmin: garminconnect.Garmin, activity: Activity) -> Streams:
    details = garmin.get_activity_details(activity.garmin_id, maxchart=2000, maxpoly=0)
    return parse_garmin_details(details or {}, activity.distance)


def fetch_garmin_streams(activity: Activity, user: User, db: Session) -> Streams:
    garmin = get_garmin_client(user)
    streams = download_garmin_streams(garmin, activity)
    persist_refreshed_tokens(garmin, user, db)
    return streams


# source -> funzione che scarica le serie
PROVIDERS: Dict[str, Callable[[Activity, User, Session], Streams]] = {
    "garmin": fetch_garmin_streams,
}


def activity_source(activity: Activity) -> Optional[str]:
    """Usa Activity.source se il modello ce l'ha, altrimenti deduce dagli id esterni."""
    source = getattr(activity, "source", None)
    if source:
        return str(source).lower()
    return "garmin" if getattr(activity, "garmin_id", None) else None


def get_or_fetch_streams(activity: Activity, user: User, db: Session) -> ActivityStream:
    row = db.get(ActivityStream, activity.id)
    if row:
        return row
    source = activity_source(activity)
    provider = PROVIDERS.get(source)
    if provider is None:
        raise StreamsUnavailable("Per questa attività non ci sono dati di dettaglio.")
    try:
        return save_streams(db, activity, source, provider(activity, user, db))
    except StreamsUnavailable:
        raise
    except HTTPException as e:  # account non collegato, sessione scaduta, limite richieste
        raise StreamsUnavailable(str(e.detail))
    except garminconnect.GarminConnectTooManyRequestsError:
        raise StreamsUnavailable("Garmin sta limitando le richieste. Riprova tra qualche minuto.")
    except Exception:
        db.rollback()
        logger.exception("Download serie fallito (%s, attività %s)", source, activity.id)
        raise StreamsUnavailable("Non sono riuscito a scaricare i dati di dettaglio. Riprova più tardi.")
