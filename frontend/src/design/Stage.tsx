import { useEffect, useRef, useState, type ReactNode } from "react";
import { RunnerScene } from "./Runners";
import { groundColor, type Light, type Scene } from "./scene";

const SQUAD = [1, 2, 3, 4, 5];

/**
 * Scena a tutto schermo. Quando cambiano luce o spazio sotto la strada, la scena
 * ci arriva per gradi invece di ripartire.
 */
export default function Stage({ light, ids = SQUAD, foot = 120, rush = false, className = "", children }: { light: Light; ids?: number[]; foot?: number; rush?: boolean; className?: string; children: ReactNode }) {
  const scene = useRef<Scene | null>(null);
  const [first] = useState({ lights: [light], foot });
  const from = useRef(light);

  useEffect(() => {
    const s = scene.current!, start = from.current, foot0 = s.foot;
    if (start === light && foot0 === foot) return;
    s.keys = [start, light];
    from.current = light;
    const t0 = performance.now();
    let id = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 900)), e = k * k * (3 - 2 * k);
      s.setPosition(e);
      s.foot = foot0 + (foot - foot0) * e;
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [light, foot]);
  useEffect(() => {
    if (rush) scene.current!.cheer();
  }, [rush]);

  return (
    <div className={`r-gate ${className}`} style={{ background: groundColor(light) }}>
      <RunnerScene lights={first.lights} foot={first.foot} ids={ids} zoom={rush ? 1.28 : 1} onReady={(s) => { scene.current = s; }} />
      <main>{children}</main>
    </div>
  );
}

/** Pettorale: la superficie su cui si scrive e si legge in queste schermate. */
export function Tag({ state = "", children }: { state?: "" | "no" | "go"; children: ReactNode }) {
  return <section className={`r-tag ${state}`}><i /><i /><i /><i />{children}</section>;
}
