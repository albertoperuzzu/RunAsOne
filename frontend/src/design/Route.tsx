import { useEffect, useMemo, useRef } from "react";
import polyline from "@mapbox/polyline";
import { Route3D } from "./scene";
import { useFrames } from "./Runners";

/** Coordinate GPS portate in un quadrato da -1 a 1, nord in alto, al massimo ~240 punti. */
function toPlane(encoded: string): number[][] {
  const pts = polyline.decode(encoded);
  if (pts.length < 2) return [];
  const k = Math.cos((pts[0][0] * Math.PI) / 180), xy = pts.map(([lat, lng]) => [lng * k, -lat]);
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const span = (v: number[]) => v.reduce(([a, b], n) => [Math.min(a, n), Math.max(b, n)], [Infinity, -Infinity]);
  const [x0, x1] = span(xs), [y0, y1] = span(ys), half = Math.max(x1 - x0, y1 - y0) / 2 || 1;
  const step = Math.max(1, Math.floor(xy.length / 240));
  return xy.filter((_, i) => i % step === 0 || i === xy.length - 1).map(([x, y]) => [(x - (x0 + x1) / 2) / half, (y - (y0 + y1) / 2) / half]);
}

type Props = { encoded: string; from?: string; to?: string; wall?: number; replayKey?: number };

/** Percorso in 3D che si disegna da solo; si gira trascinandolo. */
export function RouteView({ encoded, from, to, wall, replayKey = 0 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const route = useRef<Route3D | null>(null);
  const pts = useMemo(() => toPlane(encoded), [encoded]);
  useEffect(() => {
    route.current = new Route3D(ref.current!, pts, { from, to, wall });
  }, [pts, from, to, wall]);
  useEffect(() => route.current?.replay(), [replayKey]);
  useFrames(ref, (dt) => route.current?.frame(dt));
  return (
    <canvas
      ref={ref}
      className="r-3d"
      role="img"
      aria-label="Percorso in 3D, trascina per girarlo"
      onPointerDown={(e) => { route.current?.grab(e.clientX); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => route.current?.drag(e.clientX)}
      onPointerUp={() => route.current?.drop()}
      onPointerCancel={() => route.current?.drop()}
    />
  );
}

const TILES = [["#c4566f", "#3a2a6e"], ["#2f8287", "#0e3d42"], ["#f08d62", "#a5607f"], ["#1673bd", "#0e3d42"]];

/** Miniatura della forma del percorso. */
export function RouteGlyph({ encoded, seed = 0 }: { encoded?: string | null; seed?: number }) {
  const d = useMemo(() => (encoded ? toPlane(encoded).map(([x, y], i) => `${i ? "L" : "M"}${(x * 23 + 38).toFixed(1)} ${(y * 23 + 38).toFixed(1)}`).join("") : ""), [encoded]);
  const [a, b] = TILES[seed % TILES.length];
  return (
    <svg className="r-glyph" viewBox="0 0 76 76" style={{ background: `radial-gradient(circle at 60% 20%, ${a}, ${b})` }} aria-hidden="true">
      {d ? <path d={d} fill="none" stroke="#ffe14d" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round" /> : <path d="M20 50c8-20 12-4 18-14s10-14 18-10" fill="none" stroke="#ffffff88" strokeWidth="3.6" strokeDasharray="1 8" strokeLinecap="round" />}
    </svg>
  );
}
