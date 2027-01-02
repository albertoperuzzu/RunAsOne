"""Prima della prova: una seconda persona con una squadra viva, che invita l'utente di prova."""
import math
import struct
import zlib
from datetime import date, datetime, timedelta, timezone

import requests

BASE = "http://localhost:8000"


def png(r, g, b, size=400):
    rows = b"".join(b"\0" + b"".join(bytes((r, g, min(255, b + x // 4))) for x in range(size)) for _ in range(size))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def gpx():
    points = "".join(
        f'<trkpt lat="{45.45 + math.sin(a / 40) * 0.012:.6f}" lon="{9.17 + math.cos(a / 40) * 0.02 + math.sin(a / 9) * 0.002:.6f}"><ele>{120 + 30 * math.sin(a / 25):.1f}</ele></trkpt>'
        for a in range(252))
    return f'<?xml version="1.0"?><gpx version="1.1" creator="prova" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Navigli</name><trkseg>{points}</trkseg></trk></gpx>'.encode()


def enter(email, name, password):
    requests.post(f"{BASE}/register", json={"email": email, "name": name, "password": password}).raise_for_status()
    token = requests.post(f"{BASE}/login", data={"username": email, "password": password}).json()["access_token"]

    def call(method, path, **kwargs):
        reply = requests.request(method, f"{BASE}/{path}", headers={"Authorization": f"Bearer {token}"}, **kwargs)
        assert reply.ok, (path, reply.status_code, reply.text)
        return reply.json() if reply.content else None
    return call


def old_run(i, days, km):
    """Corsa di qualche giorno fa, con curve, salite e battito che cambia."""
    start = datetime.now(timezone.utc).replace(hour=6 + i % 12, minute=10, second=0, microsecond=0) - timedelta(days=days)
    seconds = int(km * (300 + 12 * (i % 5)))
    t = list(range(0, seconds + 1, 5))
    speed = [km * 1000 / seconds * (1 + 0.12 * math.sin(x / 190 + i) + 0.05 * math.sin(x / 31)) for x in t]
    turn = [x / seconds * 2 * math.pi for x in t]
    size = km / 800
    return {
        "uuid": f"vecchia-{i}", "type": "running", "origin": "com.apple.health", "start": start.isoformat(),
        "end": (start + timedelta(seconds=seconds)).isoformat(), "duration": seconds, "distance": km * 1000, "elevation": 20 + 9 * i,
        "avg_hr": 148 + i % 6, "max_hr": 176,
        "meters": {"start": t[:-1], "end": t[1:], "v": [v * 5 for v in speed[:-1]]},
        "steps": {"start": t[:-1], "end": t[1:], "v": [14] * (len(t) - 1)},
        "heart_rate": {"t": t, "v": [125 + 32 * min(1, x / 500) + 8 * math.sin(x / 170 + i) for x in t]},
        "power": {"t": t, "v": [235 + 30 * math.sin(x / 150) for x in t]},
        "route": {"t": t, "lat": [45.46 + size * math.sin(a) * (1 + 0.25 * math.sin(3 * a + i)) for a in turn],
                  "lng": [9.18 + size * 1.6 * math.cos(a) * (1 + 0.2 * math.cos(2 * a + i)) for a in turn],
                  "alt": [130 + (12 + 4 * i) * math.sin(2 * a + i) for a in turn]},
    }


OLD_RUNS = [(2, 8.2), (4, 12.4), (6, 5.1), (9, 10.3), (11, 7.7), (16, 15.2), (20, 6.4), (27, 21.3), (33, 9.0), (41, 11.1), (55, 7.2), (68, 13.6)]

if __name__ == "__main__":
    prova = enter("prova@example.com", "Prova", "prova-1234")
    for i, (days, km) in enumerate(OLD_RUNS):
        prova("POST", "apple_health/workouts", json=old_run(i, days, km))
    giulia = enter("giulia@example.com", "Giulia", "giulia-1234")
    team = giulia("POST", "db/create_team", data={"name": "Navigli Runners"}, files={"image": ("s.png", png(40, 120, 150))})["team_id"]
    path = giulia("POST", "paths/upload", data={"name": "Anello dei Navigli"}, files={"gpx_file": ("a.gpx", gpx())})
    for days, name, hour in ((1, "Lungo all'alba", "07:30"), (3, "Ripetute al tramonto", "17:00")):
        giulia("POST", f"db/teams/{team}/create_event", files={"image": ("e.png", png(200, 120, 90))}, data={
            "name": name, "date": str(date.today() + timedelta(days=days)), "hour": hour, "start_place": "Darsena, Milano",
            "description": "Ritmo tranquillo, si chiacchiera.", "path_id": path["id"], "distance_km": 12.5})
    giulia("POST", f"db/teams/{team}/posts", data={"title": "Che mattinata", "description": "Grazie a tutti, la prossima volta si va più lunghi."})
    giulia("POST", f"handle_invites/teams/{team}/invite", data={"email": "prova@example.com"})
