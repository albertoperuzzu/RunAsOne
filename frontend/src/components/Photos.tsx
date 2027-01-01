import { useEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, Trash2, X } from "lucide-react";
import { useFeedback } from "../design/Feedback";
import { fileUrl, messageOf, useApi } from "../lib/api";
import type { Photo } from "../lib/types";

/** Galleria di un'uscita o di un post: `base` è il percorso API delle sue foto. */
export default function Photos({ photos, base, canEdit, onChange }: { photos: Photo[]; base: string; canEdit: boolean; onChange: () => Promise<void> | void }) {
  const api = useApi();
  const { ask, say } = useFeedback();
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let failed = 0;
    for (const file of Array.from(files)) {
      const body = new FormData();
      body.append("photo", file);
      await api(base, { method: "POST", body }).catch(() => failed++);
    }
    await onChange();
    setBusy(false);
    if (failed) say(failed === 1 ? "Una foto non è stata caricata" : `${failed} foto non sono state caricate`);
  };
  const remove = async (id: number) => {
    if (!(await ask({ title: "Elimini la foto?", action: "Elimina" }))) return;
    try {
      await api(`${base}/${id}`, { method: "DELETE" });
      setOpen(null);
      await onChange();
    } catch (e) {
      say(messageOf(e));
    }
  };

  if (!photos.length && !canEdit) return null;
  return (
    <div className="grid gap-3">
      {photos.length > 0 && (
        <div className="r-photos">
          {photos.map((p, i) => <button key={p.id} className="r-press" onClick={() => setOpen(i)} aria-label={`Apri la foto ${i + 1} di ${photos.length}`}><img src={fileUrl(p.photo_url)} alt="" loading="lazy" /></button>)}
        </div>
      )}
      {canEdit && (
        <label className="r-chip justify-self-start cursor-pointer focus-within:outline-3">
          <Camera />{busy ? "Carico" : "Aggiungi foto"}
          <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        </label>
      )}
      {open !== null && photos[open] && <Lightbox photos={photos} index={open} go={setOpen} onClose={() => setOpen(null)} onDelete={canEdit ? remove : undefined} />}
    </div>
  );
}

function Lightbox({ photos, index, go, onClose, onDelete }: { photos: Photo[]; index: number; go: (i: number) => void; onClose: () => void; onDelete?: (id: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const x0 = useRef<number | null>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  const move = (d: number) => go((index + d + photos.length) % photos.length);
  return (
    <dialog
      ref={ref}
      className="r-light"
      aria-label="Foto"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => { if (e.key === "ArrowRight") move(1); if (e.key === "ArrowLeft") move(-1); }}
      onPointerDown={(e) => { x0.current = e.clientX; }}
      onPointerUp={(e) => { const d = e.clientX - (x0.current ?? e.clientX); if (Math.abs(d) > 50 && photos.length > 1) move(d < 0 ? 1 : -1); }}
    >
      <img src={fileUrl(photos[index].photo_url)} alt="" draggable={false} />
      <div className="r-bar">
        <span className="font-semibold">{index + 1} di {photos.length}</span>
        {onDelete && <button className="r-glass" aria-label="Elimina foto" onClick={() => onDelete(photos[index].id)}><Trash2 /></button>}
        <button className="r-glass" aria-label="Chiudi" onClick={onClose}><X /></button>
      </div>
      {photos.length > 1 && (
        <>
          <button className="r-glass nav left-4" aria-label="Foto precedente" onClick={() => move(-1)}><ChevronLeft /></button>
          <button className="r-glass nav right-4" aria-label="Foto successiva" onClick={() => move(1)}><ChevronRight /></button>
        </>
      )}
    </dialog>
  );
}
