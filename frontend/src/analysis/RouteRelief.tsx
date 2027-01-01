import { useEffect, useRef } from "react";
import { animateWhileVisible, calm } from "./motion";

export type ReliefPoint = { lat: number; lng: number; altitude: number | null; d: number; i: number };

const YELLOW = [255, 225, 77], HOT = [255, 75, 43], WHITE = [255, 255, 255];
const COOL = [255, 246, 184], WARM = [255, 177, 61], FIRE = [255, 46, 18];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c: number[], a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
const MAX_POINTS = 260;

type P3 = { x: number; y: number; h: number; d: number; i: number };

/** Da coordinate a un quadrato centrato di lato ~2, con h = quota da 0 a 1. */
function project(points: ReliefPoint[]): P3[] {
  const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const used = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const range = (values: number[]) => [Math.min(...values), Math.max(...values)];
  const [south, north] = range(used.map((p) => p.lat));
  const [west, east] = range(used.map((p) => p.lng));
  const shrink = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const size = Math.max(north - south, (east - west) * shrink) / 2 || 1;
  const altitudes = used.map((p) => p.altitude).filter((v): v is number => v != null);
  const [low, high] = altitudes.length ? range(altitudes) : [0, 0];
  // Sotto i 30 m di escursione il rilievo resta basso: un percorso piatto deve sembrare piatto
  const span = Math.max(high - low, 30);
  return used.map((p) => ({
    x: (((p.lng - (west + east) / 2) * shrink) / size) * 1.05,
    y: (-(p.lat - (south + north) / 2) / size) * 1.05,
    h: p.altitude == null ? 0 : (p.altitude - low) / span,
    d: p.d,
    i: p.i,
  }));
}

/** Percorso in 3D con la quota vera: si disegna da solo, ruota e si gira trascinandolo.
 *  È collegato ai grafici: at è il punto sotto il cursore, span il tratto evidenziato. */
export default function RouteRelief({ points, heat, at, span, play }: {
  points: ReliefPoint[];
  /** Intensità da 0 a 1 per ogni campione: colora il percorso. Senza, il colore segue l'avanzamento. */
  heat: (number | null)[] | null;
  at: number | null; span: [number, number] | null; play: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ at, span, heat });
  useEffect(() => { live.current = { at, span, heat }; }, [at, span, heat]);

  useEffect(() => {
    const canvas = ref.current!, g = canvas.getContext("2d")!;
    const pts = project(points), still = calm();
    let rot = -0.5, spin = 0.22, progress = still ? 1 : 0, last: number | null = null;

    const down = (e: PointerEvent) => { last = e.clientX; canvas.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (last == null) return;
      const delta = (e.clientX - last) * 0.008;
      rot -= delta;
      spin = Math.max(-5, Math.min(5, -delta * 40));
      last = e.clientX;
    };
    const up = () => { last = null; };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    const stop = animateWhileVisible(canvas, (elapsed) => {
      const W = canvas.clientWidth, H = canvas.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2);
      if (!W) return;
      if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
        canvas.width = Math.round(W * ratio);
        canvas.height = Math.round(H * ratio);
      }
      const dt = Math.min(elapsed, 0.05);
      const { at, span, heat } = live.current;
      progress = Math.min(1, progress + dt / 2.6);
      // Mentre si leggono i grafici il percorso sta fermo, altrimenti il punto scappa
      const target = still || at != null || span ? 0 : 0.22;
      spin += (target - spin) * (1 - Math.exp(-dt * (target ? 1.6 : 6)));
      if (last == null) rot += spin * dt;

      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, W, H);
      const size = Math.min(W * 0.4, H * 0.66), cos = Math.cos(rot), sin = Math.sin(rot);
      const place = (x: number, y: number, z: number) => {
        const X = x * cos - y * sin, Y = x * sin + y * cos, k = 1 / (1 - Y * 0.24);
        return { x: W / 2 + X * size * k, y: H * 0.6 + Y * size * 0.5 * k - z * k, depth: Y };
      };
      for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
        const r = Math.hypot(i, j) / 6;
        if (r > 1.05) continue;
        const q = place(i * 0.23, j * 0.23, 0);
        g.fillStyle = `rgba(255,255,255,${0.26 * (1.1 - r)})`;
        g.beginPath(); g.arc(q.x, q.y, 1.5, 0, 7); g.fill();
      }

      const wall = (p: P3) => 14 + p.h * H * 0.2;
      const n = pts.length - 1, drawn = Math.max(1, Math.round(n * (1 - (1 - progress) ** 2.2)));
      const ground = pts.map((p) => place(p.x, p.y, 0)), top = pts.map((p) => place(p.x, p.y, wall(p)));
      const order = Array.from({ length: drawn }, (_, i) => i)
        .sort((a, b) => ground[a].depth + ground[a + 1].depth - ground[b].depth - ground[b + 1].depth);
      g.lineCap = "round";
      for (const i of order) {
        const inside = span && pts[i].d >= span[0] && pts[i].d <= span[1];
        const k = heat ? heat[pts[i].i] : null;
        const base = !heat ? mix(YELLOW, HOT, i / n) : k == null ? [150, 150, 165] : k < 0.45 ? mix(COOL, WARM, k / 0.45) : mix(WARM, FIRE, (k - 0.45) / 0.55);
        const color = inside ? WHITE : base;
        g.fillStyle = css(color, inside ? 0.6 : span ? 0.16 : 0.34);
        g.beginPath();
        g.moveTo(ground[i].x, ground[i].y); g.lineTo(ground[i + 1].x, ground[i + 1].y);
        g.lineTo(top[i + 1].x, top[i + 1].y); g.lineTo(top[i].x, top[i].y);
        g.fill();
        g.strokeStyle = css(color);
        g.lineWidth = inside ? 7 : 4.5;
        g.beginPath(); g.moveTo(top[i].x, top[i].y); g.lineTo(top[i + 1].x, top[i + 1].y); g.stroke();
      }

      let index = drawn;
      if (at != null) {
        index = pts.findIndex((p) => p.d >= at);
        if (index < 0) index = n;
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(ground[index].x, ground[index].y); g.lineTo(top[index].x, top[index].y); g.stroke();
      }
      const head = top[index], pulse = still ? 0 : (performance.now() / 900) % 1;
      g.fillStyle = `rgba(255,255,255,${0.4 * (1 - pulse)})`;
      g.beginPath(); g.arc(head.x, head.y, 9 + pulse * 15, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(head.x, head.y, 8, 0, 7); g.fill();
      g.fillStyle = css(HOT); g.beginPath(); g.arc(head.x, head.y, 4, 0, 7); g.fill();
    });
    return () => {
      stop();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
    };
  }, [points, play]);

  return <canvas ref={ref} className="an-relief" role="img" aria-label="Percorso in 3D, trascina per girarlo" />;
}
