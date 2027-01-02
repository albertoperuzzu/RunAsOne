import { useEffect, useRef } from "react";
import { avatar, Scene, type Light, type Sport } from "./scene";
import { realPhoto } from "../lib/api";

/** Ogni quanto ridisegnare: solo quando il canvas è visibile e la pagina è in primo piano. */
export function useFrames(ref: React.RefObject<HTMLCanvasElement | null>, draw: (dt: number) => void) {
  const fn = useRef(draw);
  useEffect(() => {
    fn.current = draw;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let id = 0, last = performance.now(), on = false;
    const tick = (t: number) => {
      fn.current((t - last) / 1000);
      last = t;
      id = requestAnimationFrame(tick);
    };
    const seen = new IntersectionObserver(([e]) => {
      if (e.isIntersecting === on) return;
      on = e.isIntersecting;
      if (on) {
        last = performance.now();
        id = requestAnimationFrame(tick);
      } else cancelAnimationFrame(id);
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(id);
    };
  }, [ref]);
}

type Props = {
  lights: Light[];
  ids: number[];
  /** Paesaggio e personaggi; se cambia, una scena sfuma nell'altra. */
  sport?: Sport;
  compact?: boolean;
  foot?: number;
  zoom?: number;
  /** Riceve la scena, per spostare la luce e far saltare i corridori. */
  onReady?: (scene: Scene) => void;
};

export function RunnerScene({ lights, ids, sport = "run", compact = false, foot = 62, zoom = 1, onReady }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const ready = useRef(onReady);
  const keys = lights.join(), squad = ids.join();

  useEffect(() => {
    const s = new Scene(ref.current!, { compact, foot });
    scene.current = s;
    const size = new ResizeObserver(() => s.resize());
    size.observe(ref.current!);
    ready.current?.(s);
    return () => size.disconnect();
  }, [compact, foot]);

  useEffect(() => {
    const s = scene.current!;
    s.keys = keys.split(",") as Light[];
    s.setPosition(0);
  }, [keys, compact, foot]);
  useEffect(() => scene.current!.setSquad(squad ? squad.split(",").map(Number) : []), [squad, compact, foot]);
  useEffect(() => scene.current!.setSport(sport), [sport, compact, foot]);
  useEffect(() => {
    scene.current!.zoomTo = zoom;
  }, [zoom, compact, foot]);

  useFrames(ref, (dt) => scene.current?.frame(dt));
  return <canvas ref={ref} aria-hidden="true" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); scene.current?.poke(e.clientX - r.left, e.clientY - r.top); }} />;
}

/** Volto di una persona: la sua foto, oppure il suo personaggio illustrato. */
export function Face({ id, photo, size = 44, name = "" }: { id: number; photo?: string | null; size?: number; name?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const src = realPhoto(photo);
  useEffect(() => {
    if (ref.current) avatar(ref.current, id);
  }, [id, src]);
  const style = { "--s": `${size}px` } as React.CSSProperties;
  return src ? <img className="r-face" style={style} src={src} alt={name} /> : <canvas ref={ref} className="r-face" style={style} width={size * 3} height={size * 3} role={name ? "img" : undefined} aria-label={name || undefined} aria-hidden={name ? undefined : true} />;
}

export function Crew({ ids, size = 44 }: { ids: number[]; size?: number }) {
  return (
    <div className="r-crew">
      {ids.slice(0, 5).map((id) => <Face key={id} id={id} size={size} />)}
      {ids.length > 5 && <span>+{ids.length - 5}</span>}
    </div>
  );
}
