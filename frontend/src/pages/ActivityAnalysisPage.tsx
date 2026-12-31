import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import polyline from "@mapbox/polyline";
import Navbar from "../components/Navbar";
import RouteMap, { type LatLng } from "../analysis/RouteMap";
import { HR_ZONES, niceTicks, smooth, timeInZones } from "../analysis/aggregate";
import { LineChart, type Line } from "../analysis/charts";
import {
  DASH, formatDuration, formatFullDate, formatKm, formatNumber, formatRate, rateFromSpeed, usesSpeed,
} from "../analysis/format";
import type { ActivityDetail, ActivitySummary, Series, Streams } from "../analysis/types";
import { useAnalysis } from "../analysis/useAnalysis";
import "../analysis/analysis.css";

type Span = [number, number]; // metri dall'inizio

export default function ActivityAnalysisPage() {
  const { id } = useParams();
  const { data, error, loading, retry } = useAnalysis<ActivityDetail>(`/activities/${id}`);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="an-root">
        <Link className="an-link" to="/analysis">← Tutte le analisi</Link>
        {loading && <p className="an-muted">Caricamento... La prima apertura può richiedere qualche secondo.</p>}
        {error && (
          <div className="an-card">
            <p>{error}</p>
            <button className="an-text-btn" onClick={retry}>Riprova</button>
          </div>
        )}
        {data && <Detail key={data.activity.id} detail={data} onRetry={retry} />}
      </main>
    </div>
  );
}

const average = (values?: Series) => {
  const valid = values?.filter((v): v is number => v != null && v > 0) ?? [];
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
};

function Detail({ detail, onRetry }: { detail: ActivityDetail; onRetry: () => void }) {
  const { activity: a, streams, splits, best_efforts: efforts } = detail;
  const speed = usesSpeed(a.category);
  const [hover, setHover] = useState<number | null>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const cadence = average(streams?.cadence_spm);

  // Punti con posizione, ciascuno con la distanza percorsa: collega mappa e grafici
  const track = useMemo(() => {
    if (!streams?.lat || !streams.lng) return null;
    return streams.distance_m.flatMap((d, i) => {
      const lat = streams.lat![i], lng = streams.lng![i];
      return lat != null && lng != null ? [{ d: d - streams.distance_m[0], pos: [lat, lng] as LatLng }] : [];
    });
  }, [streams]);
  const route = useMemo<LatLng[]>(
    () => (track?.length ? track.map((p) => p.pos) : detail.polyline ? polyline.decode(detail.polyline) as LatLng[] : []),
    [track, detail.polyline],
  );
  const marker: LatLng | null = hover != null && streams?.lat?.[hover] != null && streams.lng?.[hover] != null
    ? [streams.lat[hover], streams.lng[hover]] : null;
  const highlight = span && track ? track.filter((p) => p.d >= span[0] && p.d <= span[1]).map((p) => p.pos) : null;

  const slowest = Math.max(...splits.map((s) => s.pace_s_km));
  const fullSplits = splits.filter((s) => s.distance_m > 999);
  const fastest = fullSplits.length > 1 ? Math.min(...fullSplits.map((s) => s.pace_s_km)) : null;
  const has = (key: "elevation_gain_m" | "avg_hr" | "avg_cadence") => splits.some((s) => s[key] != null);
  const rowHover = (value: Span) => ({ onPointerEnter: () => setSpan(value), onPointerLeave: () => setSpan(null) });

  return (
    <>
      <header className="an-header">
        <h1 className="an-title">{a.name}</h1>
        <p className="an-muted">{formatFullDate(a.date)}</p>
      </header>

      <div className="an-tiles">
        <Tile label="Distanza" value={formatKm(a.distance_m, 2)} />
        <Tile label="Tempo" value={formatDuration(a.duration_s)} />
        <Tile label={speed ? "Velocità media" : "Ritmo medio"} value={formatRate(rateFromSpeed(a.avg_speed_mps, speed), speed)} />
        <Tile label="Dislivello" value={a.elevation_gain_m == null ? DASH : `${formatNumber(a.elevation_gain_m)} m`} />
        {a.avg_hr != null && (
          <Tile label="FC media / massima" value={`${formatNumber(a.avg_hr)} / ${formatNumber(a.max_hr)}`} />
        )}
        {cadence != null && <Tile label="Cadenza media" value={`${formatNumber(cadence)} ppm`} />}
      </div>

      {detail.streams_error && (
        <div className="an-card" style={{ marginBottom: "1rem" }} role="status">
          <p>Grafici e parziali non disponibili. {detail.streams_error}</p>
          <button className="an-text-btn" onClick={onRetry}>Riprova</button>
        </div>
      )}

      <div className={`an-grid ${streams ? "an-cols-detail" : ""}`}>
        <div className="an-grid">
          {route.length > 1 && (
            <section className="an-card" aria-label="Percorso"><RouteMap route={route} marker={marker} highlight={highlight} /></section>
          )}
          {streams?.heart_rate && <Zones streams={streams} />}
          {efforts.length > 0 && !speed && (
            <section className="an-card">
              <div className="an-card-head">
                <div><h2>Tratti migliori</h2><p className="an-muted">Il tratto continuo più veloce per ogni distanza.</p></div>
              </div>
              <table className="an-table">
                <thead><tr><th>Distanza</th><th>Tempo</th><th>Ritmo</th><th>Dal km</th></tr></thead>
                <tbody>
                  {efforts.map((e) => (
                    <tr key={e.distance_m} {...rowHover([e.start_m, e.start_m + e.distance_m])}>
                      <td>{e.distance_m < 1000 ? `${e.distance_m} m` : formatKm(e.distance_m, e.distance_m % 1000 ? 1 : 0)}</td>
                      <td>{formatDuration(e.duration_s)}</td>
                      <td>{formatRate(e.pace_s_km, false)}</td>
                      <td>{formatNumber(e.start_m / 1000, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        {streams && (
          <div className="an-grid">
            <Panels streams={streams} speed={speed} hover={hover} onHover={setHover} span={span} />
            {splits.length > 0 && (
              <section className="an-card">
                <div className="an-card-head">
                  <div>
                    <h2>Parziali al chilometro</h2>
                    <p className="an-muted">Passa su una riga per vedere il tratto su mappa e grafici.</p>
                  </div>
                </div>
                <div className="an-scroll-x">
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th>Km</th><th>{speed ? "Velocità" : "Ritmo"}</th><th style={{ width: "35%" }} aria-label="Confronto" />
                        {has("elevation_gain_m") && <th>Salita / discesa</th>}
                        {has("avg_hr") && <th>FC</th>}
                        {has("avg_cadence") && <th>Cadenza</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {splits.map((s) => (
                        <tr key={s.index} {...rowHover([s.start_m, s.start_m + s.distance_m])}>
                          <td>{s.distance_m > 999 ? s.index : formatNumber(s.distance_m / 1000, 2)}</td>
                          <td>{formatRate(rateFromSpeed(1000 / s.pace_s_km, speed), speed)}</td>
                          <td className="an-left">
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              {/* barra lunga = veloce */}
                              <div style={{ flex: 1 }}><div className="an-bar" style={{ width: `${barWidth(s.pace_s_km, slowest)}%` }} /></div>
                              <span className="an-muted" style={{ width: "6.5rem" }}>{s.pace_s_km === fastest ? "Più veloce" : ""}</span>
                            </div>
                          </td>
                          {has("elevation_gain_m") && <td>+{formatNumber(s.elevation_gain_m)} / −{formatNumber(s.elevation_loss_m)} m</td>}
                          {has("avg_hr") && <td>{formatNumber(s.avg_hr)}</td>}
                          {has("avg_cadence") && <td>{formatNumber(s.avg_cadence)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** Lunghezza proporzionale alla velocità del parziale (zero = fermo). */
const barWidth = (pace: number, slowest: number) => Math.min(100, (slowest / pace) * 60);

function Tile({ label, value }: { label: string; value: string }) {
  return <div className="an-card"><p className="an-muted">{label}</p><p className="an-tile-value">{value}</p></div>;
}

function Panels({ streams, speed, hover, onHover, span }: {
  streams: Streams; speed: boolean; hover: number | null; onHover: (i: number | null) => void; span: Span | null;
}) {
  const { xs, ticks, panels } = useMemo(() => {
    const xs = streams.distance_m.map((d) => d - streams.distance_m[0]);
    // Quasi fermo = nessun ritmo, altrimenti una sosta schiaccia tutto il grafico
    const moving = streams.speed_mps && smooth(streams.speed_mps, 4).map((v) => (v != null && v > 0.5 ? v : null));
    const round = (unit: string) => (v: number) => `${formatNumber(v)} ${unit}`;
    const panels: { title: string; line: Line; format: (v: number) => string; axis: (v: number) => string; pace?: boolean }[] = [];
    if (moving) panels.push({
      title: speed ? "Velocità" : "Ritmo", pace: !speed,
      line: { ys: moving.map((v) => rateFromSpeed(v, speed)), color: "var(--an-1)" },
      format: (v) => formatRate(v, speed), axis: speed ? (v) => formatNumber(v) : formatDuration,
    });
    if (streams.heart_rate) panels.push({
      title: "Frequenza cardiaca", line: { ys: streams.heart_rate, color: "var(--an-2)" }, format: round("bpm"), axis: (v) => formatNumber(v),
    });
    if (streams.altitude_m) panels.push({
      title: "Quota", line: { ys: streams.altitude_m, color: "var(--an-3)", area: true }, format: round("m"), axis: (v) => formatNumber(v),
    });
    if (streams.cadence_spm) panels.push({
      title: "Cadenza", line: { ys: smooth(streams.cadence_spm, 4).map((v) => (v ? v : null)), color: "var(--an-1)" }, format: round("ppm"), axis: (v) => formatNumber(v),
    });
    if (streams.power_w) panels.push({
      title: "Potenza", line: { ys: smooth(streams.power_w, 4), color: "var(--an-2)" }, format: round("W"), axis: (v) => formatNumber(v),
    });
    const ticks = niceTicks(0, xs[xs.length - 1] / 1000, 8).map((v) => ({ value: v * 1000, label: formatNumber(v, v % 1 ? 1 : 0) }));
    return { xs, ticks, panels };
  }, [streams, speed]);

  return (
    <section className="an-card">
      <div className="an-card-head">
        <h2>Andamento lungo il percorso</h2>
        <p className="an-muted" style={{ fontVariantNumeric: "tabular-nums" }}>
          {hover == null ? "Passa sui grafici per leggere i valori"
            : `Km ${formatNumber(xs[hover] / 1000, 2)}, tempo ${formatDuration(streams.time_s[hover] - streams.time_s[0])}`}
        </p>
      </div>
      {panels.map((p) => {
        const value = hover == null ? null : p.line.ys[hover];
        return (
          <div key={p.title}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <h3 className="an-muted">{p.title}</h3>
              <b style={{ fontSize: "0.875rem", fontVariantNumeric: "tabular-nums" }}>{hover == null ? "" : value == null ? DASH : p.format(value)}</b>
            </div>
            <LineChart
              label={`${p.title} per chilometro`} xs={xs} lines={[p.line]} xTicks={ticks} formatY={p.axis}
              invert={p.pace} time={p.pace} robust={p.title !== "Quota"} height={130}
              hover={hover} onHover={onHover} highlight={span}
            />
          </div>
        );
      })}
      <p className="an-muted" style={{ textAlign: "right" }}>Chilometri</p>
    </section>
  );
}

const HR_MAX_KEY = "analysis.hrMax";

function Zones({ streams }: { streams: Streams }) {
  // Senza valore impostato si usa la FC più alta mai registrata nelle attività aperte
  const { data } = useAnalysis<ActivitySummary[]>("/activities");
  const [saved, setSaved] = useState(() => localStorage.getItem(HR_MAX_KEY) ?? "");
  const observed = Math.max(
    ...(data ?? []).map((a) => a.max_hr ?? 0),
    ...streams.heart_rate!.map((v) => v ?? 0),
  );
  const typed = Number(saved);
  const custom = typed >= 120 && typed <= 230;
  const maxHr = custom ? typed : observed;
  const seconds = timeInZones(streams.time_s, streams.heart_rate!, maxHr);
  const total = seconds.reduce((a, b) => a + b, 0) || 1;

  return (
    <section className="an-card">
      <div className="an-card-head">
        <div>
          <h2>Zone cardiache</h2>
          <p className="an-muted">
            {custom ? "In base alla tua FC massima." : `Stimate su ${formatNumber(observed)} bpm, il massimo registrato. Se conosci la tua FC massima, inseriscila.`}
          </p>
        </div>
        <label className="an-muted" style={{ whiteSpace: "nowrap" }}>
          FC max{" "}
          <input
            className="an-input" type="number" min={120} max={230} placeholder={formatNumber(observed)} value={saved}
            onChange={(e) => { setSaved(e.target.value); localStorage.setItem(HR_MAX_KEY, e.target.value); }}
          />
        </label>
      </div>
      <div className="an-scroll-x"><table className="an-table">
        <thead><tr><th>Zona</th><th>Bpm</th><th style={{ width: "35%" }} aria-label="Quota" /><th>Tempo</th><th>%</th></tr></thead>
        <tbody>
          {HR_ZONES.map((z, i) => (
            <tr key={z.name}>
              <td>{z.name} {z.label}</td>
              <td>{zoneRange(z, maxHr)}</td>
              <td><div className="an-bar" style={{ width: `${(seconds[i] / total) * 100}%`, background: "var(--an-2)", opacity: seconds[i] ? 1 : 0 }} /></td>
              <td>{formatDuration(seconds[i])}</td>
              <td>{formatNumber((seconds[i] / total) * 100)}%</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>
  );
}

function zoneRange(z: { from: number; to: number }, maxHr: number) {
  const from = Math.ceil(z.from * maxHr), to = Math.ceil(z.to * maxHr) - 1;
  if (z.from === 0) return `fino a ${to}`;
  return z.to === Infinity ? `da ${from}` : `${from}-${to}`;
}
