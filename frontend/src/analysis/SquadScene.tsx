import { useEffect, useRef } from "react";
import { Scene, type Light } from "../design/scene";
import { savedSport } from "../lib/sport";
import { animateWhileVisible } from "./motion";

/** Il paesaggio illustrato con la squadra che corre. Un clic su un corridore lo fa saltare. */
export default function SquadScene({ light, count = 5 }: { light: Light; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const s = new Scene(canvas);
    scene.current = s;
    s.keys = [light];
    s.setSport(savedSport());
    s.setSquad(Array.from({ length: count }, (_, i) => i + 1));
    s.setPosition(0);
    const resize = new ResizeObserver(() => s.resize());
    resize.observe(canvas);
    const stop = animateWhileVisible(canvas, (dt) => s.frame(dt));
    return () => { stop(); resize.disconnect(); };
  }, [light, count]);
  return (
    <canvas
      ref={ref} className="an-scene" aria-hidden="true"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        scene.current?.poke(e.clientX - r.left, e.clientY - r.top);
      }}
    />
  );
}
