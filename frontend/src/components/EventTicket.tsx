import { Link } from "react-router-dom";
import { skyGradient } from "../design/scene";
import { dayName, day, hour, km, lightFor, shortDate } from "../lib/format";
import type { CalendarEvent, TeamEvent } from "../lib/types";

/** Uscita in elenco: il lato sinistro è il cielo di quell'ora. */
export default function EventTicket({ event, teamId, team, past = false, i = 0 }: { event: TeamEvent | CalendarEvent; teamId: number; team?: string; past?: boolean; i?: number }) {
  return (
    <Link to={`/teams/${teamId}/events/${event.id}`} className={`r-ticket r-press${past ? " past" : ""}`} style={{ "--i": i } as React.CSSProperties}>
      <div style={{ background: skyGradient(lightFor(event.date, event.hour)) }}>
        <b>{hour(event.hour)}</b>
        <span>{shortDate(day(event.date))}</span>
      </div>
      <div>
        <h3>{event.name}</h3>
        <p className="r-mut">{[past || team ? null : dayName(day(event.date)), event.start_place, event.distance_km ? `${km(event.distance_km)}\u00a0km` : null].filter(Boolean).join(", ")}</p>
        {team && <p className="r-mut">{team}</p>}
      </div>
    </Link>
  );
}
