import { useCallback, useEffect, useRef, useState } from "react";
import MapPreview from "./MapPreview";
import connectButton from "../assets/strava_connect.svg";
import poweredBy from "../assets/strava_powered_by.svg";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

type StravaActivity = {
  id: number;
  name: string;
  date: string | null;
  distance: number;
  elevation: number | null;
  duration: number | null;
  avg_hr: number | null;
  summary_polyline: string | null;
  device_name: string | null;
  url: string;
};

const PREVIEW = 3;

function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const mmss = `${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
  return h ? `${h}:${mmss}` : mmss;
}

// Le attività Strava si vedono solo qui, dal proprietario: la policy di Strava
// non permette di mostrarle ad altri utenti né di salvarle.
export default function StravaSection() {
  const { token } = useAuth();
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const loaded = useRef(false);
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [nextPage, setNextPage] = useState<number | null>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(
    async (path: string, method = "GET") => {
      const res = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      // 409: collegamento assente o revocato da Strava
      if (res.status === 409) setStatus({ configured: true, connected: false });
      if (!res.ok) throw new Error(data.detail || "Errore nella comunicazione con Strava.");
      return data;
    },
    [token]
  );

  useEffect(() => {
    if (!token) return;
    request("/strava/status").then(setStatus).catch(() => setStatus(null));
  }, [token, request]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore di rete o del server.");
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      const { url } = await request("/strava/authorize_url");
      window.location.href = url;
    });

  const loadPage = (page: number) =>
    run(async () => {
      const data = await request(`/strava_api/activities?page=${page}`);
      setActivities((prev) => (page === 1 ? data.activities : [...prev, ...data.activities]));
      setNextPage(data.has_more ? page + 1 : null);
    });

  const disconnect = () =>
    run(async () => {
      await request("/strava/disconnect", "DELETE");
      setStatus({ configured: true, connected: false });
      setActivities([]);
      setNextPage(1);
      setExpanded(false);
      loaded.current = false;
    });

  // Collegato: le attività arrivano da sole all'apertura della pagina
  useEffect(() => {
    if (!status?.connected || loaded.current) return;
    loaded.current = true;
    loadPage(1);
  });

  if (!status?.configured) return null;
  const visible = expanded ? activities : activities.slice(0, PREVIEW);

  return (
    <section className="mb-6">
      {!status.connected ? (
        <button
          onClick={connect}
          disabled={busy}
          className="disabled:opacity-50"
        >
          <img src={connectButton} alt="Connect with Strava" className="h-12" />
        </button>
      ) : (
        <>
          <span className="text-indaco text-sm font-semibold">Strava</span>
          <span className="text-indaco/40 text-sm mx-2">·</span>
          <button
            onClick={disconnect}
            disabled={busy}
            className="text-indaco/80 hover:text-indaco text-sm underline disabled:opacity-50"
          >
            Scollega Strava
          </button>
        </>
      )}
      <p className="text-indaco/70 text-xs mt-1">
        Le attività Strava le vedi solo tu e non contano per team e classifiche.
      </p>
      {error && <p className="text-accent text-sm mt-2">{error}</p>}

      {status.connected && (
        <div className="mt-4 space-y-4">
          {visible.map((a) => (
            <div key={a.id} className="glass rounded-xl p-5">
              <p className="text-white font-semibold text-lg">{a.name}</p>
              <p className="text-white/70 text-sm mb-3">
                {[
                  a.date && new Date(a.date.replace("Z", "")).toLocaleDateString("it-IT"),
                  `${(a.distance / 1000).toFixed(2)} km`,
                  a.duration && formatDuration(a.duration),
                  a.elevation != null && `${Math.round(a.elevation)} m D+`,
                  a.avg_hr && `${Math.round(a.avg_hr)} bpm`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {a.summary_polyline && (
                <div className="rounded-lg overflow-hidden mb-3">
                  <MapPreview encodedPolyline={a.summary_polyline} />
                </div>
              )}
              {a.device_name && <p className="text-white/50 text-xs mb-1">{a.device_name}</p>}
              <a
                href={a.url}
                target="_blank"
                rel="noreferrer"
                className="text-white text-sm font-semibold underline"
              >
                View on Strava
              </a>
            </div>
          ))}
          {busy && <p className="text-indaco/70 text-sm">Caricamento...</p>}
          {!busy && !error && activities.length === 0 && nextPage === null && (
            <p className="text-indaco/70 text-sm">Nessuna corsa, escursione o uscita in MTB su Strava.</p>
          )}
          {!expanded && activities.length > PREVIEW && (
            <button onClick={() => setExpanded(true)} className="text-indaco text-sm underline">
              Mostra tutte
            </button>
          )}
          {!busy && nextPage !== null && (expanded || activities.length <= PREVIEW) && (
            <button onClick={() => loadPage(nextPage)} className="text-indaco text-sm underline">
              Carica altre
            </button>
          )}
          <img src={poweredBy} alt="Powered by Strava" className="h-5" />
        </div>
      )}
    </section>
  );
}
