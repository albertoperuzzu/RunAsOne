import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Route } from "lucide-react";
import { useFeedback } from "../design/Feedback";
import { Field, Modal } from "../design/ui";
import { messageOf, useApi } from "../lib/api";
import type { Activity, PathData } from "../lib/types";

/** Salva la traccia di una corsa tra i Percorsi, senza scaricare il GPX. */
export default function SaveAsPath({ run }: { run: Activity }) {
  const api = useApi();
  const { say } = useFeedback();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(run.name.slice(0, 60));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Serve un nome.");
    setBusy(true);
    setError(null);
    try {
      await api<PathData>(`/paths/from_activity/${run.id}`, { method: "POST", json: { name } });
      say("Aggiunto ai percorsi");
      setOpen(false);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="r-btn white small" onClick={() => { setError(null); setOpen(true); }}><Route />Salva percorso</button>
      {open && createPortal(
        <Modal title="Salva tra i percorsi" onClose={() => setOpen(false)}>
          <form className="r-form" onSubmit={save}>
            <Field label="Nome"><input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            {error && <p className="r-err" role="alert">{error}</p>}
            <button className="r-btn wide" disabled={busy}>{busy ? "Salvo" : "Salva percorso"}</button>
          </form>
        </Modal>, document.body)}
    </>
  );
}
