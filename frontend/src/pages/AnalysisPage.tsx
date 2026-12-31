import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import {
  PERIODS, SPORTS, addDays, buckets, distanceBins, inRange, periodRanges, rollingSpeed, startOfDay, totals, trainingLoad,
  type Period, type Sport,
} from "../analysis/aggregate";
import { ChartCard, ColumnChart, LineChart, Segmented } from "../analysis/charts";
import {
  DASH, formatDay, formatDayYear, formatDuration, formatHours, formatKm, formatMonth, formatNumber, formatRate, rateFromSpeed,
} from "../analysis/format";
import type { ActivitySummary } from "../analysis/types";
import { useAnalysis } from "../analysis/useAnalysis";
import "../analysis/analysis.css";

type Metric = "distance" | "duration" | "elevation";
const METRICS: { id: Metric; label: string }[] = [
  { id: "distance", label: "Distanza" },
  { id: "duration", label: "Tempo" },
  { id: "elevation", label: "Dislivello" },
];

const formatMetric = (metric: Metric, v: number) =>
  metric === "distance" ? formatKm(v) : metric === "duration" ? formatHours(v) : `${formatNumber(v)} m`;

export default function AnalysisPage() {
  const { data, error, loading, retry } = useAnalysis<ActivitySummary[]>("/activities");

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="an-root">
        <header className="an-header">
          <h1 className="an-title">Analisi</h1>
          <p className="an-muted">Come stanno andando i tuoi allenamenti.</p>
        </header>
        {loading && <p className="an-muted">Caricamento...</p>}
        {error && (
          <div className="an-card">
            <p>{error}</p>
            <button className="an-text-btn" onClick={retry}>Riprova</button>
          </div>
        )}
        {data && (data.length ? <Dashboard activities={data} /> : (
          <div className="an-card">
            <p>Non ci sono ancora attività da analizzare.</p>
            <Link className="an-link" to="/activities">Importa le attività</Link>
          </div>
        ))}
      </main>
    </div>
  );
}

function Dashboard({ activities }: { activities: ActivitySummary[] }) {
  const available = SPORTS.filter((s) => activities.some((a) => s.categories.includes(a.category)))
    // "Solo corsa" e "Solo trail" servono solo se ci sono entrambi
    .filter((s) => (s.id !== "run" && s.id !== "trail")
      || (["run", "trail"] as const).every((c) => activities.some((a) => a.category === c)));
  const [period, setPeriod] = useState<Period>("13w");
  const [sport, setSport] = useState<Sport | undefined>(available[0]?.id);
  const [metric, setMetric] = useState<Metric>("distance");

  const view = useMemo(() => {
    const today = startOfDay(new Date());
    const categories = SPORTS.find((s) => s.id === sport)?.categories ?? [];
    const all = activities.filter((a) => categories.includes(a.category));
    const { current, previous } = periodRanges(period, all, today);
    const list = inRange(all, current);
    const monthly = (current.end.getTime() - current.start.getTime()) / 86_400_000 > 371;
    return {
      list, current, monthly,
      now: totals(list),
      // Se lo storico comincia a metà del periodo precedente il confronto sarebbe falsato
      before: previous && all.length && new Date(all[0].date) < addDays(previous.start, 7)
        ? totals(inRange(all, previous)) : null,
      volume: buckets(list, current, monthly ? "month" : "week"),
      load: trainingLoad(all, current),
      paced: ((points) => ({ points, trend: rollingSpeed(all, points) }))(
        list.filter((a) => a.distance_m >= 1000 && a.avg_speed_mps)),
      bins: distanceBins(list),
    };
  }, [activities, period, sport]);

  if (!sport) return <div className="an-card">Non ci sono attività di corsa, trail, escursionismo o bici.</div>;
  const speed = sport === "ride";
  const { now, before } = view;

  return (
    <>
      <div className="an-filters">
        <Segmented label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
        {available.length > 1 && <Segmented label="Sport" options={available} value={sport} onChange={setSport} />}
        <Segmented label="Misura del volume" options={METRICS} value={metric} onChange={setMetric} />
      </div>

      <div className="an-tiles">
        <Tile label="Distanza" value={formatKm(now.distance)} delta={percent(now.distance, before?.distance)} />
        <Tile label="Tempo" value={formatHours(now.duration)} delta={percent(now.duration, before?.duration)} />
        <Tile label="Dislivello" value={`${formatNumber(now.elevation)} m`} delta={percent(now.elevation, before?.elevation)} />
        <Tile label="Attività" value={String(now.count)} delta={before && signed(now.count - before.count, String)} />
        <Tile
          label={speed ? "Velocità media" : "Ritmo medio"}
          value={formatRate(rateFromSpeed(now.speed, speed), speed)}
          delta={rateDelta(now.speed, before?.speed, speed)}
        />
      </div>

      {view.list.length === 0 ? (
        <div className="an-card">Nessuna attività in questo periodo. Prova ad allargarlo.</div>
      ) : (
        <div className="an-grid an-cols-2">
          <Volume view={view} metric={metric} />
          <Pace view={view} speed={speed} />
          <Load view={view} />
          <Distances bins={view.bins} />
          <ActivityTable list={view.list} speed={speed} />
        </div>
      )}
    </>
  );
}

type View = {
  current: { start: Date; end: Date };
  monthly: boolean;
  volume: ReturnType<typeof buckets>;
  load: ReturnType<typeof trainingLoad>;
  paced: { points: ActivitySummary[]; trend: (number | null)[] };
};

const signed = (v: number, format: (abs: number) => string) =>
  v === 0 ? "invariato" : `${v > 0 ? "+" : "−"}${format(Math.abs(v))}`;

const percent = (now: number, before?: number) =>
  before ? signed(Math.round((now / before - 1) * 100), (v) => `${formatNumber(v)}%`) : null;

function rateDelta(now: number | null, before: number | null | undefined, speed: boolean) {
  const a = rateFromSpeed(now, speed), b = rateFromSpeed(before, speed);
  if (a == null || b == null) return null;
  if (speed) return signed(Math.round((a - b) * 10) / 10, (v) => `${formatNumber(v, 1)} km/h`);
  const diff = Math.round(a - b);
  return diff === 0 ? "invariato" : `${formatDuration(Math.abs(diff))} /km più ${diff < 0 ? "veloce" : "lento"}`;
}

function Tile({ label, value, delta }: { label: string; value: string; delta: string | null }) {
  return (
    <div className="an-card">
      <p className="an-muted">{label}</p>
      <p className="an-tile-value">{value}</p>
      <p className="an-muted">{delta ? `${delta} rispetto a prima` : "Nessun confronto"}</p>
    </div>
  );
}

function timeTicks({ start, end }: { start: Date; end: Date }) {
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  const count = 6;
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start.getTime() + ((i + 0.5) / count) * (end.getTime() - start.getTime()));
    return { value: d.getTime(), label: days > 200 ? formatMonth(d) : formatDay(d) };
  });
}

function Volume({ view, metric }: { view: View; metric: Metric }) {
  const rows = view.volume.map((b) => ({ ...b, value: totals(b.items)[metric] }));
  const name = (b: { start: Date }) =>
    view.monthly ? formatMonth(b.start) : `Settimana del ${formatDayYear(b.start)}`;
  const label = METRICS.find((m) => m.id === metric)!.label;
  const title = `${label} per ${view.monthly ? "mese" : "settimana"}`;
  return (
    <ChartCard
      title={title}
      table={{
        headers: [view.monthly ? "Mese" : "Settimana", label, "Attività"],
        rows: rows.map((b) => [name(b), formatMetric(metric, b.value), b.items.length]),
      }}
    >
      <ColumnChart
        label={title}
        data={rows.map((b) => ({
          label: view.monthly ? formatMonth(b.start) : formatDay(b.start),
          value: metric === "distance" ? b.value / 1000 : metric === "duration" ? b.value / 3600 : b.value,
        }))}
        formatY={(v) => `${formatNumber(v, v % 1 ? 1 : 0)} ${metric === "distance" ? "km" : metric === "duration" ? "h" : "m"}`}
        tooltip={(i) => (
          <>
            <b>{formatMetric(metric, rows[i].value)}</b>
            <div className="an-muted">{name(rows[i])}</div>
            <div className="an-muted">{rows[i].items.length} attività</div>
          </>
        )}
      />
    </ChartCard>
  );
}

function Pace({ view, speed }: { view: View; speed: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const navigate = useNavigate();
  const { points, trend } = view.paced;
  const rates = points.map((a) => rateFromSpeed(a.avg_speed_mps, speed));
  const trendRates = trend.map((v) => rateFromSpeed(v, speed));
  const title = speed ? "Velocità nel tempo" : "Ritmo nel tempo";
  return (
    <ChartCard
      title={title}
      subtitle="Più in alto è più veloce. Clicca un punto per aprire l'attività."
      table={{
        headers: ["Data", "Attività", speed ? "Velocità" : "Ritmo", "Media 28 giorni"],
        rows: points.map((a, i) => [
          formatDayYear(new Date(a.date)), a.name, formatRate(rates[i], speed), formatRate(trendRates[i], speed),
        ]),
      }}
    >
      <div className="an-legend">
        <span><i className="an-key an-key-dot" style={{ background: "var(--an-3)" }} />Singola attività</span>
        <span><i className="an-key" style={{ background: "var(--an-1)" }} />Media 28 giorni</span>
      </div>
      <LineChart
        label={title}
        xs={points.map((a) => new Date(a.date).getTime())}
        dots={{ ys: rates, color: "var(--an-3)" }}
        lines={[{ ys: trendRates, color: "var(--an-1)" }]}
        xTicks={points.length > 1 ? timeTicks({
          start: new Date(points[0].date), end: new Date(points[points.length - 1].date),
        }) : []}
        formatY={speed ? (v) => formatNumber(v) : formatDuration}
        invert={!speed} time={!speed} height={216}
        hover={hover} onHover={setHover}
        onSelect={(i) => navigate(`/analysis/${points[i].id}`)}
        tooltip={(i) => (
          <>
            <b>{formatRate(rates[i], speed)}</b> <span className="an-muted">{formatKm(points[i].distance_m)}</span>
            <div>{points[i].name}</div>
            <div className="an-muted">{formatDayYear(new Date(points[i].date))}</div>
            <div className="an-muted">Media 28 giorni: {formatRate(trendRates[i], speed)}</div>
          </>
        )}
      />
    </ChartCard>
  );
}

function Load({ view }: { view: View }) {
  const [hover, setHover] = useState<number | null>(null);
  const { load } = view;
  return (
    <ChartCard
      title="Carico recente"
      subtitle="Se gli ultimi 7 giorni salgono molto sopra la media, stai aumentando in fretta."
      table={{
        headers: ["Giorno", "Ultimi 7 giorni", "Media settimanale su 28"],
        rows: load.map((d) => [formatDayYear(d.day), `${formatNumber(d.acute, 1)} km`, d.chronic == null ? DASH : `${formatNumber(d.chronic, 1)} km`]),
      }}
    >
      <div className="an-legend">
        <span><i className="an-key" style={{ background: "var(--an-2)" }} />Ultimi 7 giorni</span>
        <span><i className="an-key" style={{ background: "var(--an-1)" }} />Media settimanale su 28 giorni</span>
      </div>
      <LineChart
        label="Carico recente in km"
        xs={load.map((d) => d.day.getTime())}
        lines={[
          { ys: load.map((d) => d.acute), color: "var(--an-2)" },
          { ys: load.map((d) => d.chronic), color: "var(--an-1)" },
        ]}
        xTicks={timeTicks(view.current)}
        formatY={(v) => `${formatNumber(v)} km`}
        zero height={216} hover={hover} onHover={setHover}
        tooltip={(i) => (
          <>
            <div className="an-muted">{formatDayYear(load[i].day)}</div>
            <div><i className="an-key" style={{ background: "var(--an-2)" }} /><b>{formatNumber(load[i].acute, 1)} km</b> 7 giorni</div>
            <div><i className="an-key" style={{ background: "var(--an-1)" }} /><b>{load[i].chronic == null ? DASH : `${formatNumber(load[i].chronic, 1)} km`}</b> media</div>
          </>
        )}
      />
    </ChartCard>
  );
}

function Distances({ bins }: { bins: { label: string; count: number }[] }) {
  return (
    <ChartCard
      title="Quanto sono lunghe le tue uscite"
      subtitle="Numero di attività per fascia di chilometri."
      table={{ headers: ["Km", "Attività"], rows: bins.map((b) => [b.label, b.count]) }}
    >
      <ColumnChart
        label="Attività per fascia di distanza"
        data={bins.map((b) => ({ label: `${b.label} km`, value: b.count }))}
        // niente tacche a metà: si contano attività intere
        formatY={(v) => (v % 1 ? "" : formatNumber(v))}
        tooltip={(i) => <><b>{bins[i].count} attività</b><div className="an-muted">{bins[i].label} km</div></>}
      />
    </ChartCard>
  );
}

type SortKey = "date" | "distance_m" | "duration_s" | "avg_speed_mps" | "elevation_gain_m" | "avg_hr";

function ActivityTable({ list, speed }: { list: ActivitySummary[]; speed: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const columns: { key: SortKey; label: string }[] = [
    { key: "date", label: "Data" },
    { key: "distance_m", label: "Distanza" },
    { key: "duration_s", label: "Tempo" },
    { key: "avg_speed_mps", label: speed ? "Velocità" : "Ritmo" },
    { key: "elevation_gain_m", label: "Dislivello" },
    ...(list.some((a) => a.avg_hr) ? [{ key: "avg_hr" as const, label: "FC media" }] : []),
  ];
  const rows = [...list].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // i mancanti in fondo
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.desc ? -1 : 1);
  });
  const cell = (a: ActivitySummary, key: SortKey) => {
    switch (key) {
      case "date": return formatDayYear(new Date(a.date));
      case "distance_m": return formatKm(a.distance_m, 2);
      case "duration_s": return formatDuration(a.duration_s);
      case "avg_speed_mps": return formatRate(rateFromSpeed(a.avg_speed_mps, speed), speed);
      case "elevation_gain_m": return a.elevation_gain_m == null ? DASH : `${formatNumber(a.elevation_gain_m)} m`;
      case "avg_hr": return a.avg_hr == null ? DASH : `${formatNumber(a.avg_hr)} bpm`;
    }
  };
  const header = (c: { key: SortKey; label: string }) => (
    <th key={c.key} aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}>
      <button onClick={() => setSort({ key: c.key, desc: sort.key === c.key ? !sort.desc : true })}>
        {c.label}{sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
  return (
    <section className="an-card an-span-2">
      <div className="an-card-head"><h2>Attività del periodo</h2></div>
      <div className="an-scroll">
        <table className="an-table">
          <thead><tr>{header(columns[0])}<th className="an-left">Nome</th>{columns.slice(1).map(header)}</tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>{cell(a, "date")}</td>
                <td className="an-left an-name"><Link className="an-link" to={`/analysis/${a.id}`}>{a.name}</Link></td>
                {columns.slice(1).map((c) => <td key={c.key}>{cell(a, c.key)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
