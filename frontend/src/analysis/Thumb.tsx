import { useMemo } from "react";

/** Sagoma del percorso che si disegna quando il contenitore ha la classe "in". */
export default function Thumb({ route }: { route: [number, number][] }) {
  const { path, box } = useMemo(() => {
    const shrink = Math.cos((route[0][0] * Math.PI) / 180);
    const xy = route.map(([lat, lng]) => [lng * shrink, -lat]);
    const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const scale = 100 / (Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1);
    const pts = xy.map(([x, y]) => `${((x - x0) * scale).toFixed(1)},${((y - y0) * scale).toFixed(1)}`);
    const w = (Math.max(...xs) - x0) * scale, h = (Math.max(...ys) - y0) * scale;
    return { path: `M${pts.join("L")}`, box: `-4 -4 ${w + 8} ${h + 8}` };
  }, [route]);
  return (
    <svg viewBox={box} preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      <path className="an-draw" d={path} pathLength={1} vectorEffect="none" />
    </svg>
  );
}
