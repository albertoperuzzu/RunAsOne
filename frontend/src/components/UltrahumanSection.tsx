import { useCallback, useEffect, useState } from "react";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

type Daily = {
  sleep_seconds: number | null;
  sleep_efficiency: number | null;
  hrv: number | null;
  resting_hr: number | null;
  recovery: number | null;
  movement: number | null;
  steps: number | null;
  vo2_max: number | null;
};

function isoDay(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function rows(d: Daily) {
  const sleep = d.sleep_seconds
    ? `${Math.floor(d.sleep_seconds / 3600)}h ${Math.round((d.sleep_seconds % 3600) / 60)}m`
    : null;
  const unit = (v: number | null, u: string) => (v == null ? null : `${Math.round(v)}${u}`);
  return [
    ["Recupero", unit(d.recovery, "/100")],
    ["Sonno", sleep],
    ["Efficienza sonno", unit(d.sleep_efficiency, "%")],
    ["HRV notturna", unit(d.hrv, " ms")],
    ["Battito a riposo", unit(d.resting_hr, " bpm")],
    ["Movimento", unit(d.movement, "/100")],
    ["Passi", d.steps == null ? null : Math.round(d.steps).toLocaleString("it-IT")],
    ["VO2 max", unit(d.vo2_max, "")],
  ].filter((r): r is [string, string] => r[1] != null);
}

// Dati di salute: letti in diretta, visibili solo al proprietario, mai salvati.
export default function UltrahumanSection() {
  const { token } = useAuth();
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [offset, setOffset] = useState(0);
  const [daily, setDaily] = useState<Daily | null>(null);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(
    async (path: string, method = "GET") => {
      const res = await fetch(`${API_BASE_URL}/ultrahuman${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) setStatus({ configured: true, connected: false });
      if (!res.ok) throw new Error(data.detail || "Errore nella comunicazione con Ultrahuman.");
      return data;
    },
    [token]
  );
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Errore di rete o del server.");

  useEffect(() => {
    if (!token) return;
    request("/status").then(setStatus).catch(() => setStatus(null));
  }, [token, request]);

  const connected = status?.connected ?? false;
  useEffect(() => {
    if (!connected) return;
    let current = true; // ignora le risposte di un giorno già cambiato
    setDaily(null);
    setError(null);
    request(`/daily?day=${isoDay(offset)}`)
      .then((d) => { if (current) setDaily(d); })
      .catch((e) => { if (current) fail(e); });
    return () => { current = false; };
  }, [connected, offset, request]);

  const connect = async () => {
    setError(null);
    try {
      window.location.href = (await request("/authorize_url")).url;
    } catch (e) {
      fail(e);
    }
  };

  const disconnect = async () => {
    setError(null);
    try {
      await request("/disconnect", "DELETE");
      setStatus({ configured: true, connected: false });
      setDaily(null);
    } catch (e) {
      fail(e);
    }
  };

  if (!status?.configured) return null;
  const data = daily ? rows(daily) : [];

  return (
    <section className="mb-6">
      {!connected ? (
        <button onClick={connect} className="btn-gradient text-sm px-4 h-12">
          Collega Ultrahuman
        </button>
      ) : (
        <div className="glass rounded-xl p-5">
          <div className="flex items-center justify-between mb-3 text-white">
            <button onClick={() => setOffset(offset - 1)} aria-label="Giorno precedente" className="px-2">‹</button>
            <span className="font-semibold">
              {offset === 0 ? "Oggi" : new Date(`${isoDay(offset)}T12:00`).toLocaleDateString("it-IT")}
            </span>
            <button
              onClick={() => setOffset(offset + 1)}
              disabled={offset === 0}
              aria-label="Giorno successivo"
              className="px-2 disabled:opacity-30"
            >
              ›
            </button>
          </div>
          {data.length > 0 ? (
            <dl className="grid grid-cols-2 gap-3">
              {data.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-white/60 text-xs">{label}</dt>
                  <dd className="text-white font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            !error && (
              <p className="text-white/70 text-sm">{daily ? "Nessun dato per questo giorno." : "Caricamento..."}</p>
            )
          )}
          <div className="flex justify-between mt-4 text-xs text-white/60">
            <span>Dati da Ultrahuman, visibili solo a te</span>
            <button onClick={disconnect} className="underline hover:text-white">Scollega</button>
          </div>
        </div>
      )}
      {error && <p className="text-accent text-sm mt-2">{error}</p>}
    </section>
  );
}
