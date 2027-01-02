"""Dopo la prova sul simulatore: la corsa finta è arrivata intera al server?"""
import json
import urllib.request

BASE = "http://localhost:8000"


def call(path, data=None, token=None):
    request = urllib.request.Request(BASE + path, data=data)
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    return json.load(urllib.request.urlopen(request))


token = call("/login", b"username=prova%40example.com&password=prova-1234")["access_token"]
runs = call("/analysis/activities", token=token)
assert len(runs) == 1, runs
detail = call(f"/analysis/activities/{runs[0]['id']}", token=token)
run, s = detail["activity"], detail["streams"]
print(json.dumps(run, indent=1))
print({k: (len(v), v[len(v) // 2], v[-1]) for k, v in s.items()})
assert run["source"] == "apple_health" and detail["polyline"]
assert abs(s["time_s"][-1] - 900) < 3, "la pausa di 5 minuti va tolta"
assert abs(s["distance_m"][-1] - 2700) < 5
half = len(s["time_s"]) // 2
for key, value in {"heart_rate": 150, "power_w": 240, "speed_mps": 3, "cadence_spm": 168}.items():
    assert s[key][half] == value, (key, s[key][half])
assert s["lat"][half] and s["altitude_m"][half]
print("OK")
