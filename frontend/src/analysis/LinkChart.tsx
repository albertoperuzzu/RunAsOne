import { useId, useMemo, useState, type CSSProperties } from "react";
import { niceTicks } from "./aggregate";
import { Tooltip } from "./charts";
import { linearFit, strength, type Measure } from "./link";
import { useSeen, useWidth } from "./motion";

const M = { top: 12, right: 18, bottom: 30, left: 56 };
const SHADES = ["#ffb478", "#ff8a3c", "#f4501f", "#c22a14", "#6f1309"]; // dal valore più basso al più alto
const STRENGTH = { none: "Nessun legame chiaro", weak: "Legame debole", medium: "Legame medio", strong: "Legame forte" };

export type Question = { label: string; x: string; y: string; color: string };

/** Incrocia due misure a scelta, con una terza nel colore: ogni punto è una corsa (o un tratto). */
export default function LinkChart<T>({ rows, measures, questions, name, what, onSelect, onHover, height = 330, caution }: {
  rows: T[];
  measures: Measure<T>[];
  questions: Question[];
  name: (row: T) => string;
  /** "corse" oppure "tratti" */
  what: string;
  onSelect?: (row: T) => void;
  onHover?: (row: T | null) => void;
  height?: number;
  caution: string;
}) {
  const usable = useMemo(() => measures.filter((m) => rows.filter((r) => m.get(r) != null).length >= 3), [measures, rows]);
  const has = (id: string) => usable.some((m) => m.id === id);
  const asked = questions.filter((q) => has(q.x) && has(q.y));
  const [pick, setPick] = useState<Question | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const { ref, width } = useWidth();
  const { ref: seenRef, seen } = useSeen<HTMLDivElement>();
  const clip = useId();

  // Cambiando filtri una misura può sparire: si torna alla prima domanda possibile
  const choice = useMemo(() => {
    const has = (id: string) => usable.some((m) => m.id === id);
    if (pick && has(pick.x) && has(pick.y)) return pick;
    return questions.find((q) => has(q.x) && has(q.y))
      ?? (usable.length > 1 ? { label: "", x: usable[0].id, y: usable[1].id, color: "" } : null);
  }, [usable, questions, pick]);
  const data = useMemo(() => {
    if (!choice) return null;
    const x = usable.find((m) => m.id === choice.x)!, y = usable.find((m) => m.id === choice.y)!;
    const c = usable.find((m) => m.id === choice.color);
    const points = rows.flatMap((row) => {
      const a = x.get(row), b = y.get(row);
      return a == null || b == null ? [] : [{ row, x: a, y: b, c: c?.get(row) ?? null }];
    });
    const shades = points.flatMap((p) => (p.c == null ? [] : [p.c])).sort((a, b) => a - b);
    return { x, y, c, points, fit: linearFit(points.map((p) => p.x), points.map((p) => p.y)), low: shades[0], high: shades[shades.length - 1] };
  }, [usable, rows, choice]);

  if (!choice || !data || data.points.length < 3) {
    return <p className="an-mut">Servono almeno tre {what} con due misure in comune.</p>;
  }
  const { x, y, c, points, fit, low, high } = data;
  const range = (values: number[], m: Measure<T>) => {
    const lo = Math.min(...values), hi = Math.max(...values), pad = (hi - lo) * 0.07 || 1;
    return { lo: lo - pad, hi: hi + pad, invert: m.invert };
  };
  const rx = range(points.map((p) => p.x), x), ry = range(points.map((p) => p.y), y);
  const innerW = Math.max(width - M.left - M.right, 0), innerH = height - M.top - M.bottom;
  const part = (v: number, r: typeof rx) => { const f = (v - r.lo) / (r.hi - r.lo); return r.invert ? 1 - f : f; };
  const px = (v: number) => M.left + innerW * part(v, rx);
  const py = (v: number) => M.top + innerH * (1 - part(v, ry));
  const shade = (v: number | null) => (v == null || !(high > low) ? "#ff6a33" : SHADES[Math.min(4, Math.floor(((v - low) / (high - low)) * 5))]);
  const level = fit && strength(fit);
  const show = (i: number | null) => { setHover(i); onHover?.(i == null ? null : points[i].row); };
  const nearest = (mx: number, my: number) => {
    let best: number | null = null, d = 34 ** 2;
    points.forEach((p, i) => { const q = (px(p.x) - mx) ** 2 + (py(p.y) - my) ** 2; if (q < d) { d = q; best = i; } });
    return best;
  };
  const set = (key: "x" | "y" | "color", v: string) => { show(null); setPick({ ...choice, label: "", [key]: v }); };
  const select = (key: "x" | "y" | "color", label: string) => (
    <label>{label}
      <select value={has(choice[key]) ? choice[key] : ""} onChange={(e) => set(key, e.target.value)}>
        {key === "color" && <option value="">Nessuno</option>}
        {usable.map((m) => <option key={m.id} value={m.id} disabled={(key === "x" && m.id === choice.y) || (key === "y" && m.id === choice.x)}>{m.label}</option>)}
      </select>
    </label>
  );
  const point = hover == null ? null : points[hover];

  return (
    <div ref={seenRef} className={seen ? "in" : ""}>
      <div className="an-ask">
        {asked.map((q) => (
          <button key={q.label} aria-pressed={q.x === choice.x && q.y === choice.y} onClick={() => { show(null); setPick(q); }}>{q.label}</button>
        ))}
      </div>
      <div className="an-axes">{select("y", "Verticale")}{select("x", "Orizzontale")}{select("color", "Colore")}</div>
      <div className="an-chart" ref={ref}>
        {width > 0 && (
          <svg
            height={height} role="img" aria-label={`${y.label} e ${x.label}, ${points.length} ${what}`} tabIndex={0}
            style={{ cursor: point && onSelect ? "pointer" : "default", touchAction: "pan-y" }}
            onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); show(nearest(e.clientX - b.left, e.clientY - b.top)); }}
            onPointerLeave={() => show(null)} onBlur={() => show(null)}
            onClick={() => point && onSelect?.(point.row)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && point) onSelect?.(point.row);
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              show(hover == null ? 0 : Math.max(0, Math.min(points.length - 1, hover + (e.key === "ArrowRight" ? 1 : -1))));
            }}
          >
            <clipPath id={clip}><rect x={M.left} y={M.top} width={innerW} height={innerH} /></clipPath>
            {niceTicks(ry.lo, ry.hi, 6, y.time).map((t) => (
              <g key={t}><line x1={M.left} x2={width - M.right} y1={py(t)} y2={py(t)} stroke="var(--line)" /><text x={M.left - 8} y={py(t) + 4} textAnchor="end">{(y.axis ?? y.format)(t)}</text></g>
            ))}
            {niceTicks(rx.lo, rx.hi, Math.max(2, Math.floor(innerW / 130)), x.time).map((t) => (
              <text key={t} x={px(t)} y={height - 8} textAnchor="middle">{(x.axis ?? x.format)(t)}</text>
            ))}
            {fit && level !== "none" && (
              <line
                clipPath={`url(#${clip})`} stroke="var(--ink)" strokeWidth={2.5} strokeDasharray="2 7" strokeLinecap="round"
                x1={px(rx.lo)} y1={py(fit.intercept + fit.slope * rx.lo)} x2={px(rx.hi)} y2={py(fit.intercept + fit.slope * rx.hi)}
              />
            )}
            {points.map((p, i) => (
              <circle
                key={i} className="an-dot" style={{ "--d": `${(i / points.length) * 0.7}s` } as CSSProperties}
                cx={px(p.x)} cy={py(p.y)} r={hover === i ? 10 : 6.5} fill={shade(p.c)} stroke="#fff" strokeWidth={2}
              />
            ))}
          </svg>
        )}
        {point && (
          <Tooltip x={px(point.x)} width={width}>
            <b className="an-num">{y.format(point.y)}</b>
            <div>{x.label}: {x.format(point.x)}</div>
            {c && point.c != null && c !== x && c !== y && <div>{c.label}: {c.format(point.c)}</div>}
            <div className="an-mut">{name(point.row)}</div>
          </Tooltip>
        )}
      </div>
      <div className="an-verdict">
        <p>
          <b>{fit && level ? STRENGTH[level] : "Ancora troppo pochi dati"}</b>
          {fit && level && level !== "none" && <> {x.more}, {fit.r > 0 ? y.up : y.down}.</>}
          <span className="an-mut"> {points.length} {what}. {caution}</span>
        </p>
        {c && high > low && <span className="an-shades"><em>{c.label}</em>{c.format(low)}{SHADES.map((s) => <i key={s} style={{ background: s }} />)}{c.format(high)}</span>}
      </div>
    </div>
  );
}
