"""Lettura di una corsa: cosa è successo e cosa si può migliorare.

Regola: ogni frase nasce da un confronto fatto sui dati di quella corsa e ne riporta i numeri.
Se i dati non bastano (corsa breve, ritmo variabile, sensore assente) la frase non compare.

Fonti dei criteri:
- costo energetico in salita: Minetti et al., J Appl Physiol 2002 (pendenze da -45% a +45%);
- deriva cardiaca, soglie 5% e 10%: TrainingPeaks, "Aerobic endurance and decoupling".
"""
from statistics import mean, pstdev
from typing import List, Optional

from app.activity_streams import time_weighted_mean

WARMUP_S = 600          # esclusi dal confronto cuore/passo: il battito sta ancora salendo
MIN_DRIFT_S = 45 * 60   # sotto questa durata la deriva cardiaca dice poco
STEADY_CV = 0.12        # oltre, è un lavoro a ritmo variabile: metà e metà non si confrontano
CLIMB = 0.02
MIN_TERRAIN_M = 500


def running_cost(grade: float) -> float:
    """Energia per metro rispetto al piano (1 = piano)."""
    i = max(-0.3, min(0.3, grade))
    return (155.4 * i**5 - 30.4 * i**4 - 43.3 * i**3 + 46.3 * i**2 + 19.5 * i + 3.6) / 3.6


def fill(values):
    """Riempie i buchi con l'ultimo valore noto."""
    last = next((v for v in values if v is not None), 0)
    out = []
    for v in values:
        last = v if v is not None else last
        out.append(last)
    return out


def rolling_mean(xs, values, half_width):
    """Media dei valori entro ±half_width lungo xs (metri o secondi)."""
    out, lo, hi, total = [], 0, 0, 0.0
    for x in xs:
        while hi < len(xs) and xs[hi] <= x + half_width:
            total += values[hi]
            hi += 1
        while xs[lo] < x - half_width:
            total -= values[lo]
            lo += 1
        out.append(total / (hi - lo))
    return out


def grades(dist, altitude) -> List[float]:
    """Pendenza su circa 100 m: su tratti più corti prevale il rumore dell'altimetro."""
    alt = rolling_mean(dist, fill(altitude), 25)
    out, lo, hi = [], 0, 0
    for d in dist:
        while dist[lo] < d - 50:
            lo += 1
        while hi < len(dist) - 1 and dist[hi] < d + 50:
            hi += 1
        run = dist[hi] - dist[lo]
        out.append((alt[hi] - alt[lo]) / run if run > 20 else 0.0)
    return out


def speeds(data) -> List[float]:
    if data.get("speed_mps"):
        return fill(data["speed_mps"])
    t, d = data["time_s"], data["distance_m"]
    raw = [0.0] + [(d[i] - d[i - 1]) / (t[i] - t[i - 1]) for i in range(1, len(t))]
    raw[0] = raw[1]
    return rolling_mean(t, raw, 10)


def pct(new, old) -> float:
    return (new / old - 1) * 100


def pace(mps: float) -> str:
    s = round(1000 / mps)
    return f"{s // 60}:{s % 60:02d}"


def sec_per_km(a: float, b: float) -> int:
    return round(abs(1000 / a - 1000 / b))


def index_at(xs, x) -> int:
    return next((i for i, v in enumerate(xs) if v >= x), len(xs) - 1)


def window_mean(time_s, values, start, end) -> Optional[float]:
    return time_weighted_mean(time_s, values, start, end)


def best_power(time_s, power, start_d) -> List[dict]:
    """Potenza media più alta tenuta per 1, 5 e 20 minuti di fila."""
    watts = fill(power)
    energy = [0.0]
    for i in range(1, len(time_s)):
        energy.append(energy[-1] + watts[i] * (time_s[i] - time_s[i - 1]))
    out = []
    for seconds in (60, 300, 1200):
        best, j = None, 0
        for i in range(len(time_s)):
            while j < len(time_s) and time_s[j] - time_s[i] < seconds:
                j += 1
            if j == len(time_s):
                break
            value = (energy[j] - energy[i]) / (time_s[j] - time_s[i])
            if best is None or value > best[0]:
                best = (value, i, j)
        if best:
            out.append({"seconds": seconds, "watts": best[0], "start_m": start_d[best[1]], "end_m": start_d[best[2]]})
    return out


def terrain(time_s, dist, speed, adjusted, grade, hr, power) -> List[dict]:
    groups = {"salita": [], "piano": [], "discesa": []}
    for i in range(1, len(time_s)):
        g = grade[i]
        name = "salita" if g >= CLIMB else "discesa" if g <= -CLIMB else "piano"
        if speed[i] > 0.5:
            groups[name].append(i)
    out = []
    for name, rows in groups.items():
        metres = sum(dist[i] - dist[i - 1] for i in rows)
        if metres < MIN_TERRAIN_M:
            continue
        seconds = sum(time_s[i] - time_s[i - 1] for i in rows)

        def avg(values):
            pairs = [(values[i], time_s[i] - time_s[i - 1]) for i in rows if values[i] is not None]
            weight = sum(w for _, w in pairs)
            return sum(v * w for v, w in pairs) / weight if weight else None

        out.append({
            "name": name, "distance_m": metres, "speed_mps": metres / seconds, "adjusted_mps": avg(adjusted),
            "avg_hr": avg(hr) if hr else None, "avg_power": avg(power) if power else None,
        })
    return out


def analyze(data: dict, on_foot: bool = True, similar: Optional[List[dict]] = None, this: Optional[dict] = None) -> dict:
    """similar: uscite precedenti paragonabili, this: questa uscita (speed_mps, avg_hr)."""
    time_s = data["time_s"]
    dist = [d - data["distance_m"][0] for d in data["distance_m"]]
    hr, power, cadence = data.get("heart_rate"), data.get("power_w"), data.get("cadence_spm")
    speed = speeds(data)
    # Il modello del costo in salita vale per chi corre, non per la bici
    sloped = on_foot and bool(data.get("altitude_m"))
    grade = grades(dist, data["altitude_m"]) if sloped else [0.0] * len(dist)
    adjusted = [v * running_cost(g) for v, g in zip(speed, grade)]

    total_s = time_s[-1] - time_s[0]

    def variation(values):
        moving = [v for v in rolling_mean(time_s, values, 30) if v > 0.5]
        return pstdev(moving) / mean(moving) if moving else 1.0

    # Regolare se è costante il passo oppure lo sforzo: su un percorso mosso ne basta uno
    steady = min(variation(speed), variation(adjusted)) < STEADY_CV
    half = index_at(dist, dist[-1] / 2)
    end = len(dist)
    first, second = window_mean(time_s, adjusted, 0, half), window_mean(time_s, adjusted, half, end)

    notes: List[dict] = []
    nexts: List[dict] = []

    def note(kind, tone, title, text, value, span=None):
        notes.append({"kind": kind, "tone": tone, "title": title, "text": text, "value": value, "span": span})

    def improve(title, text):
        nexts.append({"title": title, "text": text})

    same = " a parità di pendenza" if sloped else ""
    halves = None
    if on_foot and dist[-1] >= 3000 and first and second:
        change = pct(second, first)
        halves = {"first_mps": first, "second_mps": second, "change_pct": change}
        gap = sec_per_km(first, second)
        if not steady:
            note("passo", "info", "Ritmo variabile",
                 "Il passo è cambiato spesso, come in un lavoro a ripetute. Per questo non confronto prima e seconda metà.", None)
        elif change <= -3:
            note("passo", "watch", "Hai rallentato nella seconda metà",
                 f"Da {pace(first)} a {pace(second)} al km{same}.", f"{gap} s/km", [dist[half], dist[-1]])
            improve("Parti più piano",
                    f"La prima metà è andata a {pace(first)}. Parti intorno a {pace((first + second) / 2)}, "
                    f"che è la tua media di oggi{same}, e prova a tenere il passo fino in fondo.")
        elif change >= 2:
            note("passo", "good", "Hai chiuso in crescendo",
                 f"Da {pace(first)} a {pace(second)} al km{same}: avevi ancora energie.", f"{gap} s/km", [dist[half], dist[-1]])
        else:
            note("passo", "good", "Passo regolare",
                 f"Tra prima e seconda metà cambiano solo {gap} secondi al km{same}.", f"{gap} s/km")

    heart = None
    if hr:
        start = index_at(time_s, time_s[0] + WARMUP_S)
        mid = index_at(time_s, (time_s[start] + time_s[-1]) / 2)
        hr1, hr2 = window_mean(time_s, hr, start, mid), window_mean(time_s, hr, mid, end)
        v1, v2 = window_mean(time_s, adjusted, start, mid), window_mean(time_s, adjusted, mid, end)
        heart = {"drift_pct": None, "first_hr": hr1, "second_hr": hr2}
        if on_foot and steady and total_s >= MIN_DRIFT_S and hr1 and hr2 and v1 and v2:
            drift = (1 - (v2 / hr2) / (v1 / hr1)) * 100
            heart["drift_pct"] = drift
            value = f"{max(drift, 0):.0f}%"
            rhythm = f"con il passo fermo a {pace(v1)}" if pace(v1) == pace(v2) else f"con il passo da {pace(v1)} a {pace(v2)}"
            numbers = f"Tolti i primi {WARMUP_S // 60} minuti: da {hr1:.0f} a {hr2:.0f} bpm, {rhythm}{same}."
            if drift < 5:
                note("cuore", "good", "Cuore stabile", f"{numbers} A questo ritmo la tua resistenza regge bene.", value)
            else:
                strong = drift > 10
                note("cuore", "watch", "Il cuore ha lavorato sempre di più",
                     f"{numbers} Possono contare anche caldo e poca acqua.", value, [dist[mid], dist[-1]])
                improve("Allena la resistenza",
                        f"Per ogni battito, nella seconda parte hai reso il {drift:.0f}% in meno"
                        + (": per questa durata il ritmo era troppo alto. " if strong else ". ")
                        + "Fai le uscite lunghe più piano e controlla se questo valore scende sotto il 5%.")

    ground = terrain(time_s, dist, speed, adjusted, grade, hr, power) if sloped else []
    by_name = {g["name"]: g for g in ground}
    if "salita" in by_name and "piano" in by_name and steady:
        up, flat = by_name["salita"], by_name["piano"]
        diff = pct(up["adjusted_mps"], flat["adjusted_mps"])
        if diff >= 6:
            note("salita", "watch", "In salita spingi di più",
                 f"Lo sforzo in salita vale {pace(up['adjusted_mps'])} al km in piano, ma in piano vai a {pace(flat['speed_mps'])}.",
                 f"+{diff:.0f}%")
            improve("Accorcia e rallenta in salita",
                    f"Per tenere lo stesso sforzo, in salita vai a circa "
                    f"{pace(up['speed_mps'] * flat['adjusted_mps'] / up['adjusted_mps'])} invece di {pace(up['speed_mps'])}.")
        elif diff <= -6:
            note("salita", "info", "In salita ti risparmi",
                 f"Lo sforzo in salita vale {pace(up['adjusted_mps'])} al km in piano, più lento dei tuoi {pace(flat['speed_mps'])}.",
                 f"{diff:.0f}%".replace("-", "−"))
        else:
            note("salita", "good", "Salite ben gestite", f"In salita hai tenuto quasi lo stesso sforzo del piano: {abs(diff):.0f}% di differenza.", None)

    if on_foot and cadence and steady and dist[-1] >= 5000:
        third = dist[-1] / 3
        a, b = index_at(dist, third), index_at(dist, 2 * third)
        running = [v if v and v > 120 else None for v in cadence]  # sotto i 120 passi si cammina
        c1, c3 = window_mean(time_s, running, 0, a), window_mean(time_s, running, b, end)
        if c1 and c3 and pct(c3, c1) <= -3:
            note("cadenza", "watch", "Passi più lenti nel finale",
                 f"Da {c1:.0f} a {c3:.0f} passi al minuto tra il primo e l'ultimo terzo.", f"{c1 - c3:.0f}", [dist[b], dist[-1]])
            improve("Cura i passi nel finale",
                    f"Nell'ultimo terzo prova a restare vicino ai {c1:.0f} passi al minuto con cui sei partito.")

    watts = None
    if power and any(power):
        p1, p2 = window_mean(time_s, power, 0, half), window_mean(time_s, power, half, end)
        watts = {
            "avg": window_mean(time_s, power, 0, end), "max": max(v for v in power if v is not None),
            "first": p1, "second": p2, "best": best_power(time_s, power, dist),
        }
        if steady and p1 and p2 and abs(pct(p2, p1)) >= 4:
            drop = p2 < p1
            note("potenza", "watch" if drop else "good", "Potenza in calo" if drop else "Potenza in crescita",
                 f"Da {p1:.0f} a {p2:.0f} watt tra prima e seconda metà.", f"{abs(pct(p2, p1)):.0f}%", [dist[half], dist[-1]])

    if this and similar and len(similar) >= 3:
        slower = sum(1 for s in similar if s["speed_mps"] < this["speed_mps"])
        rank, count = len(similar) - slower + 1, len(similar) + 1
        usual = mean(s["speed_mps"] for s in similar)
        text = f"Passo di {pace(this['speed_mps'])} contro i {pace(usual)} abituali su distanza e dislivello simili, negli ultimi 90 giorni."
        faster = this["speed_mps"] >= usual
        note("confronto", "good" if faster else "info",
             "La più veloce tra le simili" if rank == 1 else "Più veloce del solito" if faster else "Più lenta del solito",
             text, f"{rank}ª su {count}")
        with_hr = [s for s in similar if s.get("avg_hr")]
        if this.get("avg_hr") and len(with_hr) >= 3:
            usual_eff = mean(s["speed_mps"] / s["avg_hr"] for s in with_hr)
            gain = pct(this["speed_mps"] / this["avg_hr"], usual_eff)
            if abs(gain) >= 3:
                note("efficienza", "good" if gain > 0 else "info",
                     "Più strada per ogni battito" if gain > 0 else "Meno strada per ogni battito",
                     f"Rispetto a {len(with_hr)} uscite simili, a parità di battiti vai il {abs(gain):.0f}% più {'forte' if gain > 0 else 'piano'}.",
                     f"{abs(gain):.0f}%")

    return {
        "steady": steady,
        "notes": notes,
        "improve": nexts[:3],
        "halves": halves,
        "heart": heart,
        "power": watts,
        "terrain": ground,
        "adjusted_mps": adjusted if sloped else None,
        "adjusted_avg_mps": window_mean(time_s, adjusted, 0, end) if sloped else None,
    }
