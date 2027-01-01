import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { niceTicks } from "./aggregate";
import { useSeen } from "./motion";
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
  /** Testo dentro la barra, quando ci sta. */
  formatValue: (v: number) => string;
  formatY: (v: number) => string;
  tooltip: (i: number) => ReactNode;
  /** Ultima colonna = periodo in corso. */
  current?: boolean;
  height?: number;
};

const STUB = 10;

export function ColumnChart({ label, data, formatValue, formatY, tooltip, current, height = 300 }: ColumnProps) {
  const { ref, width } = useWidth();
  const { ref: seenRef, seen } = useSeen<HTMLDivElement>();
  const gradient = useId();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const wide = width / data.length >= 46; // c'è posto per il valore dentro la barra
  const left = wide ? 0 : M.left;
  const innerW = Math.max(width - left, 0);
  const innerH = height - M.top - 28;
  const band = innerW / data.length;
  const barW = Math.min(76, Math.max(band - (wide ? 9 : 3), 2));
  const y = (v: number) => M.top + innerH * (1 - v / max);
  const every = Math.ceil(data.length / Math.max(1, Math.floor(innerW / 76)));
  const last = data.length - 1;

  return (
    <div ref={seenRef} className={seen ? "in" : ""}>
      <div className="an-chart" ref={ref}>
        {width > 0 && (
          <svg
            height={height} role="img" aria-label={label} tabIndex={0}
            onPointerLeave={() => setHover(null)}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => { const i = moveIndex(e, hover, data.length); if (i !== undefined) setHover(i); }}
          >
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--hot-2)" /><stop offset="1" stopColor="var(--hot)" />
            </linearGradient>
            {!wide && niceTicks(0, max, 4).map((t) => (
              <g key={t}>
                <line x1={left} x2={width} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text x={left - 10} y={y(t) + 4} textAnchor="end">{formatY(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = left + band * i + (band - barW) / 2;
              const h = d.value > 0 ? Math.max(innerH * (d.value / max), 4) : STUB;
              const top = M.top + innerH - h;
              const radius = Math.min(wide ? 14 : 5, barW / 2, h / 2);
              return (
                <g key={i} style={{ "--d": `${Math.min(i * 0.05, 0.9)}s` } as CSSProperties}>
                  <rect
                    className={d.value > 0 ? "an-col" : undefined}
                    x={x} y={top} width={barW} height={h} rx={radius}
                    fill={d.value > 0 ? `url(#${gradient})` : "var(--stub)"}
                    opacity={hover == null || hover === i ? 1 : 0.5}
                  />
                  {wide && d.value > 0 && h > 32 && (
                    <text className="an-in an-dot" x={x + barW / 2} y={top + 24} textAnchor="middle">{formatValue(d.value)}</text>
                  )}
                  {(current ? last - i : i) % every === 0 && (
                    <text className={current && i === last ? "an-now" : undefined} x={left + band * (i + 0.5)} y={height - 4} textAnchor="middle">{d.label}</text>
                  )}
                  <rect
                    x={left + band * i} y={M.top} width={band} height={innerH} fill="transparent"
                    onPointerMove={() => setHover(i)}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {hover != null && data[hover] && (
          <Tooltip x={left + band * (hover + 0.5)} width={width}>{tooltip(hover)}</Tooltip>
        )}
      </div>
    </div>
  );
}

export type Line = {
  ys: Series;
  color: string;
  /** Con un secondo colore la linea sfuma dall'inizio alla fine. */
  to?: string;
  area?: boolean;
};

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
  /** Margine minimo per misure piccole, sotto l'unità. */
  tight?: boolean;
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
  label, xs, lines = [], dots, xTicks, formatY, invert, time, zero, robust, tight,
  height = 240, hover, onHover, onSelect, tooltip, highlight,
}: LineProps) {
  const { ref, width } = useWidth();
  const clip = useId();
  const { ref: seenRef, seen } = useSeen<HTMLDivElement>();
  const values = [...lines.map((l) => l.ys), ...(dots ? [dots.ys] : [])]
    .flat().filter((v): v is number => v != null).sort((a, b) => a - b);
  if (!values.length) return <p className="an-mut">Nessun dato.</p>;

  const cut = robust ? Math.floor(values.length * 0.02) : 0;
  let lo = zero ? 0 : values[cut];
  let hi = values[values.length - 1 - cut];
  const pad = Math.max((hi - lo) * 0.08, time ? 5 : tight ? 0.02 : 1);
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
    <div ref={seenRef} className={seen ? "in" : ""}><div className="an-chart" ref={ref}>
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
              width={Math.max(x(highlight[1]) - x(highlight[0]), 1)} rx={8} fill="var(--hot)" opacity={0.14}
            />
          )}
          {niceTicks(lo, hi, 4, time).map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
              <text x={M.left - 8} y={y(t) + 4} textAnchor="end">{formatY(t)}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t.value} x={x(t.value)} y={height - 6} textAnchor="middle">{t.label}</text>
          ))}
          <g clipPath={`url(#${clip})`}>
            {dots?.ys.map((v, i) => v != null && (
              <circle
                key={i} className="an-dot" style={{ "--d": `${(i / xs.length) * 1.4}s` } as CSSProperties} cx={x(xs[i])} cy={y(v)} r={active === i ? 8 : 5}
                fill={dots.color} stroke="var(--surface, #fff)" strokeWidth={2}
              />
            ))}
            {lines.map((line, li) => {
              const paint = line.to ? `url(#${clip}-${li})` : line.color;
              return (
                <g key={li}>
                  {line.to && (
                    <linearGradient id={`${clip}-${li}`} gradientUnits="userSpaceOnUse" x1={M.left} x2={width - M.right} y1="0" y2="0">
                      <stop offset="0" stopColor={line.color} /><stop offset="1" stopColor={line.to} />
                    </linearGradient>
                  )}
                  {segments(line.ys).map((pts, si) => (
                    <g key={si}>
                      {line.area && (
                        <polygon
                          className="an-dot" opacity={0.9}
                          points={`${pts[0].split(",")[0]},${baseline} ${pts.join(" ")} ${pts[pts.length - 1].split(",")[0]},${baseline}`}
                          fill={paint} fillOpacity={0.2}
                        />
                      )}
                      <polyline
                        className="an-draw" pathLength={1} points={pts.join(" ")} fill="none" stroke={paint} strokeWidth={3}
                        strokeLinejoin="round" strokeLinecap="round"
                      />
                    </g>
                  ))}
                </g>
              );
            })}
          </g>
          {active != null && (
            <g pointerEvents="none">
              <line x1={x(xs[active])} x2={x(xs[active])} y1={M.top} y2={baseline} stroke="currentColor" />
              <g clipPath={`url(#${clip})`}>
                {lines.map((l, i) => l.ys[active] != null && (
                  <circle
                    key={i} cx={x(xs[active])} cy={y(l.ys[active]!)} r={6}
                    fill={l.to ?? l.color} stroke="var(--surface, #fff)" strokeWidth={2}
                  />
                ))}
              </g>
            </g>
          )}
        </svg>
      )}
      {tooltip && active != null && <Tooltip x={x(xs[active])} width={width}>{tooltip(active)}</Tooltip>}
    </div></div>
  );
}

type CardProps = {
  title: string;
  subtitle?: string;
  className?: string;
  action?: ReactNode;
  /** Gli stessi dati del grafico in forma di tabella. */
  table?: { headers: string[]; rows: (string | number)[][] };
  children: ReactNode;
};

export function ChartCard({ title, subtitle, className = "", action, table, children }: CardProps) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={className}>
      <div className="an-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="an-mut">{subtitle}</p>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {table && (
            <button className="an-text" onClick={() => setAsTable(!asTable)}>
              {asTable ? "Torna al grafico" : "Vedi i numeri"}
            </button>
          )}
          {action}
        </div>
      </div>
      {asTable && table ? (
        <div className="an-scroll" style={{ maxHeight: 300 }}>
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

export function Pills<T extends string>({ label, options, value, onChange, className = "" }: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={`an-pills ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}
