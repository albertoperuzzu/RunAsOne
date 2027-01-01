import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { RouteView } from "../design/Route";
import { useFeedback } from "../design/Feedback";
import { Modal } from "../design/ui";
import { fileUrl, messageOf, useApi } from "../lib/api";
import { km, metres } from "../lib/format";
import type { PathData } from "../lib/types";
import MapPreview from "./MapPreview";

export default function PathSheet({ path, onClose, onDeleted }: { path: PathData; onClose: () => void; onDeleted?: () => void }) {
  const api = useApi();
  const { ask, say } = useFeedback();
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!(await ask({ title: "Elimini il percorso?", text: "Le uscite che lo usano restano, ma senza percorso.", action: "Elimina" }))) return;
    setBusy(true);
    try {
      await api(`/paths/${path.id}`, { method: "DELETE" });
      say("Percorso eliminato");
      onDeleted?.();
    } catch (e) {
      say(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <Modal title={path.name} onClose={onClose}>
      <div className="grid gap-4">
        {path.summary_polyline && <div className="r-route" style={{ height: 270 }}><RouteView encoded={path.summary_polyline} /></div>}
        <div className="r-stats">
          {path.distance != null && <div><b>{km(path.distance / 1000)} km</b><span>distanza</span></div>}
          {path.elevation_gain != null && <div><b>{metres(path.elevation_gain)}</b><span>salita</span></div>}
        </div>
        {path.photo_url && <img src={fileUrl(path.photo_url)} alt="" className="w-full rounded-[24px] max-h-72 object-cover" />}
        {path.summary_polyline && <MapPreview encodedPolyline={path.summary_polyline} />}
        <div className="grid gap-2">
          {path.gpx_url && <a className="r-btn wide" href={fileUrl(path.gpx_url)} download target="_blank" rel="noopener noreferrer"><Download />Scarica GPX</a>}
          {onDeleted && <button className="r-btn danger wide" disabled={busy} onClick={remove}><Trash2 />Elimina</button>}
        </div>
      </div>
    </Modal>
  );
}
