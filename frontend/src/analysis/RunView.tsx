import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import polyline from "@mapbox/polyline";
import { ArrowUpRight, ChevronLeft, ChevronRight, Footprints, Gauge, HeartPulse, Mountain, RotateCcw, Trophy, Zap } from "lucide-react";
import RouteMap, { type LatLng } from "./RouteMap";
import RouteRelief, { type ReliefPoint } from "./RouteRelief";
import { HR_ZONES, niceTicks, smooth, timeInZones } from "./aggregate";
import { ColumnChart, LineChart, Pills, type Line } from "./charts";
import {
  DASH, formatDuration, formatFullDate, formatKm, formatNumber, formatRate, rateFromSpeed, usesSpeed,
} from "./format";
import LinkChart, { type Question } from "./LinkChart";
import type { Measure } from "./link";
import { lightAt, useCount, useSeen } from "./motion";
import type { ActivityDetail, ActivitySummary, BestEffort, Note, Power, Series, Split, Streams, Terrain } from "./types";
import { useAnalysis } from "./useAnalysis";

type Span = [number, number]; // metri dall'inizio

export default function RunView({ id, activities }: { id: number; activities: ActivitySummary[] }) {
  const { data, error, retry } = useAnalysis<ActivityDetail>(`/activities/${id}`);
  const summary = data?.activity ?? activities.find((a) => a.id === id);
  const index = activities.findIndex((a) => a.id === id);
  const step = (i: number, label: string, icon: ReactNode) => (activities[i]
    ? <Link className="an-step" to={`/analysis/${activities[i].id}`} aria-label={label} title={label}>{icon}</Link>
    : <span className="an-step" aria-disabled="true">{icon}</span>);
  return (
    <>
      <header className="an-top">
        <div>
          <h1>{summary?.name ?? "Corsa"}</h1>
          {summary && <p className="an-mut">{formatFullDate(summary.date)}</p>}
        </div>
        {index >= 0 && (
          <nav aria-label="Cambia corsa">
            {step(index - 1, "Corsa precedente", <ChevronLeft />)}
            {step(index + 1, "Corsa successiva", <ChevronRight />)}
          </nav>
        )}
      </header>
      {data ? <Detail detail={data} activities={activities} onRetry={retry} /> : (
        <div className="an-card" role="status">
          <h2>{error ? "Qualcosa è andato storto" : "Un attimo"}</h2>
          <p className="an-mut">{error ?? "La prima apertura può richiedere qualche secondo."}</p>
          {error && <button className="an-text" style={{ marginTop: 12 }} onClick={retry}>Riprova</button>}
        </div>
      )}
    </>
  );
}

const average = (values?: Series) => {
  const valid = values?.filter((v): v is number => v != null && v > 0) ?? [];
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
};

function Detail({ detail, activities, onRetry }: { detail: ActivityDetail; activities: ActivitySummary[]; onRetry: () => void }) {
  const { activity: a, streams, splits, best_efforts: efforts, analysis } = detail;
  const speed = usesSpeed(a.category);
  const [hover, setHover] = useState<number | null>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const [play, setPlay] = useState(0);
  const km = useCount(a.distance_m / 1000, 2400);
  const cadence = average(streams?.cadence_spm);
  const paints = useMemo(() => (streams ? routePaints(streams, speed) : []), [streams, speed]);
  const [paintId, setPaintId] = useState<string>();
  const paint = paints.find((p) => p.id === paintId) ?? paints[0];

  // Punti con posizione, quota e distanza percorsa: collega percorso 3D, mappa e grafici
  const track = useMemo<ReliefPoint[]>(() => {
    const { lat, lng } = streams ?? {};
    if (streams && lat && lng) {
      return streams.distance_m.flatMap((d, i) => (lat[i] != null && lng[i] != null
        ? [{ lat: lat[i], lng: lng[i], altitude: streams.altitude_m?.[i] ?? null, d: d - streams.distance_m[0], i }] : []));
    }
    return detail.polyline ? polyline.decode(detail.polyline).map(([y, x]) => ({ lat: y, lng: x, altitude: null, d: 0, i: 0 })) : [];
  }, [streams, detail.polyline]);
  const route = useMemo<LatLng[]>(() => track.map((p) => [p.lat, p.lng]), [track]);
  const at = hover != null && streams ? streams.distance_m[hover] - streams.distance_m[0] : null;
  const marker: LatLng | null = hover != null && streams?.lat?.[hover] != null && streams.lng?.[hover] != null
    ? [streams.lat[hover], streams.lng[hover]] : null;
  const highlight = span ? track.filter((p) => p.d >= span[0] && p.d <= span[1]).map((p): LatLng => [p.lat, p.lng]) : null;
  const hasRoute = route.length > 1;

  const improve = analysis?.improve ?? [];
  return (
    <div className="an-tiles">
      {detail.streams_error && (
        <div className="an-card s12" role="status">
          <h2>Mancano i dati metro per metro</h2>
          <p className="an-mut" style={{ margin: "4px 0 10px" }}>{detail.streams_error}</p>
          <button className="an-text" onClick={onRetry}>Riprova</button>
        </div>
      )}
      <section className="an-hero an-tile an-run s8" data-light={lightAt(new Date(a.date))}>
        <div className="an-run-lead">
          <p className="an-huge" aria-label={formatKm(a.distance_m, 2)}><b>{formatNumber(km, 1)}</b><small>km</small></p>
          {hasRoute && <button className="an-glass" onClick={() => setPlay((n) => n + 1)} aria-label="Rivedi l'animazione del percorso"><RotateCcw /></button>}
        </div>
        {hasRoute && <RouteRelief points={track} heat={paint?.heat ?? null} at={at} span={span} play={play} />}
        {hasRoute && paint && (
          <div className="an-tools">
            <span className="an-scale">{paint.low}<i />{paint.high}</span>
            {paints.length > 1 && <Pills className="small glass" label="Colora il percorso per" options={paints} value={paint.id} onChange={setPaintId} />}
          </div>
        )}
      </section>
      <dl className="an-kpis s4">
        <Stat label="Tempo" value={formatDuration(a.duration_s)} />
        <Stat label={speed ? "Velocità" : "Passo"} value={formatRate(rateFromSpeed(a.avg_speed_mps, speed), speed)} />
        <Stat label="Dislivello" value={a.elevation_gain_m == null ? DASH : `${formatNumber(a.elevation_gain_m)} m`} />
        {a.avg_hr != null && <Stat label="Cuore" value={`${formatNumber(a.avg_hr)} bpm`} />}
        {analysis?.power?.avg != null && <Stat label="Potenza" value={`${formatNumber(analysis.power.avg)} W`} />}
        {cadence != null && <Stat label="Cadenza" value={formatNumber(cadence)} />}
      </dl>
      {analysis && analysis.notes.length > 0 && (
        <section className={`an-notes ${improve.length ? "s8" : "s12"}`} aria-label="Com'è andata">
          {analysis.notes.map((n) => <NoteCard key={n.kind} note={n} onSpan={setSpan} />)}
        </section>
      )}
      {improve.length > 0 && (
        <section className="an-card dark an-next s4">
          <h2>La prossima volta</h2>
          <ol>
            {improve.map((n, i) => (
              <li key={n.title}><b className="an-num">{i + 1}</b><h3>{n.title}</h3><p>{n.text}</p></li>
            ))}
          </ol>
        </section>
      )}
      {streams && (
        <div className={hasRoute ? "s8" : "s12"}>
          <Panels streams={streams} adjusted={analysis?.adjusted_mps ?? null} speed={speed} hover={hover} onHover={setHover} span={span} />
        </div>
      )}
      {hasRoute && (
        <div className={`an-follow ${streams ? "s4" : "s12"}`}>
          <RouteMap route={route} marker={marker} highlight={highlight} />
          {streams && efforts.length > 0 && !speed && <Bibs efforts={efforts} onSpan={setSpan} />}
        </div>
      )}
      {streams && (
        <section className="an-card s7">
          <div className="an-head">
            <div><h2>Collega i dati</h2><p className="an-mut">Ogni punto è un tratto di circa 200 metri. Passaci sopra per vederlo sul percorso.</p></div>
          </div>
          <Links streams={streams} speed={speed} onSpan={setSpan} />
        </section>
      )}
      {streams && splits.length > 0 && <Splits splits={splits} speed={speed} onSpan={setSpan} />}
      {streams?.heart_rate && <Heart streams={streams} activities={activities} drift={analysis?.heart?.drift_pct ?? null} avg={a.avg_hr} max={a.max_hr} />}
      {streams && (analysis?.power ? <PowerCard power={analysis.power} streams={streams} splits={splits} onSpan={setSpan} /> : !speed && <NoPower />)}
      {analysis && analysis.terrain.length > 1 && <Ground terrain={analysis.terrain} adjusted={analysis.adjusted_avg_mps} />}
    </div>
  );
}

type Stretch = { from: number; to: number; pace: number | null; heart: number | null; power: number | null; grade: number | null; cadence: number | null };

/** Medie su tratti di 200 m: campione per campione il rumore nasconderebbe i legami. */
function stretches(streams: Streams, speed: boolean): Stretch[] {
  const { distance_m: dist, time_s: time, altitude_m: alt } = streams;
  const out: Stretch[] = [];
  let i = 0;
  while (i < dist.length - 1) {
    let j = i + 1;
    while (j < dist.length - 1 && dist[j] - dist[i] < 200) j++;
    const metres = dist[j] - dist[i], seconds = time[j] - time[i];
    if (metres < 150) break;
    const mean = (values?: Series) => {
      let sum = 0, weight = 0;
      for (let k = i + 1; k <= j; k++) {
        const v = values?.[k];
        if (v != null) { sum += v * (time[k] - time[k - 1]); weight += time[k] - time[k - 1]; }
      }
      return weight ? sum / weight : null;
    };
    const mps = seconds ? metres / seconds : 0;
    const climbed = alt?.[i] != null && alt[j] != null ? alt[j]! - alt[i]! : null;
    // I tratti con una sosta dentro non dicono nulla sul ritmo
    if (mps > 0.8) out.push({
      from: dist[i] - dist[0], to: dist[j] - dist[0], pace: rateFromSpeed(mps, speed),
      heart: mean(streams.heart_rate), power: mean(streams.power_w), cadence: mean(streams.cadence_spm),
      grade: climbed == null ? null : (climbed / metres) * 100,
    });
    i = j;
  }
  return out;
}

const QUESTIONS: Question[] = [
  { label: "Pendenza e passo", x: "grade", y: "pace", color: "heart" },
  { label: "Cuore lungo la corsa", x: "km", y: "heart", color: "grade" },
  { label: "Potenza e passo", x: "power", y: "pace", color: "grade" },
  { label: "Cadenza e passo", x: "cadence", y: "pace", color: "km" },
];

function Links({ streams, speed, onSpan }: { streams: Streams; speed: boolean; onSpan: (s: Span | null) => void }) {
  const rows = useMemo(() => stretches(streams, speed), [streams, speed]);
  const measures = useMemo<Measure<Stretch>[]>(() => [
    {
      id: "pace", label: speed ? "Velocità" : "Passo", get: (s) => s.pace, invert: !speed, time: !speed,
      format: (v) => formatRate(v, speed), axis: speed ? undefined : formatDuration,
      more: speed ? "Quando vai più forte" : "Quando vai più piano", up: speed ? "vai più forte" : "vai più piano", down: speed ? "vai più piano" : "vai più forte",
    },
    { id: "heart", label: "Cuore", get: (s) => s.heart, format: (v) => `${formatNumber(v)} bpm`, more: "Con più battiti", up: "il cuore sale", down: "il cuore scende" },
    { id: "power", label: "Potenza", get: (s) => s.power, format: (v) => `${formatNumber(v)} W`, more: "Con più watt", up: "la potenza sale", down: "la potenza scende" },
    { id: "grade", label: "Pendenza", get: (s) => s.grade, format: (v) => `${formatNumber(v, 1)}%`, axis: (v) => `${formatNumber(v, v % 1 ? 1 : 0)}%`, more: "Dove la strada sale di più", up: "la pendenza cresce", down: "la pendenza cala" },
    { id: "cadence", label: "Cadenza", get: (s) => s.cadence, format: (v) => `${formatNumber(v)} passi/min`, axis: (v) => formatNumber(v), more: "Con più passi al minuto", up: "la cadenza sale", down: "la cadenza scende" },
    { id: "km", label: "Punto della corsa", get: (s) => s.from, format: (v) => `km ${formatNumber(v / 1000, 1)}`, axis: (v) => `km ${formatNumber(v / 1000)}`, more: "Andando avanti nella corsa", up: "sei più avanti nella corsa", down: "sei più indietro nella corsa" },
  ], [speed]);
  return (
    <LinkChart
      rows={rows} measures={measures} questions={QUESTIONS} what="tratti"
      name={(s) => `Dal km ${formatNumber(s.from / 1000, 1)} al ${formatNumber(s.to / 1000, 1)}`}
      onHover={(s) => onSpan(s && [s.from, s.to])}
      caution="Vale per questa corsa, non dice qual è la causa."
    />
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd className="an-num">{value}</dd></div>;
}

const spanProps = (span: Span, onSpan: (s: Span | null) => void) => ({
  tabIndex: 0,
  onPointerEnter: () => onSpan(span), onPointerLeave: () => onSpan(null),
  onFocus: () => onSpan(span), onBlur: () => onSpan(null),
});

const effortName = (m: number) =>
  m === 42195 ? "Maratona" : m > 21000 ? "Mezza maratona" : m < 1000 ? `${m} metri` : `${m / 1000} km`;

type Paint = { id: string; label: string; heat: Series; low: string; high: string };

/** Le misure con cui si può colorare il percorso, dalla più blanda alla più intensa. */
function routePaints(streams: Streams, speed: boolean): Paint[] {
  const make = (id: string, label: string, raw: Series | undefined, format: (v: number) => string): Paint[] => {
    if (!raw) return [];
    const values = smooth(raw, 6);
    const sorted = values.filter((v): v is number => v != null).sort((a, b) => a - b);
    // Estremi al 3° e 97° percentile: una sosta o un picco non devono spegnere il resto
    const low = sorted[Math.floor(sorted.length * 0.03)], high = sorted[Math.ceil(sorted.length * 0.97) - 1];
    if (!(high > low)) return [];
    return [{ id, label, low: format(low), high: format(high), heat: values.map((v) => (v == null ? null : Math.max(0, Math.min(1, (v - low) / (high - low))))) }];
  };
  return [
    ...make("pace", speed ? "Velocità" : "Passo", streams.speed_mps?.map((v) => (v != null && v > 0.5 ? v : null)), (v) => formatRate(rateFromSpeed(v, speed), speed)),
    ...make("heart", "Cuore", streams.heart_rate, (v) => `${formatNumber(v)} bpm`),
    ...make("power", "Potenza", streams.power_w, (v) => `${formatNumber(v)} W`),
    ...make("altitude", "Quota", streams.altitude_m, (v) => `${formatNumber(v)} m`),
  ];
}

const NOTE_ICONS: Record<string, typeof Zap> = {
  passo: Gauge, cuore: HeartPulse, salita: Mountain, cadenza: Footprints, potenza: Zap, confronto: Trophy, efficienza: ArrowUpRight,
};

function NoteCard({ note, onSpan }: { note: Note; onSpan: (s: Span | null) => void }) {
  const Icon = NOTE_ICONS[note.kind] ?? Gauge;
  return (
    <article className={`an-note ${note.tone}`} {...(note.span ? spanProps(note.span, onSpan) : {})}>
      <i><Icon /></i>
      <div><h3>{note.title}</h3><p>{note.text}</p></div>
      {note.value && <b className="an-num">{note.value}</b>}
    </article>
  );
}

const minutes = (s: number) => (s === 60 ? "1 minuto" : `${s / 60} minuti`);

function PowerCard({ power, streams, splits, onSpan }: { power: Power; streams: Streams; splits: Split[]; onSpan: (s: Span | null) => void }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  const top = power.best[0]?.watts ?? 1;
  const perKm = useMemo(() => splits.map((s) => {
    const inside = streams.power_w!.filter((_, i) => {
      const d = streams.distance_m[i] - streams.distance_m[0];
      return d >= s.start_m && d < s.start_m + s.distance_m;
    });
    return { label: String(s.index), value: average(inside) ?? 0 };
  }), [splits, streams]);
  return (
    <section className="an-card s6">
      <div className="an-head">
        <div><h2>Quanta potenza hai messo</h2><p className="an-mut">I watt medi più alti che hai tenuto senza fermarti.</p></div>
      </div>
      <div className="an-trio">
        <Big label="Media" value={`${formatNumber(power.avg)} W`} />
        <Big label="Massima" value={`${formatNumber(power.max)} W`} />
        {power.first != null && power.second != null && <Big label="Prima e seconda metà" value={`${formatNumber(power.first)} / ${formatNumber(power.second)} W`} />}
      </div>
      <div ref={ref} className={seen ? "in" : ""}>
        {power.best.map((b, i) => (
          <div key={b.seconds} className="an-split" style={{ gridTemplateColumns: "92px minmax(0, 1fr)" }} {...spanProps([b.start_m, b.end_m], onSpan)}>
            <span style={{ fontSize: 16, textAlign: "left" }}>{minutes(b.seconds)}</span>
            <u className="an-num an-slide" style={{ width: `${(b.watts / top) * 100}%`, "--d": `${i * 0.08}s` } as CSSProperties}>{formatNumber(b.watts)} W</u>
          </div>
        ))}
      </div>
      {perKm.length > 1 && (
        <>
          <h3 className="an-sub">Chilometro per chilometro</h3>
          <ColumnChart
            label="Potenza media per chilometro" height={190} data={perKm}
            formatValue={(v) => formatNumber(v)} formatY={(v) => `${formatNumber(v)} W`}
            tooltip={(i) => <><b className="an-num">{formatNumber(perKm[i].value)} W</b><div>Chilometro {perKm[i].label}</div></>}
          />
        </>
      )}
    </section>
  );
}

function NoPower() {
  return (
    <section className="an-card s6">
      <h2>La potenza qui non c'è</h2>
      <p className="an-mut" style={{ marginTop: 6 }}>
        Questa uscita è stata registrata senza watt. Li misurano alcuni orologi Garmin dal polso, oppure una fascia o un sensore compatibile.
        Se il tuo può farlo, attivala nelle impostazioni della corsa e dalla prossima uscita la trovi qui.
      </p>
    </section>
  );
}

const GROUND = {
  salita: { label: "In salita", background: "linear-gradient(120deg,#c8371a,#8f2440)" },
  piano: { label: "In piano", background: "linear-gradient(120deg,#1565a5,#14566f)" },
  discesa: { label: "In discesa", background: "linear-gradient(120deg,#23747a,#0e3d42)" },
};

function Ground({ terrain, adjusted }: { terrain: Terrain[]; adjusted: number | null }) {
  return (
    <section className="an-card s12">
      <div className="an-head">
        <div>
          <h2>Come reagisci al percorso</h2>
          <p className="an-mut">
            Il passo equivalente dice quanto saresti andato forte in piano, con lo stesso sforzo. Salita e discesa contano dal 2% di pendenza.
            {adjusted != null && ` Su tutta la corsa: ${formatRate(1000 / adjusted, false)}.`}
          </p>
        </div>
      </div>
      <div className="an-ground">
        {terrain.map((t) => (
          <div key={t.name} style={{ background: GROUND[t.name].background }}>
            <h3 style={{ fontWeight: 700 }}>{GROUND[t.name].label}, {formatKm(t.distance_m)}</h3>
            <dl>
              <div><dt>Passo</dt><dd className="an-num">{formatRate(1000 / t.speed_mps, false)}</dd></div>
              {t.name !== "piano" && <div><dt>Equivalente in piano</dt><dd className="an-num">{formatRate(1000 / t.adjusted_mps, false)}</dd></div>}
              {t.avg_hr != null && <div><dt>Cuore</dt><dd className="an-num">{formatNumber(t.avg_hr)} bpm</dd></div>}
              {t.avg_power != null && <div><dt>Potenza</dt><dd className="an-num">{formatNumber(t.avg_power)} W</dd></div>}
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}

const Big = ({ label, value }: { label: string; value: string }) => (
  <div><span className="an-mut">{label}</span><b className="an-num">{value}</b></div>
);

function Bibs({ efforts, onSpan }: { efforts: BestEffort[]; onSpan: (s: Span | null) => void }) {
  return (
    <section aria-label="I tuoi tratti più veloci">
      <div className="an-bibs">
        {efforts.map((e, i) => (
          <div
            key={e.distance_m} className="an-bib" style={{ "--d": `${-i * 0.9}s` } as CSSProperties}
            {...spanProps([e.start_m, e.start_m + e.distance_m], onSpan)}
          >
            <i /><i />
            <span style={{ fontWeight: 600 }}>{effortName(e.distance_m)}</span>
            <b className="an-num">{formatDuration(e.duration_s)}</b>
            <span className="an-mut">{formatRate(e.pace_s_km, false)}, dal km {formatNumber(e.start_m / 1000, 1)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Splits({ splits, speed, onSpan }: { splits: Split[]; speed: boolean; onSpan: (s: Span | null) => void }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  const full = splits.filter((s) => s.distance_m > 999);
  const fastest = Math.min(...(full.length ? full : splits).map((s) => s.pace_s_km));
  const has = (key: "elevation_gain_m" | "avg_hr") => splits.some((s) => s[key] != null);
  return (
    <section className="an-card s5 an-splits">
      <div className="an-head">
        <div><h2>Chilometro per chilometro</h2><p className="an-mut">Barra più lunga, più veloce.</p></div>
      </div>
      <div ref={ref} className={seen ? "in" : ""} role="list">
        <div className="an-split an-mut" aria-hidden="true">
          <span /><span />
          <span className="an-split-info">
            {has("elevation_gain_m") && <span className="an-wide">Salita</span>}
            {has("avg_hr") && <span>Cuore</span>}
          </span>
        </div>
        {splits.map((s, i) => {
          const best = s.pace_s_km === fastest && full.length > 1;
          return (
            <div
              key={s.index} role="listitem" className={`an-split ${best ? "best" : ""}`}
              {...spanProps([s.start_m, s.start_m + s.distance_m], onSpan)}
            >
              <span className="an-num">{s.distance_m >= 950 ? s.index : formatNumber(s.distance_m / 1000, 1)}</span>
              {/* lunghezza proporzionale alla velocità: il chilometro più veloce riempie la riga */}
              <u className="an-num an-slide" style={{ width: `${Math.min(100, (fastest / s.pace_s_km) * 100)}%`, "--d": `${Math.min(i * 0.04, 0.8)}s` } as CSSProperties}>
                {formatRate(rateFromSpeed(1000 / s.pace_s_km, speed), speed)}{best && <span className="an-wide">, il migliore</span>}
              </u>
              <span className="an-split-info">
                {has("elevation_gain_m") && <span className="an-wide">{formatNumber(s.elevation_gain_m)} m</span>}
                {has("avg_hr") && <span>{formatNumber(s.avg_hr)}</span>}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Panels({ streams, adjusted, speed, hover, onHover, span }: {
  streams: Streams; adjusted: number[] | null; speed: boolean; hover: number | null; onHover: (i: number | null) => void; span: Span | null;
}) {
  const { xs, ticks, panels } = useMemo(() => {
    const xs = streams.distance_m.map((d) => d - streams.distance_m[0]);
    // Quasi fermo = nessun passo, altrimenti una sosta schiaccia tutto il grafico
    const moving = streams.speed_mps && smooth(streams.speed_mps, 6).map((v) => (v != null && v > 0.5 ? v : null));
    const unit = (name: string) => (v: number) => `${formatNumber(v)} ${name}`;
    const plain = (v: number) => formatNumber(v);
    const panels: { title: string; line: Line; extra?: Line; format: (v: number) => string; axis: (v: number) => string; pace?: boolean; tight?: boolean }[] = [];
    if (moving) panels.push({
      title: speed ? "Velocità" : "Passo", pace: !speed,
      line: { ys: moving.map((v) => rateFromSpeed(v, speed)), color: "#ff8a3c", to: "#ff4b2b" },
      extra: adjusted ? { ys: smooth(adjusted, 6).map((v) => (v != null && v > 0.5 ? rateFromSpeed(v, false) : null)), color: "#9a9aa6" } : undefined,
      format: (v) => formatRate(v, speed), axis: speed ? plain : formatDuration,
    });
    if (streams.altitude_m) panels.push({
      title: "Quota", line: { ys: streams.altitude_m, color: "#2f8287", area: true }, format: unit("m"), axis: plain,
    });
    if (streams.heart_rate) panels.push({
      title: "Cuore", line: { ys: streams.heart_rate, color: "#d6336c" }, format: unit("bpm"), axis: plain,
    });
    if (streams.power_w) panels.push({
      title: "Potenza", line: { ys: smooth(streams.power_w, 6), color: "#7a4fd0" }, format: unit("W"), axis: plain,
    });
    if (streams.cadence_spm) panels.push({
      title: "Cadenza", line: { ys: smooth(streams.cadence_spm, 6).map((v) => v || null), color: "#1673bd" }, format: unit("passi/min"), axis: plain,
    });
    if (streams.cadence_spm && streams.speed_mps) {
      // metri per passo = metri al minuto / passi al minuto
      const steps = streams.cadence_spm, mps = streams.speed_mps;
      const stride = steps.map((c, i) => (c != null && c > 120 && mps[i] != null ? (mps[i] * 60) / c : null));
      if (!speed && stride.some((v) => v != null)) panels.push({
        title: "Lunghezza del passo", line: { ys: smooth(stride, 6), color: "#b0680a" }, format: (v) => `${formatNumber(v, 2)} m`, axis: (v) => formatNumber(v, 2), tight: true,
      });
    }
    const ticks = niceTicks(0, xs[xs.length - 1] / 1000, 8).map((v) => ({ value: v * 1000, label: formatNumber(v, v % 1 ? 1 : 0) }));
    return { xs, ticks, panels };
  }, [streams, adjusted, speed]);

  const [hidden, setHidden] = useState<string[]>(["Cadenza", "Lunghezza del passo"]);
  const toggle = (title: string) => setHidden((h) => (h.includes(title) ? h.filter((t) => t !== title) : [...h, title]));
  const shown = panels.filter((p) => !hidden.includes(p.title));

  return (
    <section className="an-card" style={{ height: "100%" }}>
      <div className="an-head">
        <h2>Metro per metro</h2>
        <p className="an-mut" style={{ fontVariantNumeric: "tabular-nums" }}>
          {hover == null ? "Passa sui grafici per rivivere la corsa"
            : `Km ${formatNumber(xs[hover] / 1000, 2)}, dopo ${formatDuration(streams.time_s[hover] - streams.time_s[0])}`}
        </p>
      </div>
      <div className="an-ask" role="group" aria-label="Misure da mostrare">
        {panels.map((p) => <button key={p.title} aria-pressed={!hidden.includes(p.title)} onClick={() => toggle(p.title)}>{p.title}</button>)}
      </div>
      {shown.map((p) => {
        const value = hover == null ? null : p.line.ys[hover];
        return (
          <div key={p.title} className="an-panel">
            <header><span>{p.title}{p.extra && <span className="an-mut" style={{ fontWeight: 400 }}><i className="an-key" style={{ background: p.extra.color, marginLeft: 14 }} />Equivalente in piano</span>}</span>{hover != null && <b className="an-num">{value == null ? DASH : p.format(value)}</b>}</header>
            <LineChart
              label={`${p.title} per chilometro`} xs={xs} lines={p.extra ? [p.extra, p.line] : [p.line]} tight={p.tight} xTicks={ticks} formatY={p.axis}
              invert={p.pace} time={p.pace} robust={p.title !== "Quota"} height={132}
              hover={hover} onHover={onHover} highlight={span}
            />
          </div>
        );
      })}
    </section>
  );
}

const HR_MAX_KEY = "analysis.hrMax";
// Una sola tinta che si scalda: la zona più intensa è la più scura
const ZONE_COLORS = ["#ffc08a", "#ff9f5f", "#ff7a42", "#ef4423", "#a8230f"];

function Heart({ streams, activities, drift, avg, max }: { streams: Streams; activities: ActivitySummary[]; drift: number | null; avg: number | null; max: number | null }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  // Senza valore impostato si usa la FC più alta registrata nelle attività già aperte
  const [saved, setSaved] = useState(() => localStorage.getItem(HR_MAX_KEY) ?? "");
  const observed = Math.max(
    ...activities.map((a) => a.max_hr ?? 0),
    ...streams.heart_rate!.map((v) => v ?? 0),
  );
  const typed = Number(saved);
  const custom = typed >= 120 && typed <= 230;
  const maxHr = custom ? typed : observed;
  const seconds = timeInZones(streams.time_s, streams.heart_rate!, maxHr);
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const most = Math.max(...seconds) || 1;

  return (
    <section className="an-card s6">
      <div className="an-head">
        <div>
          <h2>Dove ha lavorato il cuore</h2>
          <p className="an-mut">
            {custom ? "In base alla tua frequenza massima." : `Stima su ${formatNumber(observed)} bpm, il massimo registrato.`}
          </p>
        </div>
        <label className="an-mut">
          La tua massima{" "}
          <input
            className="an-input" type="number" min={120} max={230} placeholder={formatNumber(observed)} value={saved}
            onChange={(e) => { setSaved(e.target.value); localStorage.setItem(HR_MAX_KEY, e.target.value); }}
          />
        </label>
      </div>
      <div className="an-trio">
        <Big label="Media" value={`${formatNumber(avg)} bpm`} />
        <Big label="Massima" value={`${formatNumber(max)} bpm`} />
        {drift != null && <Big label="Deriva" value={`${formatNumber(Math.max(drift, 0))}%`} />}
      </div>
      {drift != null && (
        <p className="an-mut" style={{ margin: "-8px 0 16px" }}>
          La deriva dice quanto in più lavora il cuore, a parità di sforzo, nella seconda parte. Sotto il 5% è un buon segno.
        </p>
      )}
      <div ref={ref} className={seen ? "in" : ""}>
        {HR_ZONES.map((z, i) => (
          <div key={z.name} className="an-zone">
            <span><b>{z.label}</b><br /><span className="an-mut">{zoneRange(z, maxHr)} bpm</span></span>
            <span>{seconds[i] > 0 && <u className="an-slide" style={{ width: `${(seconds[i] / most) * 100}%`, background: ZONE_COLORS[i], "--d": `${i * 0.08}s` } as CSSProperties} />}</span>
            <span>{formatDuration(seconds[i])}</span>
            <span className="an-num">{formatNumber((seconds[i] / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function zoneRange(z: { from: number; to: number }, maxHr: number) {
  const from = Math.ceil(z.from * maxHr), to = Math.ceil(z.to * maxHr) - 1;
  if (z.from === 0) return `fino a ${to}`;
  return z.to === Infinity ? `da ${from}` : `${from}-${to}`;
}
