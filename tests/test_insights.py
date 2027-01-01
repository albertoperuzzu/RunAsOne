import pytest

from app.insights import analyze, grades, running_cost


def run(minutes=60, speed=lambda u: 3.0, hr=None, alt=None, power=None, cadence=None):
    """Corsa campionata ogni 5 s; le funzioni ricevono la frazione di tempo trascorsa (alt: i metri)."""
    n = minutes * 12
    t, d = [0.0], [0.0]
    for i in range(1, n + 1):
        t.append(i * 5.0)
        d.append(d[-1] + speed(i / n) * 5)
    data = {"time_s": t, "distance_m": d, "speed_mps": [speed(i / n) for i in range(n + 1)]}
    for key, f in (("heart_rate", hr), ("power_w", power), ("cadence_spm", cadence)):
        if f:
            data[key] = [f(i / n) for i in range(n + 1)]
    if alt:
        data["altitude_m"] = [alt(x) for x in d]
    return data


def kinds(result):
    return {n["kind"]: n for n in result["notes"]}


def test_cost_is_one_on_flat_and_higher_uphill():
    assert running_cost(0) == 1
    assert running_cost(0.1) == pytest.approx(1.66, abs=0.02)
    assert running_cost(-0.1) < 1


def test_grade_of_constant_slope():
    d = [i * 10.0 for i in range(200)]
    assert grades(d, [x * 0.05 for x in d])[100] == pytest.approx(0.05, abs=0.001)


def test_even_run_gives_no_advice():
    r = analyze(run(hr=lambda u: 150))
    assert kinds(r)["passo"]["title"] == "Passo regolare"
    assert kinds(r)["cuore"]["tone"] == "good"
    assert r["improve"] == []


def test_slowdown_and_drift_are_reported_with_advice():
    r = analyze(run(speed=lambda u: 3.1 if u < 0.5 else 2.9, hr=lambda u: 150 if u < 0.55 else 160))
    k = kinds(r)
    assert k["passo"]["tone"] == "watch" and k["cuore"]["tone"] == "watch"
    assert r["heart"]["drift_pct"] > 10
    assert len(r["improve"]) == 2


def test_hill_in_second_half_is_not_a_slowdown():
    """Stesso sforzo, ma la seconda metà è in salita: il passo cala e non va segnalato."""
    slope = 0.05
    half = 3.0 * 1800
    r = analyze(run(speed=lambda u: 3.0 if u < 0.5 else 3.0 / running_cost(slope),
                    alt=lambda x: max(0, x - half) * slope))
    assert kinds(r)["passo"]["tone"] == "good"


def test_intervals_are_not_judged():
    r = analyze(run(speed=lambda u: 4.5 if int(u * 20) % 2 else 2.5, hr=lambda u: 150 + 20 * u))
    k = kinds(r)
    assert k["passo"]["title"] == "Ritmo variabile" and "cuore" not in k
    assert r["improve"] == []


def test_short_run_has_no_drift():
    assert analyze(run(minutes=30, hr=lambda u: 140 + 30 * u))["heart"]["drift_pct"] is None


def test_pushing_uphill_is_detected():
    import math
    alt = lambda x: 20 * math.sin(x / 400)  # noqa: E731, pendenze fino al 5%
    r = analyze(run(speed=lambda u: 3.0, alt=alt))
    assert kinds(r)["salita"]["tone"] == "watch"


def test_power_absent_or_present():
    assert analyze(run())["power"] is None
    p = analyze(run(power=lambda u: 300 if 0.4 < u < 0.6 else 220))["power"]
    assert {b["seconds"]: round(b["watts"]) for b in p["best"]}[300] == 300


def test_ride_gets_no_running_judgement():
    r = analyze(run(speed=lambda u: 8 if u < 0.5 else 7, hr=lambda u: 140, alt=lambda x: x * 0.03), on_foot=False)
    assert r["notes"] == [] and r["adjusted_mps"] is None


def test_comparison_needs_three_similar_runs():
    this = {"speed_mps": 3.0, "avg_hr": 150}
    other = [{"speed_mps": 2.8, "avg_hr": 155}] * 3
    assert "confronto" not in kinds(analyze(run(), similar=other[:2], this=this))
    k = kinds(analyze(run(), similar=other, this=this))
    assert k["confronto"]["value"] == "1ª su 4" and k["efficienza"]["tone"] == "good"
