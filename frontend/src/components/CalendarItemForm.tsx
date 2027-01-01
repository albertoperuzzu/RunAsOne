import { useState, type FormEvent } from "react";
import { useFeedback } from "../design/Feedback";
import { Field } from "../design/ui";
import { messageOf, useApi } from "../lib/api";
import { isoDay } from "../lib/format";
import type { CalendarItem } from "../lib/types";

const number = (v: string) => (v === "" ? null : Number(v));
const link = (v: string) => (!v || /^https?:\/\//i.test(v) ? v : `https://${v}`);

/** Gara o promemoria per il pettorale: voci personali del calendario. */
export default function CalendarItemForm({ kind, item, date, onSaved }: { kind: CalendarItem["kind"]; item?: CalendarItem; date?: string; onSaved: () => void }) {
  const api = useApi();
  const { ask, say } = useFeedback();
  const race = kind === "race";
  const [form, setForm] = useState({
    date: item?.date ?? date ?? "",
    title: item?.title ?? "",
    notes: item?.notes ?? "",
    place: item?.place ?? "",
    hour: item?.hour?.slice(0, 5) ?? "",
    url: item?.url ?? "",
    distance_km: item?.distance_km != null ? String(item.distance_km) : "",
    elevation_m: item?.elevation_m != null ? String(item.elevation_m) : "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bind = (k: keyof typeof form) => ({ value: form[k], onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  const send = async (run: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      say(done);
      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!race && !form.title.trim()) return setError("Scrivi un titolo.");
    const json = race
      ? { kind, date: form.date, title: form.title, place: form.place, hour: form.hour || null, url: link(form.url.trim()), distance_km: number(form.distance_km), elevation_m: number(form.elevation_m) }
      : { kind, date: form.date, title: form.title, notes: form.notes };
    send(() => api(item ? `/calendar_items/${item.id}` : "/calendar_items", { method: item ? "PUT" : "POST", json }), race ? "Gara salvata" : "Promemoria salvato");
  };

  const remove = async () => {
    if (await ask({ title: race ? "Elimini la gara?" : "Elimini il promemoria?", action: "Elimina" })) send(() => api(`/calendar_items/${item!.id}`, { method: "DELETE" }), race ? "Gara eliminata" : "Promemoria eliminato");
  };

  return (
    <form className="r-form" onSubmit={save}>
      <Field label="Giorno"><input required type="date" min={item ? undefined : isoDay(new Date())} {...bind("date")} /></Field>
      {race ? (
        <>
          <Field label="Nome (facoltativo)"><input maxLength={120} placeholder="Maratona di Milano" {...bind("title")} /></Field>
          <div className="r-two">
            <Field label="Luogo (facoltativo)"><input maxLength={200} placeholder="Milano" {...bind("place")} /></Field>
            <Field label="Ora (facoltativa)"><input type="time" {...bind("hour")} /></Field>
          </div>
          <Field label="Link al sito (facoltativo)"><input inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={490} placeholder="www.sitodellagara.it" {...bind("url")} /></Field>
          <div className="r-two">
            <Field label="Km (facoltativo)"><input type="number" inputMode="decimal" min="0" step="any" {...bind("distance_km")} /></Field>
            <Field label="Dislivello, m (facolt.)"><input type="number" inputMode="numeric" min="0" step="any" {...bind("elevation_m")} /></Field>
          </div>
        </>
      ) : (
        <>
          <Field label="Titolo"><input required maxLength={120} placeholder="Comprare il pettorale" {...bind("title")} /></Field>
          <Field label="Note (facoltative)"><textarea rows={3} maxLength={2000} placeholder="Prezzo, scadenza, certificato medico" {...bind("notes")} /></Field>
        </>
      )}
      <p className="r-mut">Lo vedi solo tu.</p>
      {error && <p className="r-err" role="alert">{error}</p>}
      <button className="r-btn wide" disabled={busy}>{busy ? "Salvo" : item ? "Salva" : race ? "Aggiungi gara" : "Aggiungi promemoria"}</button>
      {item && <button type="button" className="r-btn danger wide" disabled={busy} onClick={remove}>Elimina</button>}
    </form>
  );
}
