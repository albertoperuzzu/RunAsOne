import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { niceTicks } from "./aggregate";
import type { Series } from "./types";

const M = { top: 10, right: 14, bottom: 24, left: 52 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const style = x > width / 2 ? { right: width - x + 12, top: 8 } : { left: x + 12, top: 8 };
  return <div className="an-tip" style={style}>{children}</div>;
}

const moveIndex = (e: KeyboardEvent, current: number | null, count: number) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return undefined;
  e.preventDefault();
  if (current == null) return 0;
  return Math.max(0, Math.min(count - 1, current + (e.key === "ArrowRight" ? 1 : -1)));
};

type ColumnProps = {
  label: string;
  data: { label: string; value: number }[];
  formatY: (v: number) => string;
  tooltip: (i: number) => ReactNode;
  time?: boolean;
  height?: number;
};

export function ColumnChart({ label, data, formatY, tooltip, time, height = 240 }: ColumnProps) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const step = niceTicks(0, max, 4, time);
  const top = Math.max(max, step[step.length - 1]);
  const innerW = Math.max(width - M.left - M.right, 0);
  const innerH = height - M.top - M.bottom;
  const band = innerW / data.length;
  const barW = Math.min(24, Math.max(band - 2, 1));
  const y = (v: number) => M.top + innerH * (1 - v / top);
  const every = Math.ceil(data.length / Math.max(1, Math.floor(innerW / 64)));

  return (
    <div className="an-chart" ref={ref}>
      {width > 0 && (
        <svg
          height={height} role="img" aria-label={label} tabIndex={0}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => { const i = moveIndex(e, hover, data.length); if (i !== undefined) setHover(i); }}
        >
          {step.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke="var(--an-grid)" />
              <text x={M.left - 8} y={y(t) + 4} textAnchor="end">{formatY(t)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = M.left + band * i + (band - barW) / 2;
            const h = M.top + innerH - y(d.value);
            const r = Math.min(4, h, barW / 2);
            return (
              <g key={i}>
                {d.value > 0 && (
                  <path
                    d={`M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}v${h - r}z`}
                    fill="var(--an-1)" opacity={hover == null || hover === i ? 1 : 0.45}
                  />
                )}
                {i % every === 0 && (
                  <text x={M.left + band * (i + 0.5)} y={height - 6} textAnchor="middle">{d.label}</text>
                )}
                <rect
                  x={M.left + band * i} y={M.top} width={band} height={innerH} fill="transparent"
                  onPointerMove={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hover != null && data[hover] && (
        <Tooltip x={M.left + band * (hover + 0.5)} width={width}>{tooltip(hover)}</Tooltip>
      )}
    </div>
  );
}

export type Line = { ys: Series; color: string; area?: boolean };

type LineProps = {
  label: string;
  xs: number[];
  lines?: Line[];
  dots?: { ys: Series; color: string };
  xTicks: { value: number; label: string }[];
  formatY: (v: number) => string;
  /** Valori bassi in alto: nei ritmi "più veloce" sta sopra. */
  invert?: boolean;
  time?: boolean;
  /** Parte da zero invece che dal minimo dei dati. */
  zero?: boolean;
  /** Ignora il 2% di valori estremi nel calcolo della scala (soste, picchi GPS). */
  robust?: boolean;
  height?: number;
  hover: number | null;
  onHover: (i: number | null) => void;
  onSelect?: (i: number) => void;
  tooltip?: (i: number) => ReactNode;
  highlight?: [number, number] | null;
};

export function LineChart({
  label, xs, lines = [], dots, xTicks, formatY, invert, time, zero, robust,
  height = 240, hover, onHover, onSelect, tooltip, highlight,
}: LineProps) {
  const { ref, width } = useWidth();
  const clip = useId();
  const values = [...lines.map((l) => l.ys), ...(dots ? [dots.ys] : [])]
    .flat().filter((v): v is number => v != null).sort((a, b) => a - b);
  if (!values.length) return <p className="an-muted">Nessun dato.</p>;

  const cut = robust ? Math.floor(values.length * 0.02) : 0;
  let lo = zero ? 0 : values[cut];
  let hi = values[values.length - 1 - cut];
  const pad = Math.max((hi - lo) * 0.08, time ? 5 : 1);
  hi += pad;
  if (!zero) lo -= pad;

  const x0 = xs[0];
  const span = xs[xs.length - 1] - x0 || 1;
  const innerW = Math.max(width - M.left - M.right, 0);
  const innerH = height - M.top - M.bottom;
  const x = (v: number) => M.left + ((v - x0) / span) * innerW;
  const y = (v: number) => {
    const f = (v - lo) / (hi - lo);
    return M.top + innerH * (invert ? f : 1 - f);
  };
  const baseline = M.top + innerH;

  const segments = (ys: Series) => {
    const out: string[][] = [];
    let current: string[] | null = null;
    ys.forEach((v, i) => {
      if (v == null) { current = null; return; }
      if (!current) out.push((current = []));
      current.push(`${x(xs[i]).toFixed(1)},${y(v).toFixed(1)}`);
    });
    return out;
  };

  const nearest = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const target = x0 + ((px - M.left) / innerW) * span;
    let a = 0, b = xs.length - 1;
    while (b - a > 1) { const mid = (a + b) >> 1; if (xs[mid] < target) a = mid; else b = mid; }
    return target - xs[a] < xs[b] - target ? a : b;
  };
  const active = hover != null && hover < xs.length ? hover : null;

  return (
    <div className="an-chart" ref={ref}>
      {width > 0 && (
        <svg
          height={height} role="img" aria-label={label} tabIndex={0}
          style={{ cursor: onSelect ? "pointer" : "crosshair", touchAction: "pan-y" }}
          onPointerMove={(e) => onHover(nearest(e))}
          onPointerLeave={() => onHover(null)}
          onBlur={() => onHover(null)}
          onClick={(e) => onSelect?.(nearest(e as unknown as PointerEvent<SVGSVGElement>))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && active != null) onSelect?.(active);
            const i = moveIndex(e, active, xs.length);
            if (i !== undefined) onHover(i);
          }}
        >
          <clipPath id={clip}>
            <rect x={M.left - 6} y={M.top - 6} width={innerW + 12} height={innerH + 12} />
          </clipPath>
          {highlight && (
            <rect
              x={x(highlight[0])} y={M.top} height={innerH}
              width={Math.max(x(highlight[1]) - x(highlight[0]), 1)} fill="var(--an-1)" opacity={0.1}
            />
          )}
          {niceTicks(lo, hi, 4, time).map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke="var(--an-grid)" />
              <text x={M.left - 8} y={y(t) + 4} textAnchor="end">{formatY(t)}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t.value} x={x(t.value)} y={height - 6} textAnchor="middle">{t.label}</text>
          ))}
          <g clipPath={`url(#${clip})`}>
            {lines.map((line, li) => segments(line.ys).map((pts, si) => (
              <g key={`${li}-${si}`}>
                {line.area && (
                  <polygon
                    points={`${pts[0].split(",")[0]},${baseline} ${pts.join(" ")} ${pts[pts.length - 1].split(",")[0]},${baseline}`}
                    fill={line.color} opacity={0.1}
                  />
                )}
                <polyline
                  points={pts.join(" ")} fill="none" stroke={line.color} strokeWidth={2}
                  strokeLinejoin="round" strokeLinecap="round"
                />
              </g>
            )))}
            {dots?.ys.map((v, i) => v != null && (
              <circle
                key={i} cx={x(xs[i])} cy={y(v)} r={active === i ? 6 : 4}
                fill={dots.color} stroke="var(--an-surface)" strokeWidth={2}
              />
            ))}
          </g>
          {active != null && (
            <g pointerEvents="none">
              <line x1={x(xs[active])} x2={x(xs[active])} y1={M.top} y2={baseline} stroke="var(--an-ink-2)" />
              <g clipPath={`url(#${clip})`}>
                {lines.map((l, i) => l.ys[active] != null && (
                  <circle
                    key={i} cx={x(xs[active])} cy={y(l.ys[active]!)} r={4}
                    fill={l.color} stroke="var(--an-surface)" strokeWidth={2}
                  />
                ))}
              </g>
            </g>
          )}
        </svg>
      )}
      {tooltip && active != null && <Tooltip x={x(xs[active])} width={width}>{tooltip(active)}</Tooltip>}
    </div>
  );
}

type CardProps = {
  title: string;
  subtitle?: string;
  className?: string;
  /** Gli stessi dati del grafico in forma di tabella. */
  table?: { headers: string[]; rows: (string | number)[][] };
  children: ReactNode;
};

export function ChartCard({ title, subtitle, className = "", table, children }: CardProps) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`an-card ${className}`}>
      <div className="an-card-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="an-muted">{subtitle}</p>}
        </div>
        {table && (
          <button className="an-text-btn" onClick={() => setAsTable(!asTable)}>
            {asTable ? "Mostra grafico" : "Mostra tabella"}
          </button>
        )}
      </div>
      {asTable && table ? (
        <div className="an-scroll" style={{ maxHeight: 280 }}>
          <table className="an-table">
            <thead><tr>{table.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="an-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}
