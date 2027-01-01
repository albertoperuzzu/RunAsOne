import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import EventForm from "../components/EventForm";
import EventTicket from "../components/EventTicket";
import Navbar from "../components/Navbar";
import { skyGradient } from "../design/scene";
import { Empty, Failure, Loading, Logo, Screen, SmallScene } from "../design/ui";
import { useLoad } from "../lib/api";
import { addDays, capital, day, dayName, isoDay, lightFor, monday } from "../lib/format";
import { useSquad, useTeams } from "../lib/me";
import type { CalendarEvent } from "../lib/types";

const WEEKS = 5;

export default function CalendarPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useSearchParams();
  const calendar = useLoad<CalendarEvent[]>("/db/calendar");
  const teams = useTeams().data;
  const [creating, setCreating] = useState(query.get("nuova") === "1");
  const squad = useSquad(calendar.data?.[0]?.team_id);
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of calendar.data ?? []) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return [...map].sort(([a], [b]) => a.localeCompare(b));
  }, [calendar.data]);

  const first = calendar.data?.[0], today = isoDay(new Date()), start = monday(new Date());
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
  const months = [...new Set([days[0], days[days.length - 1]].map((d) => d.toLocaleDateString("it-IT", { month: "long" })))].join(" e ");
  const close = () => { setCreating(false); setQuery({}, { replace: true }); };
  const add = () => (teams?.length ? setCreating(true) : navigate("/teams"));
  let i = 0;

  return (
    <>
      <Screen
        height="300px"
        art={<SmallScene light={first ? lightFor(first.date, first.hour) : "mattina"} ids={squad} />}
        bar={<><Logo /><button className="r-glass" aria-label="Nuova uscita" onClick={add}><Plus /></button></>}
        head={<div className="r-head"><h1 className="r-title">Calendario</h1></div>}
      >
        {calendar.error ? <Failure text={calendar.error} retry={calendar.reload} /> : calendar.loading ? <Loading rows={4} /> : (
          <>
            <section>
              <h2 className="mb-3">{capital(months)}</h2>
              <div className="r-cal">
                {["L", "M", "M", "G", "V", "S", "D"].map((l, n) => <span key={n} aria-hidden="true">{l}</span>)}
                {days.map((d) => {
                  const iso = isoDay(d), events = byDay.find(([k]) => k === iso)?.[1], now = iso === today ? "today" : "";
                  if (!events) return <i key={iso} className={now} style={iso > today ? { opacity: 0.75 } : undefined}>{d.getDate()}</i>;
                  return <button key={iso} className={now} style={{ background: skyGradient(lightFor(iso, events[0].hour)) }} aria-label={`${dayName(d)}, ${events.map((e) => e.name).join(", ")}`} onClick={() => document.getElementById(`d-${iso}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}>{d.getDate()}</button>;
                })}
              </div>
            </section>
            {byDay.length === 0 && <section><Empty title="Strada libera" text={teams?.length ? "Nessuna uscita in programma. Lancia tu la prossima." : "Per organizzare uscite serve una squadra."}><button className="r-btn small" onClick={add}>{teams?.length ? "Crea uscita" : "Crea una squadra"}</button></Empty></section>}
            {byDay.map(([date, events]) => (
              <section key={date} id={`d-${date}`}>
                <h2 className="mb-3">{dayName(day(date))}</h2>
                <div className="r-list">{events.map((e) => <EventTicket key={e.id} event={e} teamId={e.team_id} team={e.team_name} i={i++} />)}</div>
              </section>
            ))}
          </>
        )}
      </Screen>
      <Navbar />
      {creating && teams && teams.length > 0 && <EventForm teams={teams} onClose={close} onSaved={() => { close(); calendar.reload(); }} />}
    </>
  );
}
