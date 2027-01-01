import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  PERIODS, SPORTS, addDays, buckets, distanceBins, inRange, periodRanges, rollingSpeed, startOfDay, totals, trainingLoad,
  type Period, type Sport,
} from "./aggregate";
import { ChartCard, ColumnChart, LineChart, Pills } from "./charts";
import {
  DASH, formatDay, formatDayYear, formatDuration, formatHours, formatKm, formatMonth, formatNumber, formatRate, rateFromSpeed,
} from "./format";
import { lightAt, useCount, useSeen } from "./motion";
import LinkChart, { type Question } from "./LinkChart";
import type { Measure } from "./link";
import SquadScene from "./SquadScene";
import Thumb from "./Thumb";
import type { ActivitySummary } from "./types";
import { useAnalysis } from "./useAnalysis";

type Metric = "distance" | "duration" | "elevation";
const METRICS: { id: Metric; label: string }[] = [
  { id: "distance", label: "Distanza" },
  { id: "duration", label: "Tempo" },
  { id: "elevation", label: "Dislivello" },
];
const PERIOD_TEXT: Record<Period, string> = {
  "4w": "Ultime 4 settimane", "13w": "Ultimi 3 mesi", "26w": "Ultimi 6 mesi", "52w": "Ultimo anno", all: "Da sempre",
};

const formatMetric = (metric: Metric, v: number) =>
  metric === "distance" ? formatKm(v) : metric === "duration" ? formatHours(v) : `${formatNumber(v)} m`;

const uscite = (n: number) => `${n} ${n === 1 ? "uscita" : "uscite"}`;

export default function TrendView({ activities }: { activities: ActivitySummary[] }) {
  const available = SPORTS.filter((s) => activities.some((a) => s.categories.includes(a.category)))
    // "Solo corsa" e "Solo trail" servono solo se ci sono entrambi
    .filter((s) => (s.id !== "run" && s.id !== "trail")
      || (["run", "trail"] as const).every((c) => activities.some((a) => a.category === c)));
  const [period, setPeriod] = useState<Period>("13w");
  const [sport, setSport] = useState<Sport | undefined>(available[0]?.id);

  const view = useMemo(() => {
    const today = startOfDay(new Date());
    const categories = SPORTS.find((s) => s.id === sport)?.categories ?? [];
    const all = activities.filter((a) => categories.includes(a.category));
    const { current, previous } = periodRanges(period, all, today);
    const list = inRange(all, current);
    const monthly = (current.end.getTime() - current.start.getTime()) / 86_400_000 > 371;
    const paced = list.filter((a) => a.distance_m >= 1000 && a.avg_speed_mps);
    return {
      list, current, monthly,
      now: totals(list),
      // Se lo storico comincia a metà del periodo precedente il confronto sarebbe falsato
      before: previous && all.length && new Date(all[0].date) < addDays(previous.start, 7)
        ? totals(inRange(all, previous)) : null,
      volume: buckets(list, current, monthly ? "month" : "week"),
      load: trainingLoad(all, current),
      paced: { points: paced, trend: rollingSpeed(all, paced) },
      bins: distanceBins(list),
    };
  }, [activities, period, sport]);

  const km = useCount(view.now.distance / 1000);
  const speed = sport === "ride";
  const { now, before } = view;
  const change = before?.distance ? Math.round((now.distance / before.distance - 1) * 100) : null;

  const [light] = useState(() => lightAt(new Date()));
  const beats = view.list.filter((a) => a.avg_hr && a.duration_s);
  const heart = beats.length
    ? beats.reduce((t, a) => t + a.avg_hr! * a.duration_s!, 0) / beats.reduce((t, a) => t + a.duration_s!, 0) : null;

  return (
    <>
      <header className="an-top">
        <h1>Il tuo andamento</h1>
        <Pills label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
        {available.length > 1 && sport && <Pills label="Sport" options={available} value={sport} onChange={setSport} />}
      </header>
      {view.list.length === 0 ? (
        <div className="an-card">
          <h2>Nessuna uscita in questo periodo</h2>
          <p className="an-mut">Scegli un periodo più lungo per ritrovare le tue corse.</p>
        </div>
      ) : (
        <div className="an-tiles">
          <section className="an-hero an-tile s7 an-overview" data-light={light}>
            <SquadScene light={light} count={3} />
            <div className="an-scrim" />
            <div className="an-lead">
              <p>{PERIOD_TEXT[period]}</p>
              <p className="an-huge" aria-label={formatKm(now.distance)}>
                <b>{formatNumber(km, now.distance >= 1e6 ? 0 : 1)}</b><small>km</small>
              </p>
              <p>
                In {uscite(now.count)}
                {change == null ? "." : change === 0 ? ", come nel periodo prima."
                  : `, il ${formatNumber(Math.abs(change))}% in ${change > 0 ? "più" : "meno"} del periodo prima.`}
              </p>
            </div>
          </section>
          <div className="an-kpis s5">
            <Fact label="Tempo" value={formatHours(now.duration)} delta={percent(now.duration, before?.duration)} />
            <Fact label="Dislivello" value={`${formatNumber(now.elevation)} m`} delta={percent(now.elevation, before?.elevation)} />
            <Fact
              label={speed ? "Velocità media" : "Passo medio"}
              value={formatRate(rateFromSpeed(now.speed, speed), speed)}
              delta={rateDelta(now.speed, before?.speed, speed)}
            />
            <Fact label="Cuore medio" value={heart == null ? DASH : `${formatNumber(heart)} bpm`} delta={heart == null ? "Apri una corsa per leggerlo" : `su ${uscite(beats.length)}`} />
          </div>
          <Volume view={view} />
          <Pace key={`${period}${sport}`} view={view} speed={speed} />
          <section className="an-card s7">
            <div className="an-head">
              <div><h2>Collega i dati</h2><p className="an-mut">Ogni punto è una corsa. Cliccalo per aprirla.</p></div>
            </div>
            <Links list={view.list} speed={speed} />
          </section>
          <Load view={view} />
          <Memorable list={view.list} speed={speed} />
          <Distances bins={view.bins} />
          <ActivityTable list={view.list} speed={speed} />
        </div>
      )}
    </>
  );
}

const QUESTIONS: Question[] = [
  { label: "Cuore e passo", x: "heart", y: "pace", color: "date" },
  { label: "Salita e passo", x: "climb", y: "pace", color: "heart" },
  { label: "Potenza e passo", x: "power", y: "pace", color: "climb" },
  { label: "Distanza e cuore", x: "distance", y: "heart", color: "pace" },
  { label: "Rendimento", x: "date", y: "beat", color: "distance" },
];

function Links({ list, speed }: { list: ActivitySummary[]; speed: boolean }) {
  const navigate = useNavigate();
  const measures = useMemo<Measure<ActivitySummary>[]>(() => [
    {
      id: "pace", label: speed ? "Velocità" : "Passo", get: (a) => rateFromSpeed(a.avg_speed_mps, speed), invert: !speed, time: !speed,
      format: (v) => formatRate(v, speed), axis: speed ? undefined : formatDuration,
      // La frase parla dei valori: nel passo un numero più alto vuol dire più lento
      more: speed ? "Quando vai più forte" : "Quando vai più piano", up: speed ? "vai più forte" : "vai più piano", down: speed ? "vai più piano" : "vai più forte",
    },
    { id: "heart", label: "Cuore", get: (a) => a.avg_hr, format: (v) => `${formatNumber(v)} bpm`, more: "Con più battiti", up: "il cuore sale", down: "il cuore scende" },
    { id: "power", label: "Potenza", get: (a) => a.avg_power, format: (v) => `${formatNumber(v)} W`, more: "Con più watt", up: "la potenza sale", down: "la potenza scende" },
    { id: "climb", label: "Salita al km", get: (a) => (a.elevation_gain_m == null || !a.distance_m ? null : (a.elevation_gain_m / a.distance_m) * 1000), format: (v) => `${formatNumber(v)} m/km`, more: "Con più salita", up: "trovi più salita", down: "trovi meno salita" },
    { id: "distance", label: "Distanza", get: (a) => a.distance_m, format: (v) => formatKm(v), axis: (v) => formatKm(v, 0), more: "Nelle corse più lunghe", up: "corri più a lungo", down: "corri meno a lungo" },
    { id: "cadence", label: "Cadenza", get: (a) => a.avg_cadence, format: (v) => `${formatNumber(v)} passi/min`, axis: (v) => formatNumber(v), more: "Con più passi al minuto", up: "la cadenza sale", down: "la cadenza scende" },
    { id: "beat", label: "Metri per battito", get: (a) => (a.avg_hr && a.avg_speed_mps ? (a.avg_speed_mps * 60) / a.avg_hr : null), format: (v) => `${formatNumber(v, 2)} m`, more: "Quando ogni battito rende di più", up: "ogni battito ti porta più lontano", down: "ogni battito ti porta meno lontano" },
    { id: "date", label: "Data", get: (a) => new Date(a.date).getTime(), format: (v) => formatDayYear(new Date(v)), axis: (v) => formatDay(new Date(v)), more: "Col passare del tempo", up: "le date sono più recenti", down: "le date sono più vecchie" },
  ], [speed]);
  return (
    <LinkChart
      rows={list} measures={measures} questions={QUESTIONS} what="corse"
      name={(a) => `${a.name}, ${formatDayYear(new Date(a.date))}`}
      onSelect={(a) => navigate(`/analysis/${a.id}`)}
      caution="Un legame non dice qual è la causa."
    />
  );
}

type View = {
  current: { start: Date; end: Date };
  monthly: boolean;
  volume: ReturnType<typeof buckets>;
  load: ReturnType<typeof trainingLoad>;
  paced: { points: ActivitySummary[]; trend: (number | null)[] };
};

function percent(now: number, before?: number) {
  if (!before) return null;
  const v = Math.round((now / before - 1) * 100);
  return v === 0 ? "come prima" : `${formatNumber(Math.abs(v))}% in ${v > 0 ? "più" : "meno"} di prima`;
}

function rateDelta(now: number | null, before: number | null | undefined, speed: boolean) {
  const a = rateFromSpeed(now, speed), b = rateFromSpeed(before, speed);
  if (a == null || b == null) return null;
  const diff = speed ? Math.round((a - b) * 10) / 10 : Math.round(b - a); // positivo = più veloce
  if (diff === 0) return "come prima";
  const size = speed ? `${formatNumber(Math.abs(diff), 1)} km/h` : `${Math.abs(diff)} s/km`;
  return `${size} più ${diff > 0 ? "veloce" : "lento"} di prima`;
}

function Fact({ label, value, delta }: { label: string; value: string; delta: string | null }) {
  return (
    <div>
      <span className="an-mut">{label}</span>
      <b className="an-num">{value}</b>
      {delta && <span className="an-mut">{delta}</span>}
    </div>
  );
}

function timeTicks({ start, end }: { start: Date; end: Date }) {
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  const count = 5;
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start.getTime() + ((i + 0.5) / count) * (end.getTime() - start.getTime()));
    return { value: d.getTime(), label: days > 200 ? formatMonth(d) : formatDay(d) };
  });
}

function Volume({ view }: { view: View }) {
  const [metric, setMetric] = useState<Metric>("distance");
  const rows = view.volume.map((b) => ({ ...b, value: totals(b.items)[metric] }));
  const name = (b: { start: Date }) => (view.monthly ? formatMonth(b.start) : `Settimana del ${formatDayYear(b.start)}`);
  const label = METRICS.find((m) => m.id === metric)!.label;
  const title = view.monthly ? "Mese per mese" : "Settimana per settimana";
  const unit = metric === "distance" ? "km" : metric === "duration" ? "h" : "m";
  return (
    <ChartCard
      className="an-card s7"
      title={title}
      action={<Pills className="small" label="Misura" options={METRICS} value={metric} onChange={setMetric} />}
      table={{
        headers: [view.monthly ? "Mese" : "Settimana", label, "Uscite"],
        rows: rows.map((b) => [name(b), formatMetric(metric, b.value), b.items.length]),
      }}
    >
      <ColumnChart
        key={`${metric}${rows.length}`} current
        label={`${label}, ${title.toLowerCase()}`}
        data={rows.map((b) => ({
          label: view.monthly ? formatMonth(b.start) : formatDay(b.start),
          value: metric === "distance" ? b.value / 1000 : metric === "duration" ? b.value / 3600 : b.value,
        }))}
        formatValue={(v) => formatNumber(v, metric === "duration" ? 1 : 0)}
        formatY={(v) => `${formatNumber(v, v % 1 ? 1 : 0)} ${unit}`}
        tooltip={(i) => (
          <>
            <b className="an-num">{formatMetric(metric, rows[i].value)}</b>
            <div>{name(rows[i])}</div>
            <div className="an-mut">{uscite(rows[i].items.length)}</div>
          </>
        )}
      />
    </ChartCard>
  );
}

const BEST_COLORS = ["linear-gradient(150deg,#1673bd,#2f8287)", "linear-gradient(150deg,#ff4b2b,#a3203f)", "linear-gradient(150deg,#c2476a,#4a2a63)"];

function Memorable({ list, speed }: { list: ActivitySummary[]; speed: boolean }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  const top = (items: ActivitySummary[], value: (a: ActivitySummary) => number) =>
    items.length ? items.reduce((a, b) => (value(b) > value(a) ? b : a)) : null;
  const longest = top(list, (a) => a.distance_m);
  // Sotto i 3 km vincerebbe sempre uno scatto o un riscaldamento
  const fastest = top(list.filter((a) => a.distance_m >= 3000 && a.avg_speed_mps), (a) => a.avg_speed_mps!);
  const steepest = top(list.filter((a) => (a.elevation_gain_m ?? 0) >= 50), (a) => a.elevation_gain_m!);
  const cards = [
    longest && { title: "La più lunga", value: formatKm(longest.distance_m), a: longest },
    fastest && { title: "La più veloce", value: formatRate(rateFromSpeed(fastest.avg_speed_mps, speed), speed), a: fastest },
    steepest && { title: "La più ripida", value: `${formatNumber(steepest.elevation_gain_m)} m`, a: steepest },
  ].filter((c) => c != null);
  const ids = [...new Set(cards.map((c) => c.a.id))].map((id) => `ids=${id}`).join("&");
  const { data: routes } = useAnalysis<Record<string, [number, number][]>>(`/routes?${ids}`);
  return (
    <section className="s12">
      <div ref={ref} className={`an-3 ${seen ? "in" : ""}`}>
        {cards.map((c, i) => (
          <Link key={c.title} className="an-best" style={{ background: BEST_COLORS[i] }} to={`/analysis/${c.a.id}`}>
            {routes?.[c.a.id] && <Thumb route={routes[c.a.id]} />}
            <p>{c.title}</p>
            <div><b className="an-num">{c.value}</b><p>{c.a.name}, {formatDay(new Date(c.a.date))}</p></div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Pace({ view, speed }: { view: View; speed: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const navigate = useNavigate();
  const { points, trend } = view.paced;
  const rates = points.map((a) => rateFromSpeed(a.avg_speed_mps, speed));
  const trendRates = trend.map((v) => rateFromSpeed(v, speed));
  const title = speed ? "La tua velocità" : "Il tuo passo";
  return (
    <ChartCard
      className="an-card dark s5"
      title={title}
      subtitle="Più in alto, più veloce. Clicca un punto per aprire l'uscita."
      table={{
        headers: ["Data", "Uscita", speed ? "Velocità" : "Passo", "Media 28 giorni"],
        rows: points.map((a, i) => [
          formatDayYear(new Date(a.date)), a.name, formatRate(rates[i], speed), formatRate(trendRates[i], speed),
        ]),
      }}
    >
      <div className="an-legend">
        <span><i className="an-key dot" style={{ background: "#8d8d99" }} />Ogni uscita</span>
        <span><i className="an-key" style={{ background: "linear-gradient(90deg,#ffe14d,#ff4b2b)" }} />Media di 28 giorni</span>
      </div>
      <div style={{ "--surface": "#101014" } as CSSProperties}>
        <LineChart
          label={title}
          xs={points.map((a) => new Date(a.date).getTime())}
          dots={{ ys: rates, color: "#8d8d99" }}
          lines={[{ ys: trendRates, color: "#ffe14d", to: "#ff4b2b" }]}
          xTicks={points.length > 1 ? timeTicks({
            start: new Date(points[0].date), end: new Date(points[points.length - 1].date),
          }) : []}
          formatY={speed ? (v) => formatNumber(v) : formatDuration}
          invert={!speed} time={!speed} height={260}
          hover={hover} onHover={setHover}
          onSelect={(i) => navigate(`/analysis/${points[i].id}`)}
          tooltip={(i) => (
            <>
              <b className="an-num">{formatRate(rates[i], speed)}</b>
              <div>{points[i].name}, {formatKm(points[i].distance_m)}</div>
              <div className="an-mut">{formatDayYear(new Date(points[i].date))}</div>
              <div className="an-mut">Media: {formatRate(trendRates[i], speed)}</div>
            </>
          )}
        />
      </div>
    </ChartCard>
  );
}

function Load({ view }: { view: View }) {
  const [hover, setHover] = useState<number | null>(null);
  const { load } = view;
  return (
    <ChartCard
      className="an-card s5"
      title="Quanto stai caricando"
      subtitle="Se gli ultimi 7 giorni volano sopra la media, rallenta."
      table={{
        headers: ["Giorno", "Ultimi 7 giorni", "Media a settimana"],
        rows: load.map((d) => [formatDayYear(d.day), `${formatNumber(d.acute, 1)} km`, d.chronic == null ? DASH : `${formatNumber(d.chronic, 1)} km`]),
      }}
    >
      <div className="an-legend">
        <span><i className="an-key" style={{ background: "#ff4b2b" }} />Ultimi 7 giorni</span>
        <span><i className="an-key" style={{ background: "#1673bd" }} />Media a settimana, su 28 giorni</span>
      </div>
      <LineChart
        key={load.length}
        label="Carico recente in km"
        xs={load.map((d) => d.day.getTime())}
        lines={[
          { ys: load.map((d) => d.acute), color: "#ff4b2b", area: true },
          { ys: load.map((d) => d.chronic), color: "#1673bd" },
        ]}
        xTicks={timeTicks(view.current)}
        formatY={(v) => `${formatNumber(v)} km`}
        zero height={430} hover={hover} onHover={setHover}
        tooltip={(i) => (
          <>
            <b className="an-num">{formatNumber(load[i].acute, 1)} km</b>
            <div>nei 7 giorni fino al {formatDay(load[i].day)}</div>
            <div className="an-mut">Media: {load[i].chronic == null ? DASH : `${formatNumber(load[i].chronic, 1)} km`}</div>
          </>
        )}
      />
    </ChartCard>
  );
}

function Distances({ bins }: { bins: { label: string; count: number }[] }) {
  return (
    <ChartCard
      className="an-card s4"
      title="Quanto vai lontano"
      table={{ headers: ["Km", "Uscite"], rows: bins.map((b) => [b.label, b.count]) }}
    >
      <ColumnChart
        key={bins.map((b) => b.count).join()}
        label="Uscite per fascia di distanza" height={250}
        data={bins.map((b) => ({ label: `${b.label} km`, value: b.count }))}
        formatValue={(v) => formatNumber(v)}
        formatY={(v) => (v % 1 ? "" : formatNumber(v))}
        tooltip={(i) => <><b className="an-num">{uscite(bins[i].count)}</b><div>{bins[i].label} km</div></>}
      />
    </ChartCard>
  );
}

type SortKey = "date" | "distance_m" | "duration_s" | "avg_speed_mps" | "elevation_gain_m" | "avg_hr";
const FIRST_ROWS = 6;

function ActivityTable({ list, speed }: { list: ActivitySummary[]; speed: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const [all, setAll] = useState(false);
  const columns: { key: SortKey; label: string }[] = [
    { key: "date", label: "Data" },
    { key: "distance_m", label: "Distanza" },
    { key: "duration_s", label: "Tempo" },
    { key: "avg_speed_mps", label: speed ? "Velocità" : "Passo" },
    { key: "elevation_gain_m", label: "Dislivello" },
    ...(list.some((a) => a.avg_hr) ? [{ key: "avg_hr" as const, label: "Cuore" }] : []),
  ];
  const rows = [...list].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // i mancanti in fondo
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.desc ? -1 : 1);
  });
  const cell = (a: ActivitySummary, key: SortKey): ReactNode => {
    switch (key) {
      case "date": return formatDayYear(new Date(a.date));
      case "distance_m": return <span className="an-num">{formatKm(a.distance_m)}</span>;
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
    <section className="an-card s8">
      <div className="an-head"><h2>Le uscite, numero per numero</h2></div>
      <div className="an-scroll">
        <table className="an-table an-rows">
          <thead><tr>{header(columns[0])}<th className="left">Uscita</th>{columns.slice(1).map(header)}</tr></thead>
          <tbody>
            {(all ? rows : rows.slice(0, FIRST_ROWS)).map((a) => (
              <tr key={a.id}>
                <td>{cell(a, "date")}</td>
                <td className="left name"><Link to={`/analysis/${a.id}`}>{a.name}</Link></td>
                {columns.slice(1).map((c) => <td key={c.key}>{cell(a, c.key)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > FIRST_ROWS && (
        <button className="an-text" style={{ marginTop: 16 }} onClick={() => setAll(!all)}>
          {all ? "Mostra solo le prime" : `Mostra tutte e ${rows.length}`}
        </button>
      )}
    </section>
  );
}
