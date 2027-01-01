import { useState, type FormEvent } from "react";
import { useFeedback } from "../design/Feedback";
import { Field, FileField, Modal } from "../design/ui";
import { fileUrl, messageOf, useApi } from "../lib/api";

type Editable = { id: number; name: string; image_url: string | null };

export default function TeamForm({ team, onClose, onSaved }: { team?: Editable; onClose: () => void; onSaved: (id: number) => void }) {
  const api = useApi();
  const { say } = useFeedback();
  const [name, setName] = useState(team?.name ?? "");
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (!team && !image)) return setError("Servono un nome e una foto.");
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.append("name", name.trim());
    if (image) body.append("image", image);
    try {
      const res = await api<{ id?: number; team_id?: number }>(team ? `/db/teams/${team.id}` : "/db/create_team", { method: team ? "PUT" : "POST", body });
      say(team ? "Squadra aggiornata" : "Squadra creata");
      onSaved(team?.id ?? res.team_id!);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={team ? "Modifica squadra" : "Nuova squadra"} onClose={onClose}>
      <form className="r-form" onSubmit={save}>
        <Field label="Nome"><input maxLength={40} placeholder="Runners Navigli" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <FileField label="Foto della squadra" hint={team ? "Tocca per cambiarla" : "Si vede in copertina"} accept="image/*" file={image} onPick={setImage} current={team?.image_url ? fileUrl(team.image_url) : null} />
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Salvo" : team ? "Salva" : "Crea squadra"}</button>
      </form>
    </Modal>
  );
}
