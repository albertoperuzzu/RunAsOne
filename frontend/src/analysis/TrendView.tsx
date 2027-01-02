import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  PERIODS, SPORTS, addDays, buckets, distanceBins, inRange, periodRanges, rollingSpeed, startOfDay, totals, trainingLoad,
  type Period, type Sport,
} from "./aggregate";
import { COLORS, Header, Kpis, Section, Tile } from "./ui";
import { ChartCard, ColumnChart, LineChart, Pills } from "./charts";
import {
  DASH, formatDay, formatDayYear, formatDuration, formatHours, formatKm, formatMonth, formatNumber, formatRate, rateFromSpeed,
} from "./format";
import { lightAt, useCount, useSeen } from "./motion";
import FitnessCard from "./FitnessCard";
import LinkChart, { type Question } from "./LinkChart";
import type { Measure } from "./link";
import SquadScene from "./SquadScene";
import Thumb from "./Thumb";
import RecordsCard from "./RecordsCard";
import ZonesCard from "./ZonesCard";
import ThresholdTile from "./ThresholdTile";
import type { ActivitySummary } from "./types";
import { useAnalysis } from "./useAnalysis";

type Metric = "distance" | "duration" | "elevation" | "load";
const METRICS: { id: Metric; label: string }[] = [
  { id: "distance", label: "Distanza" },
  { id: "duration", label: "Tempo" },
  { id: "elevation", label: "Dislivello" },
  { id: "load", label: "Punteggio" },
];
const PERIOD_TEXT: Record<Period, string> = {
  "4w": "Ultime 4 settimane", "13w": "Ultimi 3 mesi", "26w": "Ultimi 6 mesi", "52w": "Ultimo anno", all: "Da sempre",
};

const formatMetric = (metric: Metric, v: number) =>
  metric === "distance" ? formatKm(v) : metric === "duration" ? formatHours(v) : metric === "load" ? `${formatNumber(v)} punti` : `${formatNumber(v)} m`;

const uscite = (n: number) => `${n} ${n === 1 ? "uscita" : "uscite"}`;

export default function TrendView({ activities, onThreshold }: { activities: ActivitySummary[]; onThreshold: () => void }) {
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
    // Se lo storico comincia a metà del periodo precedente il confronto sarebbe falsato
    const beforeList = previous && all.length && new Date(all[0].date) < addDays(previous.start, 7) ? inRange(all, previous) : null;
    return {
      list, all, beforeList, current, monthly,
      now: totals(list),
      before: beforeList && totals(beforeList),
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

  const tabs = view.list.length ? [
    { id: "sintesi", label: "Sintesi" }, { id: "allenamento", label: "Allenamento" }, { id: "ritmo", label: "Ritmo e distanze" },
    { id: "legami", label: "Collega i dati" }, { id: "archivio", label: "Record e archivio" },
  ] : [];
  return (
    <>
      <Header title="Andamento" tabs={tabs}>
        <div className="an-filters">
          <Pills label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
          {available.length > 1 && sport && <Pills label="Sport" options={available} value={sport} onChange={setSport} />}
        </div>
      </Header>
      {view.list.length === 0 ? (
        <Tile title="Nessuna uscita in questo periodo"><p className="an-mut">Scegli un periodo più lungo per ritrovare le tue corse.</p></Tile>
      ) : (
        <>
          <Section id="sintesi" title="Sintesi">
            <div className="an-hero an-overview s7" data-light={light}>
              <SquadScene light={light} count={3} />
              <div className="an-scrim" />
              <p className="an-huge" aria-label={formatKm(now.distance)}>
                <b>{formatNumber(km, now.distance >= 1e6 ? 0 : 1)}</b><small>km</small>
              </p>
              <p><b>{PERIOD_TEXT[period]}</b><br />{uscite(now.count)}{change == null ? "" : change === 0 ? ", come prima" : `, ${formatNumber(Math.abs(change))}% in ${change > 0 ? "più" : "meno"} di prima`}</p>
            </div>
            <Kpis className="s5" items={[
              { label: "Tempo", color: COLORS.time, value: formatHours(now.duration), note: percent(now.duration, before?.duration) },
              { label: "Dislivello", color: COLORS.climb, value: `${formatNumber(now.elevation)} m`, note: percent(now.elevation, before?.elevation) },
              {
                label: speed ? "Velocità media" : "Passo medio", color: COLORS.pace,
                value: formatRate(rateFromSpeed(now.speed, speed), speed), note: rateDelta(now.speed, before?.speed, speed),
              },
              { label: "Cuore medio", color: COLORS.heart, value: heart == null ? DASH : `${formatNumber(heart)} bpm`, note: heart == null ? "Apri una corsa per leggerlo" : `su ${uscite(beats.length)}` },
            ]} />
          </Section>
          <Section id="allenamento" title="Allenamento">
            <Volume view={view} />
            <Load view={view} />
            <FitnessCard activities={activities} range={view.current} xTicks={timeTicks(view.current)} />
            <ZonesCard key={thresholdKey(activities)} list={view.list} buckets={view.volume} monthly={view.monthly} />
            <ThresholdTile onSaved={onThreshold} />
          </Section>
          <Section id="ritmo" title="Ritmo e distanze">
            <Pace key={`${period}${sport}`} view={view} speed={speed} />
            <Distances bins={view.bins} />
          </Section>
          <Section id="legami" title="Collega i dati">
            <Tile title="Cosa influenza cosa" subtitle="Ogni punto è una corsa, cliccalo per aprirla"><Links list={view.list} speed={speed} /></Tile>
          </Section>
          <Section id="archivio" title="Record e archivio">
            <RecordsCard list={view.list} before={view.beforeList} all={view.all} timeTicks={timeTicks} />
            <Memorable list={view.list} speed={speed} />
            <ActivityTable list={view.list} speed={speed} />
          </Section>
        </>
      )}
    </>
  );
}

/** Cambia quando cambia la soglia: le zone vanno rilette. */
const thresholdKey = (list: ActivitySummary[]) => [...new Set(list.map((a) => a.load && `${a.load.method}${a.load.threshold}`))].join();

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
      id: "pace", color: COLORS.pace, label: speed ? "Velocità" : "Passo", get: (a) => rateFromSpeed(a.avg_speed_mps, speed), invert: !speed, time: !speed,
      format: (v) => formatRate(v, speed), axis: speed ? undefined : formatDuration,
      // La frase parla dei valori: nel passo un numero più alto vuol dire più lento
      more: speed ? "Quando vai più forte" : "Quando vai più piano", up: speed ? "vai più forte" : "vai più piano", down: speed ? "vai più piano" : "vai più forte",
    },
    { id: "heart", color: COLORS.heart, label: "Cuore", get: (a) => a.avg_hr, format: (v) => `${formatNumber(v)} bpm`, more: "Con più battiti", up: "il cuore sale", down: "il cuore scende" },
    { id: "power", color: COLORS.power, label: "Potenza", get: (a) => a.avg_power, format: (v) => `${formatNumber(v)} W`, more: "Con più watt", up: "la potenza sale", down: "la potenza scende" },
    { id: "climb", color: COLORS.climb, label: "Salita al km", get: (a) => (a.elevation_gain_m == null || !a.distance_m ? null : (a.elevation_gain_m / a.distance_m) * 1000), format: (v) => `${formatNumber(v)} m/km`, more: "Con più salita", up: "trovi più salita", down: "trovi meno salita" },
    { id: "distance", color: COLORS.distance, label: "Distanza", get: (a) => a.distance_m, format: (v) => formatKm(v), axis: (v) => formatKm(v, 0), more: "Nelle corse più lunghe", up: "corri più a lungo", down: "corri meno a lungo" },
    { id: "cadence", color: COLORS.cadence, label: "Cadenza", get: (a) => a.avg_cadence, format: (v) => `${formatNumber(v)} passi/min`, axis: (v) => formatNumber(v), more: "Con più passi al minuto", up: "la cadenza sale", down: "la cadenza scende" },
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
  return `${size} più ${diff > 0 ? "veloce" : "lento"}`;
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
  const title = view.monthly ? "Ogni mese" : "Ogni settimana";
  const unit = metric === "distance" ? "km" : metric === "duration" ? "h" : metric === "load" ? "" : "m";
  return (
    <ChartCard
      className="s7"
      title={title}
      action={<Pills className="soft" label="Misura" options={METRICS} value={metric} onChange={setMetric} />}
      table={{
        headers: [view.monthly ? "Mese" : "Settimana", label, "Uscite"],
        rows: rows.map((b) => [name(b), formatMetric(metric, b.value), b.items.length]),
      }}
    >
      <ColumnChart
        key={`${metric}${rows.length}`} current
        color={metric === "distance" ? COLORS.distance : metric === "duration" ? COLORS.time : metric === "load" ? COLORS.load : COLORS.climb}
        label={`${label}, ${title.toLowerCase()}`}
        data={rows.map((b) => ({
          label: view.monthly ? formatMonth(b.start) : formatDay(b.start),
          value: metric === "distance" ? b.value / 1000 : metric === "duration" ? b.value / 3600 : b.value,
        }))}
        formatY={(v) => `${formatNumber(v, v % 1 ? 1 : 0)} ${unit}`.trim()}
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

function Memorable({ list, speed }: { list: ActivitySummary[]; speed: boolean }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  const top = (items: ActivitySummary[], value: (a: ActivitySummary) => number) =>
    items.length ? items.reduce((a, b) => (value(b) > value(a) ? b : a)) : null;
  const longest = top(list, (a) => a.distance_m);
  // Sotto i 3 km vincerebbe sempre uno scatto o un riscaldamento
  const fastest = top(list.filter((a) => a.distance_m >= 3000 && a.avg_speed_mps), (a) => a.avg_speed_mps!);
  const steepest = top(list.filter((a) => (a.elevation_gain_m ?? 0) >= 50), (a) => a.elevation_gain_m!);
  const cards = [
    longest && { title: "La più lunga", value: formatKm(longest.distance_m), a: longest, color: COLORS.distance },
    fastest && { title: "La più veloce", value: formatRate(rateFromSpeed(fastest.avg_speed_mps, speed), speed), a: fastest, color: COLORS.pace },
    steepest && { title: "La più ripida", value: `${formatNumber(steepest.elevation_gain_m)} m`, a: steepest, color: COLORS.climb },
  ].filter((c) => c != null);
  const ids = [...new Set(cards.map((c) => c.a.id))].map((id) => `ids=${id}`).join("&");
  const { data: routes } = useAnalysis<Record<string, [number, number][]>>(`/routes?${ids}`);
  return (
    <div ref={ref} className={`an-records ${seen ? "in" : ""}`}>
      {cards.map((c) => (
        <Link key={c.title} className="an-card an-record" to={`/analysis/${c.a.id}`} style={{ "--c": c.color } as CSSProperties}>
          <div>
            <h3>{c.title}</h3>
            <b className="an-num">{c.value}</b>
            <p className="an-mut">{c.a.name}, {formatDay(new Date(c.a.date))}</p>
          </div>
          {routes?.[c.a.id] && <Thumb route={routes[c.a.id]} />}
        </Link>
      ))}
    </div>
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
      className="s8"
      title={title}
      subtitle="Più in alto, più veloce. Clicca un punto per aprire la corsa"
      table={{
        headers: ["Data", "Uscita", speed ? "Velocità" : "Passo", "Media 28 giorni"],
        rows: points.map((a, i) => [
          formatDayYear(new Date(a.date)), a.name, formatRate(rates[i], speed), formatRate(trendRates[i], speed),
        ]),
      }}
    >
      <div className="an-legend">
        <span><i className="an-key dot" style={{ background: "#b4b4c0" }} />Ogni uscita</span>
        <span><i className="an-key" style={{ background: COLORS.pace }} />Media di 28 giorni</span>
      </div>
      <LineChart
          label={title}
          xs={points.map((a) => new Date(a.date).getTime())}
          dots={{ ys: rates, color: "#b4b4c0" }}
          lines={[{ ys: trendRates, color: COLORS.pace }]}
          xTicks={points.length > 1 ? timeTicks({
            start: new Date(points[0].date), end: new Date(points[points.length - 1].date),
          }) : []}
          formatY={speed ? (v) => formatNumber(v) : formatDuration}
          invert={!speed} time={!speed} height={236}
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
    </ChartCard>
  );
}

function Load({ view }: { view: View }) {
  const [hover, setHover] = useState<number | null>(null);
  const { load } = view;
  return (
    <ChartCard
      className="s5"
      title="Quanto stai caricando"
      subtitle="Se superi di molto la media, rallenta"
      table={{
        headers: ["Giorno", "Ultimi 7 giorni", "Media a settimana"],
        rows: load.map((d) => [formatDayYear(d.day), `${formatNumber(d.acute, 1)} km`, d.chronic == null ? DASH : `${formatNumber(d.chronic, 1)} km`]),
      }}
    >
      <div className="an-legend">
        <span><i className="an-key" style={{ background: COLORS.distance }} />Ultimi 7 giorni</span>
        <span><i className="an-key" style={{ background: COLORS.time }} />Media a settimana</span>
      </div>
      <LineChart
        key={load.length}
        label="Carico recente in km"
        xs={load.map((d) => d.day.getTime())}
        lines={[
          { ys: load.map((d) => d.acute), color: COLORS.distance, area: true },
          { ys: load.map((d) => d.chronic), color: COLORS.time },
        ]}
        xTicks={timeTicks(view.current)}
        formatY={(v) => `${formatNumber(v)} km`}
        zero height={230} hover={hover} onHover={setHover}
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
      className="s4"
      title="Quanto vai lontano" subtitle="Uscite per distanza, in km"
      table={{ headers: ["Km", "Uscite"], rows: bins.map((b) => [b.label, b.count]) }}
    >
      <ColumnChart
        key={bins.map((b) => b.count).join()}
        label="Uscite per fascia di distanza" height={266} color={COLORS.distance}
        data={bins.map((b) => ({ label: b.label, value: b.count }))}
        formatY={(v) => (v % 1 ? "" : formatNumber(v))}
        tooltip={(i) => <><b className="an-num">{uscite(bins[i].count)}</b><div>{bins[i].label} km</div></>}
      />
    </ChartCard>
  );
}

type SortKey = "load" | "date" | "distance_m" | "duration_s" | "avg_speed_mps" | "elevation_gain_m" | "avg_hr" | "avg_power" | "avg_cadence";
const FIRST_ROWS = 10;

function ActivityTable({ list, speed }: { list: ActivitySummary[]; speed: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const [all, setAll] = useState(false);
  const columns: { key: SortKey; label: string }[] = [
    { key: "date", label: "Data" },
    { key: "distance_m", label: "Distanza" },
    { key: "duration_s", label: "Tempo" },
    { key: "avg_speed_mps", label: speed ? "Velocità" : "Passo" },
    { key: "elevation_gain_m", label: "Dislivello" },
    ...(list.some((a) => a.load) ? [{ key: "load" as const, label: "Punteggio" }] : []),
    ...(list.some((a) => a.avg_hr) ? [{ key: "avg_hr" as const, label: "Cuore" }] : []),
    ...(list.some((a) => a.avg_power) ? [{ key: "avg_power" as const, label: "Potenza" }] : []),
    ...(list.some((a) => a.avg_cadence) ? [{ key: "avg_cadence" as const, label: "Cadenza" }] : []),
  ];
  const rows = [...list].sort((a, b) => {
    const pick = (r: ActivitySummary) => (sort.key === "load" ? r.load?.score ?? null : r[sort.key]);
    const x = pick(a), y = pick(b);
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
      case "avg_power": return a.avg_power == null ? DASH : `${formatNumber(a.avg_power)} W`;
      case "load": return <span className="an-num">{formatNumber(a.load?.score)}</span>;
      case "avg_cadence": return formatNumber(a.avg_cadence);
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
    <Tile title="Tutte le uscite" subtitle={`${rows.length} nel periodo scelto`}>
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
        <button className="an-more" onClick={() => setAll(!all)}>
          {all ? "Mostra solo le prime" : `Mostra tutte e ${rows.length}`}
        </button>
      )}
    </Tile>
  );
}
