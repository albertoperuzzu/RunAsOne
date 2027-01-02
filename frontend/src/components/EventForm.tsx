import { useState, type FormEvent } from "react";
import InvitePicker from "./InvitePicker";
import TimeFields from "./TimeFields";
import { RunnerScene } from "../design/Runners";
import { useFeedback } from "../design/Feedback";
import { Field, FileField, Modal } from "../design/ui";
import { fileUrl, messageOf, useApi, useLoad } from "../lib/api";
import { lightFor } from "../lib/format";
import { useMe, useSquad } from "../lib/me";
import { SPORTS, sportOf } from "../lib/sport";
import type { PathData, Team, TeamEvent, TeamSummary } from "../lib/types";

type Props = { teams: TeamSummary[]; teamId?: number; event?: TeamEvent; date?: string; onSaved: (e: TeamEvent, teamId: number) => void };

/** Crea o modifica un'uscita, in un foglio. */
export default function EventForm({ onClose, ...props }: Props & { onClose: () => void }) {
  return <Modal title={props.event ? "Modifica uscita" : "Nuova uscita"} onClose={onClose}><EventFields {...props} /></Modal>;
}

/** I campi dell'uscita. L'anteprima cambia luce con la data e l'ora scelte. */
export function EventFields({ teams, teamId, event, date, onSaved }: Props) {
  const api = useApi();
  const { say } = useFeedback();
  const [team, setTeam] = useState(teamId ?? teams[0].id);
  const [form, setForm] = useState({
    name: event?.name ?? "",
    description: event?.description ?? "",
    date: event?.date ?? date ?? "",
    hour: event?.hour.slice(0, 5) ?? "",
    start_place: event?.start_place ?? "",
    end_place: event?.end_place ?? "",
    event_type: event?.event_type ?? "",
    distance_km: event?.distance_km != null ? String(event.distance_km) : "",
    path_id: event?.path_id != null ? String(event.path_id) : "",
  });
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paths = useLoad<PathData[]>(`/paths/team/${team}`).data ?? [];
  const squad = useSquad(team);
  const me = useMe().data?.id;
  const details = useLoad<Team>(event ? null : `/db/teams/${team}`).data;
  const mates = me ? (details?.members.filter((m) => m.id !== me) ?? []) : [];
  const [left, setLeft] = useState<number[]>([]); // chi non viene invitato
  const bind = (k: keyof typeof form) => ({ value: form[k], onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  // Le uscite vecchie hanno un tipo scritto a mano: resta tra le scelte
  const types = SPORTS.map((s) => s.label);
  if (event?.event_type && !types.includes(event.event_type)) types.push(event.event_type);

  const pickPath = (id: string) => {
    const p = paths.find((x) => String(x.id) === id);
    setForm((f) => ({ ...f, path_id: id, distance_km: f.distance_km || (p?.distance ? (p.distance / 1000).toFixed(1) : "") }));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = new FormData();
    for (const [k, v] of Object.entries(form)) if (v.trim()) body.append(k, v.trim());
    if (image) body.append("image", image);
    const invited = mates.filter((m) => !left.includes(m.id));
    if (!event) body.append("invite", !left.length ? "all" : invited.length ? invited.map((m) => m.id).join(",") : "none");
    try {
      const saved = await api<TeamEvent>(event ? `/db/teams/${team}/events/${event.id}` : `/db/teams/${team}/create_event`, { method: event ? "PUT" : "POST", body });
      say(event ? "Uscita aggiornata" : !mates.length || (left.length && !invited.length) ? "Uscita creata" : left.length ? "Uscita creata, inviti mandati" : "Uscita creata, squadra invitata");
      onSaved(saved, team);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
      <form className="r-form" onSubmit={save}>
        <div className="r-preview">
          <RunnerScene compact foot={34} lights={[lightFor(form.date || "2027-01-01", form.hour || "10:00")]} ids={squad} sport={sportOf(form.event_type)} />
          <span>{form.name || "Dove si va?"}</span>
        </div>
        {!event && !teamId && teams.length > 1 && (
          <Field label="Squadra"><select value={team} onChange={(e) => { setTeam(Number(e.target.value)); setLeft([]); setForm((f) => ({ ...f, path_id: "" })); }}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        )}
        <Field label="Nome"><input required maxLength={60} placeholder="Lungo del sabato" {...bind("name")} /></Field>
        <Field label="Data"><input required type="date" {...bind("date")} /></Field>
        <TimeFields value={form.hour} onChange={(hour) => setForm((f) => ({ ...f, hour }))} />
        <Field label="Ritrovo"><input required placeholder="Darsena, Milano" {...bind("start_place")} /></Field>
        <Field label="Com'è l'uscita"><textarea required rows={3} placeholder="Ritmo, pause, cosa portare" {...bind("description")} /></Field>
        {(paths.length > 0 || form.path_id) && (
          <Field label="Percorso (facoltativo)"><select value={form.path_id} onChange={(e) => pickPath(e.target.value)}><option value="">Nessuno</option>{paths.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        )}
        <div className="r-two">
          <Field label="Km (facoltativo)"><input type="number" inputMode="decimal" min="0" step="0.1" {...bind("distance_km")} /></Field>
          <Field label="Tipo (facoltativo)"><select {...bind("event_type")}><option value="">Non indicato</option>{types.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
        </div>
        <Field label="Arrivo, se diverso (facoltativo)"><input {...bind("end_place")} /></Field>
        <FileField label="Foto (facoltativa)" hint="Una foto del posto" accept="image/*" file={image} onPick={setImage} current={event?.event_img_url ? fileUrl(event.event_img_url) : null} />
        {!event && mates.length > 0 && <InvitePicker members={mates} left={left} onChange={setLeft} />}
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Salvo" : event ? "Salva" : "Crea uscita"}</button>
      </form>
  );
}
