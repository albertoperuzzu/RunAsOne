import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ActivityCard from "../components/ActivityCard";
import Navbar from "../components/Navbar";
import Button from "../components/Button";
import StravaSection from "../components/StravaSection";
import UltrahumanSection from "../components/UltrahumanSection";
import { RefreshCcw } from "lucide-react";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

type Activity = {
  id: number;
  name: string;
  distance: number;
};

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const { token } = useAuth();

  const fetchActivities = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/db/getDBActivities`, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error();
      setActivities(await res.json());
    } catch {
      setError("Errore nel caricamento delle attività.");
    } finally {
      setLoading(false);
    }
  };

  const syncWithGarmin = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/garmin_api/syncActivities`, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || "Errore durante la sincronizzazione con Garmin.");
      }
      await fetchActivities();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore durante la sincronizzazione con Garmin.");
    } finally {
      setSyncing(false);
    }
  };

  // Import dello storico a blocchi (il backend elabora ~20 attività per richiesta)
  const importHistory = async () => {
    setImporting(true);
    setError(null);
    let start = 0;
    let imported = 0;
    try {
      for (;;) {
        const res = await fetch(`${API_BASE_URL}/garmin_api/importHistory?start=${start}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Errore durante l'import dello storico.");
        imported += data.imported;
        start = data.next_start;
        const until = data.oldest_date ? ` (fino al ${String(data.oldest_date).slice(0, 10)})` : "";
        setImportStatus(`Importate ${imported} attività${until}...`);
        if (data.done) break;
      }
      setImportStatus(`Storico completato: ${imported} nuove attività importate.`);
      await fetchActivities();
    } catch (e) {
      setImportStatus(null);
      setError(
        (e instanceof Error ? e.message : "Errore durante l'import dello storico.") +
        (imported ? ` (${imported} attività importate prima dell'errore)` : "")
      );
    } finally {
      setImporting(false);
    }
  };

  useEffect(() => { fetchActivities(); }, []);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-indaco/70">Caricamento...</p>
    </div>
  );

  return (
    <div className="min-h-screen pb-8">
      <Navbar />
      <div className="px-4 pt-8 max-w-xl mx-auto">
        <div className="flex items-center space-x-3 mb-6">
          <h1 className="text-indaco text-2xl font-bold drop-shadow">Le tue attività</h1>
          <Button
            variant="syncGarmin"
            onClick={syncWithGarmin}
            disabled={syncing}
          >
            <RefreshCcw size={16} className={`text-white ${syncing ? "animate-spin" : ""}`} />
          </Button>
        </div>

        <div className="mb-6">
          <button
            onClick={importHistory}
            disabled={importing || syncing}
            className="text-indaco/80 hover:text-indaco text-sm underline disabled:opacity-50"
          >
            {importing ? "Import dello storico in corso..." : "Importa tutto lo storico da Garmin"}
          </button>
          <span className="text-indaco/40 text-sm mx-2">·</span>
          <Link to="/garmin-connect" className="text-indaco/80 hover:text-indaco text-sm underline">
            Collega / ricollega Garmin
          </Link>
          {importStatus && <p className="text-indaco/70 text-sm mt-1">{importStatus}</p>}
        </div>

        {error && <p className="text-accent text-sm mb-4">{error}</p>}

        <UltrahumanSection />
        <StravaSection />

        <ul className="space-y-4">
          {activities.map((activity) => (
            <li key={activity.id}>
              <ActivityCard activity={activity} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
