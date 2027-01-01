import { ExternalLink, Flag, Ticket } from "lucide-react";
import { day, hour, km, metres, shortDate } from "../lib/format";
import { itemName } from "../lib/calendar";
import type { CalendarItem } from "../lib/types";

/** Gara o promemoria in elenco. Un tocco apre la modifica; il sito della gara ha il suo link. */
export default function ItemTicket({ item, onOpen, i = 0 }: { item: CalendarItem; onOpen: () => void; i?: number }) {
  const race = item.kind === "race";
  const facts = race ? [item.place, item.distance_km != null && `${km(item.distance_km, 3)}\u00a0km`, item.elevation_m != null && `${metres(item.elevation_m)} D+`] : [item.notes];
  return (
    <div className={`r-ticket r-item ${item.kind}`} style={{ "--i": i } as React.CSSProperties}>
      <div>{item.hour ? <b>{hour(item.hour)}</b> : race ? <Flag size={26} /> : <Ticket size={26} />}<span>{shortDate(day(item.date))}</span></div>
      <div>
        <h3><button onClick={onOpen}>{itemName(item)}</button></h3>
        {facts.some(Boolean) && <p className="r-mut whitespace-pre-line">{facts.filter(Boolean).join(", ")}</p>}
        {item.title && <p className="r-mut">{race ? "Gara" : "Promemoria pettorale"}</p>}
        {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">Sito della gara<ExternalLink size={15} /></a>}
      </div>
    </div>
  );
}
