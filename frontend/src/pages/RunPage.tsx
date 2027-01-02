import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChartColumn, RotateCcw } from "lucide-react";
import GpxButton from "../components/GpxButton";
import SaveAsPath from "../components/SaveAsPath";
import { RouteView } from "../design/Route";
import { BackButton, CountUp } from "../design/ui";
import { useLoad } from "../lib/api";
import { capital, clock, hour, km, metres, movingTime } from "../lib/format";
import type { Activity } from "../lib/types";

export default function RunPage() {
  const { id } = useParams();
  const list = useLoad<Activity[]>("/db/getDBActivities");
  const [run, setRun] = useState(0);
  const a = list.data?.find((x) => x.id === Number(id));
  const dist = (a?.distance ?? 0) / 1000, time = a ? movingTime(a) : null;
  const stats: [string, number, (v: number) => string][] = [];
  if (time) stats.push(["Tempo", time, clock]);
  if (time && dist) stats.push(["Passo", time / dist, clock]);
  if (a?.elevation != null) stats.push(["Salita", a.elevation, metres]);

  return (
    <div className="r-run">
      <div className="r-bar"><BackButton to="/activities" />{a && <button className="r-glass" aria-label="Rivedi l'animazione" onClick={() => setRun((n) => n + 1)}><RotateCcw /></button>}</div>
      {a ? (
        <>
          <div className="title"><p>{capital(new Date(a.date).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }))}, {hour(a.date.slice(11))}</p><h1>{a.name}</h1></div>
          {a.summary_polyline ? <RouteView encoded={a.summary_polyline} from="#fff3a0" to="#ffffff" wall={30} replayKey={run} /> : <div className="flex-1" />}
          <p className="r-huge"><b className={dist >= 99.95 || (dist >= 9.95 && km(dist).includes(",")) ? "long" : ""}><CountUp value={dist} format={(v) => km(Number(v.toFixed(1)))} ms={2700} run={run} /></b><small>km</small></p>
          <dl style={{ gridTemplateColumns: `repeat(${stats.length || 1}, 1fr)` }}>{stats.map(([label, v, f]) => <div key={label}><dt>{label}</dt><dd><CountUp value={v} format={f} ms={2700} run={run} /></dd></div>)}</dl>
          <div className="acts">{a.summary_polyline && <SaveAsPath run={a} />}<GpxButton id={a.id} /><Link className="r-btn white small" to={`/analysis/${a.id}`}><ChartColumn />Analisi</Link></div>
        </>
      ) : (
        <div className="title m-auto"><h1>{list.error ?? (list.data ? "Questa corsa non c'è più" : "Carico la corsa")}</h1></div>
      )}
    </div>
  );
}
