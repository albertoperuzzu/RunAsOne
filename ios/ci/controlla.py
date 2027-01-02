"""Dopo la prova sul simulatore: ciò che si è fatto nell'app sta sul server, quindi anche sul sito?"""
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
assert len(runs) == 13, len(runs)
runs.sort(key=lambda r: r["date"], reverse=True)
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

# Fatto a mano nell'app
team = call("/db/getTeams", token=token)[0]
assert len(team["members"]) == 2, "l'invito va accettato"
event = next(e for e in call(f"/db/teams/{team['id']}/events", token=token) if e["name"].startswith("Giro"))
assert event["start_place"] == "Parco Sempione" and event["name"] == "Giro lungo", event
assert any(p["title"] == "Ci vediamo" for p in call(f"/db/teams/{team['id']}/posts", token=token))
assert [i["title"] for i in call("/calendar_items", token=token)] == ["Maratona"]
paths = call("/paths/", token=token)
assert len(paths) == 1 and paths[0]["summary_polyline"], paths
assert call("/db/getUserInfo", token=token)["name"] == "Prova Due"
new = call("/login", b"username=nuova%40example.com&password=nuova-1234")
assert new["nickname"] == "Nuova"
assert [(t["name"], t["is_admin"]) for t in call("/db/getTeams", token=new["access_token"])] == [("Quelli del parco", True)]
print("OK")
