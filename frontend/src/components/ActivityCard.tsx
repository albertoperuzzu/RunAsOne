import { useState } from "react";
import Button from "./Button";
import MapPreview from "./MapPreview";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

type Activity = {
  id: number;
  name: string;
  distance: number;
  summary_polyline?: string;
};

type Props = {
  activity: Activity;
};

export default function ActivityCard({ activity }: Props) {
  const { token } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // L'endpoint richiede il Bearer token: un semplice link non basta
  const downloadGpx = async () => {
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/garmin_api/${activity.id}/export_gpx`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail);
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `activity_${activity.id}.gpx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError((e instanceof Error && e.message) || "Errore durante il download del GPX.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="glass rounded-xl p-5 hover:shadow-xl transition">
      <p className="text-white font-semibold text-lg mb-1">{activity.name}</p>
      <p className="text-white/70 text-sm mb-3">
        Distanza: {(activity.distance / 1000).toFixed(2)} km
      </p>
      {activity.summary_polyline && (
        <div className="rounded-lg overflow-hidden mb-3">
          <MapPreview encodedPolyline={activity.summary_polyline} />
        </div>
      )}
      <Button
        variant="primary"
        onClick={downloadGpx}
        disabled={downloading}
      >
        {downloading ? "Download..." : "Scarica GPX"}
      </Button>
      {error && <p className="text-accent text-sm mt-2">{error}</p>}
    </div>
  );
}
