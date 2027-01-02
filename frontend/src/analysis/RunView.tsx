import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import polyline from "@mapbox/polyline";
import { ArrowUpRight, ChevronLeft, ChevronRight, Footprints, Gauge, HeartPulse, Mountain, MoveRight, RotateCcw, TrendingDown, TrendingUp, Trophy, Zap } from "lucide-react";
import RouteMap, { type LatLng } from "./RouteMap";
import RouteRelief, { type ReliefPoint } from "./RouteRelief";
import { HR_ZONES, niceTicks, smooth, timeInZones, ZONE_COLORS, zoneRanges, ZONES } from "./aggregate";
import { Bar, COLORS, Header, Kpis, Section, Tile, Trio, type Kpi } from "./ui";
import { ColumnChart, LineChart, Pills, type Line } from "./charts";
import {
  DASH, effortName, formatDuration, formatFullDate, formatKm, formatNumber, formatRate, rateFromSpeed, usesSpeed,
} from "./format";
import LinkChart, { type Question } from "./LinkChart";
import type { Measure } from "./link";
import { lightAt, useCount, useSeen } from "./motion";
import type { ActivityDetail, ActivitySummary, BestEffort, Load, Note, Power, Series, Split, Streams, Terrain, Threshold } from "./types";
import { useAnalysis } from "./useAnalysis";

type Span = [number, number]; // metri dall'inizio

export default function RunView({ id, activities }: { id: number; activities: ActivitySummary[] }) {
  const { data, error, retry } = useAnalysis<ActivityDetail>(`/activities/${id}`);
  const summary = data?.activity ?? activities.find((a) => a.id === id);
  const index = activities.findIndex((a) => a.id === id);
  const step = (i: number, label: string, icon: ReactNode) => (activities[i]
    ? <Link className="an-icon" to={`/analysis/${activities[i].id}`} aria-label={label} title={label}>{icon}</Link>
    : <span className="an-icon" aria-disabled="true">{icon}</span>);
  return (
    <>
      <Header key={data ? "pronta" : "attesa"} title={summary?.name ?? "Corsa"} subtitle={summary && formatFullDate(summary.date)} tabs={data ? sections(data) : []}>
        {index >= 0 && (
          <nav className="an-steps" aria-label="Cambia corsa">
            {step(index - 1, "Corsa precedente", <ChevronLeft />)}
            {step(index + 1, "Corsa successiva", <ChevronRight />)}
          </nav>
        )}
      </Header>
      {data ? <Detail detail={data} activities={activities} onRetry={retry} /> : (
        <div className="an-card" role="status">
          <h3>{error ? "Qualcosa è andato storto" : "Un attimo"}</h3>
          <p className="an-mut">{error ?? "La prima apertura può richiedere qualche secondo."}</p>
          {error && <button className="an-more" onClick={retry}>Riprova</button>}
        </div>
      )}
    </>
  );
}

/** Le sezioni che questa corsa può riempire: senza dati non c'è la voce nel menu. */
function sections({ streams, analysis, splits }: ActivityDetail) {
  return [
    { id: "sintesi", label: "Sintesi", on: true },
    { id: "lettura", label: "Com'è andata", on: Boolean(analysis?.notes.length) },
    { id: "metro", label: "Metro per metro", on: Boolean(streams) },
    { id: "sforzo", label: "Cuore e potenza", on: Boolean(streams) },
    { id: "percorso", label: "Chilometri e salite", on: Boolean(streams && splits.length) },
    { id: "legami", label: "Collega i dati", on: Boolean(streams) },
  ].filter((s) => s.on);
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
  const power = analysis?.power ?? null;
  const facts: (Kpi | null)[] = [
    { label: "Tempo", color: COLORS.time, value: formatDuration(a.duration_s) },
    { label: speed ? "Velocità" : "Passo", color: COLORS.pace, value: formatRate(rateFromSpeed(a.avg_speed_mps, speed), speed) },
    { label: "Dislivello", color: COLORS.climb, value: a.elevation_gain_m == null ? DASH : `${formatNumber(a.elevation_gain_m)} m` },
    a.avg_hr == null ? null : { label: "Cuore", color: COLORS.heart, value: `${formatNumber(a.avg_hr)} bpm` },
    power?.avg == null ? null : { label: "Potenza", color: COLORS.power, value: `${formatNumber(power.avg)} W` },
    a.load == null ? null : { label: "Punteggio", color: COLORS.load, value: formatNumber(a.load.score), note: "100 è un'ora alla soglia" },
    cadence == null ? null : { label: "Cadenza", color: COLORS.cadence, value: formatNumber(cadence) },
  ];
  return (
    <>
      <Section id="sintesi" title="Sintesi">
        <div className="an-hero an-run s8" data-light={lightAt(new Date(a.date))}>
          <p className="an-huge" aria-label={formatKm(a.distance_m, 2)}><b>{formatNumber(km, 1)}</b><small>km</small></p>
          {hasRoute && <button className="an-icon glass" onClick={() => setPlay((n) => n + 1)} aria-label="Rivedi l'animazione del percorso" title="Rivedi l'animazione"><RotateCcw /></button>}
          {hasRoute && <RouteRelief points={track} heat={paint?.heat ?? null} at={at} span={span} play={play} />}
          {hasRoute && paint && (
            <div className="an-tools">
              <span className="an-scale">{paint.low}<i />{paint.high}</span>
              {paints.length > 1 && <Pills label="Colora il percorso per" options={paints} value={paint.id} onChange={setPaintId} />}
            </div>
          )}
        </div>
        <Kpis className="s4" items={facts.filter((f) => f != null)} />
        {detail.streams_error && (
          <Tile title="Mancano i dati metro per metro" subtitle={detail.streams_error}>
            <button className="an-more" onClick={onRetry}>Riprova</button>
          </Tile>
        )}
        {!streams && hasRoute && <div className="an-alone"><RouteMap route={route} marker={null} highlight={null} /></div>}
      </Section>

      {analysis && analysis.notes.length > 0 && (
        <Section id="lettura" title="Com'è andata">
          <div className={`an-card an-notes ${improve.length ? "s8" : "wide"}`}>
            {analysis.notes.map((n) => <NoteRow key={n.kind} note={n} onSpan={setSpan} />)}
          </div>
          {improve.length > 0 && (
            <section className="an-card dark an-next s4">
              <h3>La prossima volta</h3>
              <ol>
                {improve.map((n, i) => (
                  <li key={n.title}><b className="an-num">{i + 1}</b><div><h4>{n.title}</h4><p>{n.text}</p></div></li>
                ))}
              </ol>
            </section>
          )}
        </Section>
      )}

      {streams && (
        <>
          <Section id="metro" title="Metro per metro">
            <Panels className={hasRoute ? "s8" : ""} streams={streams} adjusted={analysis?.adjusted_mps ?? null} speed={speed} hover={hover} onHover={setHover} span={span} />
            {hasRoute && (
              <div className="an-column s4">
                <RouteMap route={route} marker={marker} highlight={highlight} />
                {efforts.length > 0 && !speed && <Efforts efforts={efforts} onSpan={setSpan} />}
              </div>
            )}
          </Section>
          <Section id="sforzo" title="Cuore e potenza">
            {a.load && <Score activity={a} load={a.load} activities={activities} />}
            {streams.heart_rate
              ? <Heart streams={streams} activities={activities} threshold={detail.threshold} zones={a.zones?.heart ?? null} drift={analysis?.heart?.drift_pct ?? null} avg={a.avg_hr} max={a.max_hr} wide={!power} />
              : <Tile className={power ? "s6" : "s8"} title="Cuore"><p className="an-mut">Questa uscita è stata registrata senza battito.</p></Tile>}
            {power ? <PowerCard power={power} streams={streams} splits={splits} onSpan={setSpan} /> : <NoPower />}
          </Section>
          {splits.length > 0 && (
            <Section id="percorso" title="Chilometri e salite">
              <Splits splits={splits} speed={speed} onSpan={setSpan} />
              {analysis && analysis.terrain.length > 1 && <Ground terrain={analysis.terrain} adjusted={analysis.adjusted_avg_mps} />}
            </Section>
          )}
          <Section id="legami" title="Collega i dati">
            <Tile title="Cosa influenza cosa" subtitle="Ogni punto è un tratto di circa 200 metri">
              <Links streams={streams} speed={speed} onSpan={setSpan} />
            </Tile>
          </Section>
        </>
      )}
    </>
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
      id: "pace", color: COLORS.pace, label: speed ? "Velocità" : "Passo", get: (s) => s.pace, invert: !speed, time: !speed,
      format: (v) => formatRate(v, speed), axis: speed ? undefined : formatDuration,
      more: speed ? "Quando vai più forte" : "Quando vai più piano", up: speed ? "vai più forte" : "vai più piano", down: speed ? "vai più piano" : "vai più forte",
    },
    { id: "heart", color: COLORS.heart, label: "Cuore", get: (s) => s.heart, format: (v) => `${formatNumber(v)} bpm`, more: "Con più battiti", up: "il cuore sale", down: "il cuore scende" },
    { id: "power", color: COLORS.power, label: "Potenza", get: (s) => s.power, format: (v) => `${formatNumber(v)} W`, more: "Con più watt", up: "la potenza sale", down: "la potenza scende" },
    { id: "grade", color: COLORS.climb, label: "Pendenza", get: (s) => s.grade, format: (v) => `${formatNumber(v, 1)}%`, axis: (v) => `${formatNumber(v, v % 1 ? 1 : 0)}%`, more: "Dove la strada sale di più", up: "la pendenza cresce", down: "la pendenza cala" },
    { id: "cadence", color: COLORS.cadence, label: "Cadenza", get: (s) => s.cadence, format: (v) => `${formatNumber(v)} passi/min`, axis: (v) => formatNumber(v), more: "Con più passi al minuto", up: "la cadenza sale", down: "la cadenza scende" },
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

const spanProps = (span: Span, onSpan: (s: Span | null) => void) => ({
  tabIndex: 0,
  onPointerEnter: () => onSpan(span), onPointerLeave: () => onSpan(null),
  onFocus: () => onSpan(span), onBlur: () => onSpan(null),
});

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

function NoteRow({ note, onSpan }: { note: Note; onSpan: (s: Span | null) => void }) {
  const Icon = NOTE_ICONS[note.kind] ?? Gauge;
  return (
    <article className={`an-note ${note.tone}`} {...(note.span ? spanProps(note.span, onSpan) : {})}>
      <i><Icon /></i>
      <div><h4>{note.title}</h4><p>{note.text}</p></div>
      {note.value && <b className="an-num">{note.value}</b>}
    </article>
  );
}

/** Quanto è costata l'uscita, e rispetto a cosa. */
function Score({ activity, load, activities }: { activity: ActivitySummary; load: Load; activities: ActivitySummary[] }) {
  const day = new Date(activity.date).getTime();
  const recent = activities.filter((b) => {
    const t = new Date(b.date).getTime();
    return b.load && b.id !== activity.id && t < day && t > day - 90 * 86_400_000;
  });
  const lighter = recent.filter((b) => b.load!.score < load.score).length;
  const pace = load.method === "pace";
  const show = (v: number) => (pace ? formatRate(v, false) : `${formatNumber(v)} bpm`);
  return (
    <Tile title="Quanto è costata" subtitle="Durata e intensità in un numero solo: 100 è un'ora alla tua soglia">
      <Trio items={[
        ["Punteggio", formatNumber(load.score)], ["Intensità", `${formatNumber(load.intensity * 100)}%`],
        [pace ? "Sforzo, come in piano a" : "Battito medio", show(load.value)],
      ]} />
      <p>
        {/* Con meno di 5 uscite il confronto non dice nulla */}
        {recent.length >= 5 && `Più impegnativa di ${lighter} delle tue ${recent.length} uscite nei 90 giorni precedenti. `}
        {pace ? "Calcolata dal passo" : "Calcolata dal battito"}, con la soglia a {show(load.threshold)}. <Link className="an-link" to="/analysis">Cambia la soglia</Link>
      </p>
    </Tile>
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
    <Tile className="s6" title="Potenza" subtitle="Media di ogni chilometro">
      <Trio items={[
        ["Media", `${formatNumber(power.avg)} W`], ["Massima", `${formatNumber(power.max)} W`],
        power.first != null && power.second != null ? ["Prima e seconda metà", `${formatNumber(power.first)} / ${formatNumber(power.second)} W`] : null,
      ]} />
      {perKm.length > 1 && (
        <ColumnChart
          label="Potenza media per chilometro" height={176} data={perKm} color={COLORS.power}
          formatY={(v) => `${formatNumber(v)} W`}
          tooltip={(i) => <><b className="an-num">{formatNumber(perKm[i].value)} W</b><div>Chilometro {perKm[i].label}</div></>}
        />
      )}
      <h4 className="an-sub">Valori migliori</h4>
      <div ref={ref} className={`an-rows-list ${seen ? "in" : ""}`}>
        {power.best.map((b, i) => (
          <div key={b.seconds} className="an-row" {...spanProps([b.start_m, b.end_m], onSpan)}>
            <span>{minutes(b.seconds)}</span>
            <span><Bar share={b.watts / top} color={COLORS.power} delay={i * 0.08}>{formatNumber(b.watts)} W</Bar></span>
          </div>
        ))}
      </div>
    </Tile>
  );
}

function NoPower() {
  return (
    <Tile className="s4" title="Potenza" subtitle="Non registrata in questa uscita">
      <p className="an-mut">
        I watt li misurano alcuni orologi Garmin dal polso, oppure una fascia o un sensore compatibile.
        Se il tuo può farlo, attiva la potenza nelle impostazioni della corsa e dalla prossima uscita la trovi qui.
      </p>
    </Tile>
  );
}

const GROUND = {
  salita: { label: "Salita", Icon: TrendingUp },
  piano: { label: "Piano", Icon: MoveRight },
  discesa: { label: "Discesa", Icon: TrendingDown },
};

function Ground({ terrain, adjusted }: { terrain: Terrain[]; adjusted: number | null }) {
  return (
    <Tile title="Salita, piano e discesa" subtitle="Salita e discesa contano dal 2% di pendenza">
      <div className="an-ground">
        {terrain.map((t) => {
          const { label, Icon } = GROUND[t.name];
          return (
            <div key={t.name}>
              <h4><Icon />{label}<span className="an-mut">{formatKm(t.distance_m)}</span></h4>
              <dl>
                <div><dt>Passo</dt><dd className="an-num">{formatRate(1000 / t.speed_mps, false)}</dd></div>
                <div><dt>Come in piano a</dt><dd className="an-num">{formatRate(1000 / t.adjusted_mps, false)}</dd></div>
                {t.avg_hr != null && <div><dt>Cuore</dt><dd className="an-num">{formatNumber(t.avg_hr)} bpm</dd></div>}
                {t.avg_power != null && <div><dt>Potenza</dt><dd className="an-num">{formatNumber(t.avg_power)} W</dd></div>}
              </dl>
            </div>
          );
        })}
      </div>
      <p className="an-mut an-foot">
        "Come in piano a" è il passo che avresti tenuto in piano con lo stesso sforzo.
        {adjusted != null && ` Su tutta la corsa: ${formatRate(1000 / adjusted, false)}.`}
      </p>
    </Tile>
  );
}

function Efforts({ efforts, onSpan }: { efforts: BestEffort[]; onSpan: (s: Span | null) => void }) {
  return (
    <Tile title="Tratti più veloci" subtitle="Passaci sopra per vederli sulla mappa">
      <div className="an-efforts">
        {efforts.map((e) => (
          <div key={e.distance_m} {...spanProps([e.start_m, e.start_m + e.distance_m], onSpan)}>
            <span><strong>{effortName(e.distance_m)}</strong><em className="an-mut">dal km {formatNumber(e.start_m / 1000, 1)}</em></span>
            <span><b className="an-num">{formatDuration(e.duration_s)}</b><em className="an-mut">{formatRate(e.pace_s_km, false)}</em></span>
          </div>
        ))}
      </div>
    </Tile>
  );
}

function Splits({ splits, speed, onSpan }: { splits: Split[]; speed: boolean; onSpan: (s: Span | null) => void }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  const full = splits.filter((s) => s.distance_m > 999);
  const fastest = Math.min(...(full.length ? full : splits).map((s) => s.pace_s_km));
  const half = Math.ceil(splits.length / 2);
  const columns = splits.length > 5 ? [splits.slice(0, half), splits.slice(half)] : [splits];
  return (
    <Tile title="Chilometro per chilometro" subtitle="Barra più lunga, più veloce. In nero il migliore">
      <div ref={ref} className={`an-splits ${seen ? "in" : ""}`}>
        {columns.map((column) => (
          <div key={column[0].index}>
            <div className="an-split an-mut" aria-hidden="true"><span>Km</span><span>{speed ? "Velocità" : "Passo"}</span><span>Salita</span><span>Cuore</span></div>
            <div role="list">
              {column.map((s, i) => (
                <div key={s.index} role="listitem" className="an-split" {...spanProps([s.start_m, s.start_m + s.distance_m], onSpan)}>
                  <span>{s.distance_m >= 950 ? s.index : formatNumber(s.distance_m / 1000, 1)}</span>
                  {/* lunghezza proporzionale alla velocità: il chilometro più veloce riempie la riga */}
                  <span>
                    <Bar share={fastest / s.pace_s_km} color={s.pace_s_km === fastest && full.length > 1 ? "var(--ink)" : COLORS.pace} delay={i * 0.03}>
                      {formatRate(rateFromSpeed(1000 / s.pace_s_km, speed), speed)}
                    </Bar>
                  </span>
                  <span>{s.elevation_gain_m == null ? DASH : `${formatNumber(s.elevation_gain_m)} m`}</span>
                  <span>{formatNumber(s.avg_hr)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Tile>
  );
}

function Panels({ className, streams, adjusted, speed, hover, onHover, span }: {
  className: string; streams: Streams; adjusted: number[] | null; speed: boolean; hover: number | null; onHover: (i: number | null) => void; span: Span | null;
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
      line: { ys: moving.map((v) => rateFromSpeed(v, speed)), color: COLORS.pace },
      extra: adjusted ? { ys: smooth(adjusted, 6).map((v) => (v != null && v > 0.5 ? rateFromSpeed(v, false) : null)), color: "#b4b4c0" } : undefined,
      format: (v) => formatRate(v, speed), axis: speed ? plain : formatDuration,
    });
    if (streams.altitude_m) panels.push({
      title: "Quota", line: { ys: streams.altitude_m, color: COLORS.climb, area: true }, format: unit("m"), axis: plain,
    });
    if (streams.heart_rate) panels.push({
      title: "Cuore", line: { ys: streams.heart_rate, color: COLORS.heart }, format: unit("bpm"), axis: plain,
    });
    if (streams.power_w) panels.push({
      title: "Potenza", line: { ys: smooth(streams.power_w, 6), color: COLORS.power }, format: unit("W"), axis: plain,
    });
    if (streams.cadence_spm) panels.push({
      title: "Cadenza", line: { ys: smooth(streams.cadence_spm, 6).map((v) => v || null), color: COLORS.cadence }, format: unit("passi/min"), axis: plain,
    });
    if (streams.cadence_spm && streams.speed_mps) {
      // metri per passo = metri al minuto / passi al minuto
      const steps = streams.cadence_spm, mps = streams.speed_mps;
      const stride = steps.map((c, i) => (c != null && c > 120 && mps[i] != null ? (mps[i] * 60) / c : null));
      if (!speed && stride.some((v) => v != null)) panels.push({
        title: "Lunghezza del passo", line: { ys: smooth(stride, 6), color: COLORS.stride }, format: (v) => `${formatNumber(v, 2)} m`, axis: (v) => formatNumber(v, 2), tight: true,
      });
    }
    const ticks = niceTicks(0, xs[xs.length - 1] / 1000, 8).map((v) => ({ value: v * 1000, label: formatNumber(v, v % 1 ? 1 : 0) }));
    return { xs, ticks, panels };
  }, [streams, adjusted, speed]);

  const [hidden, setHidden] = useState<string[]>(["Cadenza", "Lunghezza del passo"]);
  const toggle = (title: string) => setHidden((h) => (h.includes(title) ? h.filter((t) => t !== title) : [...h, title]));
  const shown = panels.filter((p) => !hidden.includes(p.title));

  return (
    <Tile
      className={className} title="I grafici della corsa"
      subtitle={hover == null ? "Passaci sopra: il punto si muove anche sulla mappa"
        : `Km ${formatNumber(xs[hover] / 1000, 2)}, dopo ${formatDuration(streams.time_s[hover] - streams.time_s[0])}`}
    >
      <div className="an-toggles" role="group" aria-label="Misure da mostrare">
        {panels.map((p) => (
          <button key={p.title} aria-pressed={!hidden.includes(p.title)} onClick={() => toggle(p.title)}><i style={{ background: p.line.color }} />{p.title}</button>
        ))}
      </div>
      {shown.map((p) => {
        const value = hover == null ? null : p.line.ys[hover];
        return (
          <div key={p.title} className="an-panel">
            <header><span>{p.title}{p.extra && <span className="an-mut" style={{ fontWeight: 400 }}><i className="an-key" style={{ background: p.extra.color, marginLeft: 14 }} />come in piano</span>}</span>{hover != null && <b className="an-num">{value == null ? DASH : p.format(value)}</b>}</header>
            <LineChart
              label={`${p.title} per chilometro`} xs={xs} lines={p.extra ? [p.extra, p.line] : [p.line]} tight={p.tight} xTicks={ticks} formatY={p.axis}
              invert={p.pace} time={p.pace} robust={p.title !== "Quota"} height={132}
              hover={hover} onHover={onHover} highlight={span}
            />
          </div>
        );
      })}
    </Tile>
  );
}

const HR_MAX_KEY = "analysis.hrMax";

function Heart({ streams, activities, threshold, zones, drift, avg, max, wide }: { threshold: Threshold; zones: number[] | null; wide: boolean; streams: Streams; activities: ActivitySummary[]; drift: number | null; avg: number | null; max: number | null }) {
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
  // Con la soglia le zone sono le stesse di Andamento; la massima serve solo finché manca
  const own = zones && threshold.zones.heart ? zoneRanges(threshold.zones.heart, "heart") : null;
  const seconds = own ? zones! : timeInZones(streams.time_s, streams.heart_rate!, maxHr);
  const names = own ? ZONES : HR_ZONES.map((z) => z.label), ranges = own ?? HR_ZONES.map((z) => `${zoneRange(z, maxHr)} bpm`);
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const most = Math.max(...seconds) || 1;

  return (
    <Tile
      className={`${wide ? "s8" : "s6"} an-heart`} title="Cuore"
      subtitle={own ? `Zone sulla tua soglia, ${formatNumber(threshold.hr)} bpm${threshold.hr_estimated ? " stimati" : ""}` : custom ? "Zone sulla tua frequenza massima" : "Zone sul massimo registrato"}
      action={own ? undefined :
        <label className="an-field">La tua massima
          <input
            type="number" min={120} max={230} placeholder={formatNumber(observed)} value={saved}
            onChange={(e) => { setSaved(e.target.value); localStorage.setItem(HR_MAX_KEY, e.target.value); }}
          />
        </label>
      }
    >
      <Trio items={[
        ["Media", `${formatNumber(avg)} bpm`], ["Massima", `${formatNumber(max)} bpm`],
        drift == null ? null : ["Deriva", `${formatNumber(Math.max(drift, 0))}%`],
      ]} />
      <div ref={ref} className={`an-rows-list ${seen ? "in" : ""}`}>
        {names.map((name, i) => (
          <div key={name} className="an-row zone">
            <span><strong>{name}</strong><em className="an-mut">{ranges[i]}</em></span>
            <span>{seconds[i] > 0 && <Bar share={seconds[i] / most} color={ZONE_COLORS.heart[i]} delay={i * 0.08} />}</span>
            <span>{formatDuration(seconds[i])}</span>
            <b className="an-num">{formatNumber((seconds[i] / total) * 100)}%</b>
          </div>
        ))}
      </div>
      {drift != null && (
        <p className="an-mut an-foot">La deriva dice quanto in più lavora il cuore, a parità di sforzo, nella seconda parte. Sotto il 5% è un buon segno.</p>
      )}
    </Tile>
  );
}

function zoneRange(z: { from: number; to: number }, maxHr: number) {
  const from = Math.ceil(z.from * maxHr), to = Math.ceil(z.to * maxHr) - 1;
  if (z.from === 0) return `fino a ${to}`;
  return z.to === Infinity ? `da ${from}` : `${from}-${to}`;
}
