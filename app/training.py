"""Soglia personale e punteggio di carico di un'attività.

Il punteggio vale 100 per un'ora alla soglia, come il TSS di TrainingPeaks:
- dal passo: ore × (passo equivalente in piano / passo di soglia)² × 100;
- dal battito: punti all'ora secondo la percentuale del battito di soglia (HR_POINTS).

Le misure che non dipendono dalla soglia (compute_metrics) si salvano con le serie, così
cambiando soglia i punteggi si ricalcolano senza rileggerle.

Fonti: J. Friel su TrainingPeaks, "Estimating Training Stress Score" (punti all'ora) e
"Quick Guide to Setting Zones" (prova di 30 minuti: passo medio di tutta la prova,
battito medio degli ultimi 20 minuti; zone in percentuale della soglia).
"""
from bisect import bisect_left, bisect_right
from datetime import datetime, timedelta
from math import ceil
from typing import List, Optional

from sqlmodel import Session, select

from app.activity_streams import ActivityStream, time_weighted_mean
from app.insights import fill, grades, rolling_mean, running_cost, speeds
from app.models import Activity, TrainingThreshold

METRICS_VERSION = 2     # da aumentare se cambia compute_metrics: le righe vecchie si ricalcolano
TEST_S = 30 * 60
TEST_HR_S = 20 * 60
ESTIMATE_DAYS = 90
MAX_SPEED = 9.0         # m/s: oltre è un errore del GPS, e la quarta potenza lo ingigantirebbe
MIN_HR_COVERAGE = 0.5
# (% del battito di soglia, punti all'ora). Da 85% in su sono i valori di Friel (fine Z1 40, fine Z2 60,
# soglia 100); sotto, Friel dà 20 per la parte bassa della Z1 senza dire a che percentuale: 70% è una scelta nostra.
HR_POINTS = ((0.5, 0), (0.7, 20), (0.85, 40), (0.9, 60), (1.0, 100), (1.1, 140))

# Inizio delle zone 2-5. Friel divide la quinta in tre parti: qui è una sola, da soglia in su.
HR_ZONES = (0.85, 0.90, 0.95, 1.0)      # del battito di soglia
PACE_ZONES = (1.29, 1.14, 1.06, 1.0)    # del passo di soglia: un numero più basso è più veloce
SLOWEST_PACE = 900      # s/km: oltre è quasi fermo

# Un solo campione più lungo e più veloce di così è un salto del GPS
JUMP_M, JUMP_MPS = 20, 12
# Distanza -> secondi sotto cui è un errore del GPS e non un record (poco meno dei record mondiali)
BEST_EFFORTS = {400: 43, 1000: 130, 5000: 750, 10000: 1560, 21097.5: 3380, 42195: 7100}


def category(activity_type: Optional[str]) -> str:
    """Riporta i tipi delle varie fonti (trail_running, TrailRun, ...) a poche categorie."""
    t = (activity_type or "").lower()
    if "trail" in t:
        return "trail"
    if "run" in t:
        return "run"
    if "hik" in t or "walk" in t:
        return "hike"
    if "bik" in t or "cycl" in t or "ride" in t:
        return "ride"
    return "other"


def value_at(xs: List[float], ys: List[float], x: float) -> float:
    """Interpolazione lineare con xs non decrescente e x dentro l'intervallo."""
    i = bisect_left(xs, x)
    if i == 0:
        return ys[0]
    x0, x1 = xs[i - 1], xs[i]
    return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - x0) / (x1 - x0)


def compute_best_efforts(data: dict) -> List[dict]:
    """Tratto continuo più veloce per ciascuna distanza classica."""
    time_s, dist = data["time_s"], data["distance_m"]
    jumps = [0]
    for i in range(1, len(dist)):
        metres = dist[i] - dist[i - 1]
        jumps.append(jumps[-1] + (metres > JUMP_M and metres > JUMP_MPS * (time_s[i] - time_s[i - 1])))
    efforts = []
    for target, impossible in BEST_EFFORTS.items():
        best, j = None, 0
        for i, d in enumerate(dist):
            end = d + target
            if end > dist[-1]:
                break
            while dist[j] < end:
                j += 1
            if jumps[j] > jumps[i]:
                continue
            d0, d1, t0, t1 = dist[j - 1], dist[j], time_s[j - 1], time_s[j]
            duration = t0 + (t1 - t0) * (end - d0) / (d1 - d0) - time_s[i]
            if duration >= impossible and (best is None or duration < best[0]):
                best = (duration, d - dist[0])
        if best:
            efforts.append({
                "distance_m": target,
                "duration_s": best[0],
                "pace_s_km": best[0] / target * 1000,
                "start_m": best[1],
            })
    return efforts


def best_half_hour(time_s, adjusted, hr) -> Optional[dict]:
    """I 30 minuti di fila più veloci (in piano equivalente), con il battito dei loro ultimi 20."""
    covered = [0.0]
    for i in range(1, len(time_s)):
        covered.append(covered[-1] + adjusted[i] * (time_s[i] - time_s[i - 1]))
    best, j = None, 0
    for i in range(len(time_s)):
        while j < len(time_s) and time_s[j] - time_s[i] < TEST_S:
            j += 1
        if j == len(time_s):
            break
        speed = (covered[j] - covered[i]) / (time_s[j] - time_s[i])
        if best is None or speed > best[0]:
            best = (speed, j)
    if best is None:
        return None
    speed, end = best
    start = bisect_right(time_s, time_s[end] - TEST_HR_S)
    return {"speed_mps": speed, "hr": time_weighted_mean(time_s, hr, start, end + 1) if hr else None}


def compute_metrics(data: dict, kind: str) -> dict:
    time_s, hr = data["time_s"], data.get("heart_rate")
    out = {"v": METRICS_VERSION, "norm_speed_mps": None, "best30": None, "hr_seconds": {}, "pace_seconds": {},
           "efforts": None}
    if kind in ("run", "trail"):
        speed = speeds(data)
        if data.get("altitude_m"):
            slope = grades(data["distance_m"], data["altitude_m"])
            speed = [v * running_cost(g) for v, g in zip(speed, slope)]
        speed = [min(v, MAX_SPEED) for v in fill(speed)]
        # Media su 30 secondi elevata alla quarta: i tratti forti pesano più di quelli lenti
        smooth = rolling_mean(time_s, speed, 15)
        mean4 = time_weighted_mean(time_s, [v ** 4 for v in smooth])
        out["norm_speed_mps"] = mean4 ** 0.25 if mean4 else None
        out["best30"] = best_half_hour(time_s, speed, hr)
        out["efforts"] = {str(e["distance_m"]): round(e["duration_s"], 1) for e in compute_best_efforts(data)}
        seconds = {}
        for i in range(1, len(time_s)):
            if smooth[i] * SLOWEST_PACE >= 1000:
                key = str(round(1000 / smooth[i]))
                seconds[key] = seconds.get(key, 0) + time_s[i] - time_s[i - 1]
        out["pace_seconds"] = seconds
    if hr:
        seconds = {}
        for i in range(1, len(time_s)):
            if hr[i]:
                key = str(round(hr[i]))  # nel JSON le chiavi sono testo
                seconds[key] = seconds.get(key, 0) + time_s[i] - time_s[i - 1]
        out["hr_seconds"] = seconds
    return out


def is_current(metrics: Optional[dict]) -> bool:
    return bool(metrics) and metrics.get("v") == METRICS_VERSION


def zone_limits(threshold: dict) -> dict:
    """Primo valore di ciascuna zona dalla 2 alla 5: battiti al minuto e secondi al km."""
    hr, pace = threshold.get("hr"), threshold.get("pace_s_km")
    return {
        "heart": [ceil(round(hr * share, 6)) for share in HR_ZONES] if hr else None,
        "pace": [round(pace * share) for share in PACE_ZONES] if pace else None,
    }


def zone_seconds(metrics: Optional[dict], threshold: dict) -> dict:
    """Secondi in ognuna delle 5 zone, None se mancano i dati o la soglia."""
    limits = zone_limits(threshold)
    out = {}
    for name, key, sign in (("heart", "hr_seconds", 1), ("pace", "pace_seconds", -1)):
        seconds = (metrics or {}).get(key)
        if not seconds or not limits[name]:
            out[name] = None
            continue
        zones = [0.0] * 5
        for value, s in seconds.items():
            zones[sum(int(value) * sign >= limit * sign for limit in limits[name])] += s
        out[name] = [round(s) for s in zones]
    return out


def hr_points(share: float) -> float:
    """Punti all'ora per una percentuale del battito di soglia."""
    if share <= HR_POINTS[0][0]:
        return 0.0
    for (x0, y0), (x1, y1) in zip(HR_POINTS, HR_POINTS[1:]):
        if share <= x1:
            return y0 + (y1 - y0) * (share - x0) / (x1 - x0)
    return float(HR_POINTS[-1][1])


def load_from_pace(duration_s, metrics, avg_speed, threshold) -> Optional[dict]:
    exact = (metrics or {}).get("norm_speed_mps")
    speed = exact or avg_speed
    if not speed or not threshold.get("pace_s_km"):
        return None
    intensity = speed * threshold["pace_s_km"] / 1000
    return {
        "score": duration_s / 3600 * intensity ** 2 * 100, "intensity": intensity, "method": "pace",
        "value": 1000 / speed, "threshold": threshold["pace_s_km"], "rough": not exact,
    }


def load_from_heart(duration_s, metrics, avg_hr, threshold) -> Optional[dict]:
    limit = threshold.get("hr")
    if not limit:
        return None
    seconds = (metrics or {}).get("hr_seconds") or {}
    covered = sum(seconds.values())
    exact = covered >= duration_s * MIN_HR_COVERAGE
    if exact:
        # Dove il sensore tace vale la media del resto
        per_hour = sum(hr_points(int(bpm) / limit) * s for bpm, s in seconds.items()) / covered
        avg_hr = sum(int(bpm) * s for bpm, s in seconds.items()) / covered
    elif avg_hr:
        per_hour = hr_points(avg_hr / limit)
    else:
        return None
    return {
        "score": duration_s / 3600 * per_hour, "intensity": (per_hour / 100) ** 0.5, "method": "heart",
        "value": avg_hr, "threshold": limit, "rough": not exact,
    }


def training_load(kind: str, duration_s, metrics, avg_speed, avg_hr, threshold: dict) -> Optional[dict]:
    """Su strada conta il passo. Sui sentieri il fondo rallenta senza che la pendenza lo mostri,
    quindi lì e nelle altre attività si parte dal battito."""
    if not duration_s:
        return None
    pace = load_from_pace(duration_s, metrics, avg_speed, threshold) if kind in ("run", "trail") else None
    if kind == "run" and pace:
        return pace
    return load_from_heart(duration_s, metrics, avg_hr, threshold) or pace


def propose_threshold(user_id: int, db: Session, now: Optional[datetime] = None) -> Optional[dict]:
    """Soglia letta dai 30 minuti più forti degli ultimi 90 giorni. Se non si è mai spinto è prudente."""
    since = (now or datetime.now()) - timedelta(days=ESTIMATE_DAYS)
    rows = db.exec(
        select(Activity.id, Activity.name, Activity.date, ActivityStream.metrics)
        .join(ActivityStream, ActivityStream.activity_id == Activity.id)
        .where(Activity.user_id == user_id, Activity.date >= since)
    ).all()
    tests = [(m["best30"], i, name, day) for i, name, day, m in rows if is_current(m) and m.get("best30")]
    tests = [t for t in tests if t[0]["speed_mps"] > 0]
    if not tests:
        return None
    best, activity_id, name, day = max(tests, key=lambda t: t[0]["speed_mps"])
    return {
        "pace_s_km": round(1000 / best["speed_mps"]), "hr": round(best["hr"]) if best["hr"] else None,
        "activity_id": activity_id, "name": name, "date": day.isoformat(),
    }


def get_threshold(user_id: int, db: Session) -> dict:
    """Valori scelti dall'utente; dove mancano, quelli stimati."""
    saved = db.get(TrainingThreshold, user_id)
    proposal = propose_threshold(user_id, db)
    out = {"proposal": proposal}
    for key in ("pace_s_km", "hr"):
        chosen = getattr(saved, key) if saved else None
        out[key] = chosen or (proposal or {}).get(key)
        out[f"{key}_estimated"] = not chosen and out[key] is not None
    out["zones"] = zone_limits(out)
    return out


def fill_metrics(rows: List[ActivityStream], kinds: dict, db: Session):
    """Calcola le misure mancanti delle serie salvate prima che esistessero."""
    for row in rows:
        row.metrics = compute_metrics(row.data, kinds[row.activity_id])
        db.add(row)
    if rows:
        db.commit()
