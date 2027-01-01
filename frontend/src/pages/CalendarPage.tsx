import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import CalendarItemForm from "../components/CalendarItemForm";
import { EventFields } from "../components/EventForm";
import EventTicket from "../components/EventTicket";
import ItemTicket from "../components/ItemTicket";
import Navbar from "../components/Navbar";
import { skyGradient } from "../design/scene";
import { Empty, Failure, Loading, Logo, Modal, Screen, Segments, SmallScene } from "../design/ui";
import { useLoad } from "../lib/api";
import { itemName } from "../lib/calendar";
import { addDays, capital, day, dayName, isoDay, lightFor, monday } from "../lib/format";
import { useSquad, useTeams } from "../lib/me";
import type { CalendarEvent, CalendarItem } from "../lib/types";

type Day = { events: CalendarEvent[]; items: CalendarItem[] };
type Kind = "event" | CalendarItem["kind"];
const KINDS: [Kind, string][] = [["event", "Uscita"], ["race", "Gara"], ["bib", "Pettorale"]];
const TITLES: Record<Kind, string> = { event: "Nuova uscita", race: "Nuova gara", bib: "Promemoria" };

export default function CalendarPage() {
  const [query, setQuery] = useSearchParams();
  const calendar = useLoad<CalendarEvent[]>("/db/calendar");
  const items = useLoad<CalendarItem[]>("/calendar_items");
  const teams = useTeams().data;
  // Giorno su cui creare; "" se ancora da scegliere, null a foglio chiuso
  const [creating, setCreating] = useState<string | null>(query.get("nuova") === "1" ? "" : null);
  const [ahead, setAhead] = useState(0); // mesi avanti rispetto a questo
  const [kind, setKind] = useState<Kind>("event");
  const [editing, setEditing] = useState<CalendarItem | null>(null);
  const squad = useSquad(calendar.data?.[0]?.team_id);
  const byDay = useMemo(() => {
    const map = new Map<string, Day>();
    const at = (date: string) => map.get(date) ?? map.set(date, { events: [], items: [] }).get(date)!;
    for (const e of calendar.data ?? []) at(e.date).events.push(e);
    for (const i of items.data ?? []) at(i.date).items.push(i);
    return map;
  }, [calendar.data, items.data]);

  const first = calendar.data?.[0], now = new Date(), today = isoDay(now);
  const month = new Date(now.getFullYear(), now.getMonth() + ahead, 1, 12), start = monday(month);
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: Math.ceil((((month.getDay() + 6) % 7) + length) / 7) * 7 }, (_, i) => addDays(start, i));
  const upcoming = [...byDay].filter(([date]) => date >= today).sort(([a], [b]) => a.localeCompare(b));
  const close = () => { setCreating(null); setEditing(null); if (query.has("nuova")) setQuery({}, { replace: true }); };
  const add = (date = "") => { setKind("event"); setCreating(date); };
  const saved = () => { close(); calendar.reload(); items.reload(); };
  let i = 0;

  return (
    <>
      <Screen
        height="300px"
        art={<SmallScene light={first ? lightFor(first.date, first.hour) : "mattina"} ids={squad} />}
        bar={<><Logo /><button className="r-glass" aria-label="Aggiungi al calendario" onClick={() => add()}><Plus /></button></>}
        head={<div className="r-head"><h1 className="r-title">Calendario</h1></div>}
      >
        {calendar.error ? <Failure text={calendar.error} retry={calendar.reload} /> : calendar.loading ? <Loading rows={4} /> : (
          <>
            <section>
              <div className="r-week mb-3">
                <h2 className="flex-1" aria-live="polite">{capital(month.toLocaleDateString("it-IT", { month: "long", year: "numeric" }))}</h2>
                <button aria-label="Mese precedente" disabled={ahead === 0} onClick={() => setAhead(ahead - 1)}><ChevronLeft size={22} /></button>
                <button aria-label="Mese successivo" onClick={() => setAhead(ahead + 1)}><ChevronRight size={22} /></button>
              </div>
              <div className="r-cal">
                {["L", "M", "M", "G", "V", "S", "D"].map((l, n) => <span key={n} aria-hidden="true">{l}</span>)}
                {days.map((d) => {
                  const iso = isoDay(d);
                  if (d.getMonth() !== month.getMonth()) return <i key={iso} aria-hidden="true" />;
                  if (iso < today) return <i key={iso}>{d.getDate()}</i>;
                  const { events, items } = byDay.get(iso) ?? { events: [], items: [] };
                  const mark = events.length ? "mark" : items.some((x) => x.kind === "race") ? "mark race" : items.length ? "mark bib" : "";
                  const names = [...events.map((e) => e.name), ...items.map(itemName)];
                  return <button key={iso} className={`${mark} ${iso === today ? "today" : ""}`} style={events.length ? { background: skyGradient(lightFor(iso, events[0].hour)) } : undefined} aria-label={`${[dayName(d), ...names].join(", ")}. Aggiungi`} onClick={() => add(iso)}>{d.getDate()}</button>;
                })}
              </div>
            </section>
            {items.error && !items.data && <p className="r-err mt-4" role="alert">Gare e promemoria non si caricano. <button className="underline" onClick={items.reload}>Riprova</button></p>}
            {upcoming.length === 0 && <section><Empty title="Strada libera" text="Niente in programma. Tocca un giorno per aggiungere un'uscita, una gara o un promemoria."><button className="r-btn small" onClick={() => add()}>Aggiungi</button></Empty></section>}
            {upcoming.map(([date, { events, items }]) => (
              <section key={date}>
                <h2 className="mb-3">{dayName(day(date))}</h2>
                <div className="r-list">{events.map((e) => <EventTicket key={e.id} event={e} teamId={e.team_id} team={e.team_name} i={i++} />)}{items.map((x) => <ItemTicket key={`i${x.id}`} item={x} i={i++} onOpen={() => setEditing(x)} />)}</div>
              </section>
            ))}
          </>
        )}
      </Screen>
      <Navbar />
      {creating !== null && (
        <Modal title={TITLES[kind]} onClose={close}>
          <div className="mb-4"><Segments value={kind} options={KINDS} onChange={setKind} /></div>
          {kind !== "event" ? <CalendarItemForm key={kind} kind={kind} date={creating} onSaved={saved} />
            : !teams ? <Loading /> : teams.length ? <EventFields teams={teams} date={creating} onSaved={saved} />
            : <Empty title="Manca la squadra" text="Per organizzare un'uscita serve una squadra. Gare e promemoria invece puoi già segnarli."><Link className="r-btn small" to="/teams">Crea una squadra</Link></Empty>}
        </Modal>
      )}
      {editing && <Modal title={editing.kind === "race" ? "Gara" : "Promemoria"} onClose={close}><CalendarItemForm kind={editing.kind} item={editing} onSaved={saved} /></Modal>}
    </>
  );
}
