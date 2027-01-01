import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatDuration, formatNumber, formatRate, rateFromSpeed, usesSpeed } from "./format";
import type { ActivitySummary } from "./types";

type Order = "date" | "distance_m" | "avg_speed_mps" | "elevation_gain_m" | "avg_hr";
const ORDERS: { id: Order; label: string }[] = [
  { id: "date", label: "Più recenti" },
  { id: "distance_m", label: "Più lunghe" },
  { id: "avg_speed_mps", label: "Più veloci" },
  { id: "elevation_gain_m", label: "Più ripide" },
  { id: "avg_hr", label: "Cuore più alto" },
];

const month = new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" });
const day = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "short" });

const dayYear = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });

/** Tutte le uscite, sempre a portata: si passa da una all'altra senza lasciare il cruscotto. */
export default function RunList({ activities, selected }: { activities: ActivitySummary[]; selected: number | null }) {
  const [order, setOrder] = useState<Order>("date");
  const [query, setQuery] = useState("");
  const current = useRef<HTMLAnchorElement>(null);

  const rows = useMemo(() => {
    const words = query.trim().toLowerCase();
    return activities
      .filter((a) => (order === "date" || a[order] != null)
        && (!words || `${a.name} ${day.format(new Date(a.date))} ${month.format(new Date(a.date))}`.toLowerCase().includes(words)))
      .sort((a, b) => (order === "date" ? b.date.localeCompare(a.date) : (b[order] as number) - (a[order] as number)));
  }, [activities, order, query]);

  useEffect(() => { current.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [selected]);

  const title = (i: number) => {
    const label = month.format(new Date(rows[i].date));
    return order === "date" && (i === 0 || month.format(new Date(rows[i - 1].date)) !== label) ? label : null;
  };

  return (
    <>
      <div className="an-find">
        <input type="search" aria-label="Cerca una corsa per nome o mese" placeholder="Cerca" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Ordina le corse" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
          {ORDERS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>
      <div className="an-list" aria-label="Le tue corse" role="list">
        {rows.length === 0 && <p className="an-mut">Nessuna corsa trovata.</p>}
        {rows.map((a, i) => {
          const speed = usesSpeed(a.category);
          const heading = title(i);
          return (
            <div key={a.id} role="listitem">
              {heading && <h3>{heading}</h3>}
              <Link ref={a.id === selected ? current : undefined} to={`/analysis/${a.id}`} aria-current={a.id === selected ? "page" : undefined}>
                <b className="an-num">{formatNumber(a.distance_m / 1000, 1)}<small>km</small></b>
                <span>
                  <strong>{a.name}</strong>
                  <em>{(order === "date" ? day : dayYear).format(new Date(a.date))}</em>
                </span>
                <span className="an-list-rate">
                  {speed ? formatRate(rateFromSpeed(a.avg_speed_mps, true), true) : formatDuration(rateFromSpeed(a.avg_speed_mps, false))}
                  <em>{a.avg_hr == null ? "" : `${formatNumber(a.avg_hr)} bpm`}</em>
                </span>
              </Link>
            </div>
          );
        })}
      </div>
    </>
  );
}
