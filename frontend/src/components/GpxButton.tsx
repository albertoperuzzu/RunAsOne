import { useState } from "react";
import { Download } from "lucide-react";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../design/Feedback";

// L'endpoint richiede il Bearer token: un semplice link non basta
export default function GpxButton({ id }: { id: number }) {
  const { token } = useAuth();
  const { say } = useFeedback();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/garmin_api/${id}/export_gpx`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = `activity_${id}.gpx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      say((e instanceof Error && e.message) || "Il GPX non si scarica. Riprova.");
    } finally {
      setBusy(false);
    }
  };
  return <button className="r-btn white small" disabled={busy} onClick={download}><Download />{busy ? "Scarico" : "GPX"}</button>;
}
