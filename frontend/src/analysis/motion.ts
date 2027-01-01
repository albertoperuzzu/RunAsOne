import { useEffect, useRef, useState } from "react";
import type { Light } from "../design/scene";

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** true dalla prima volta che l'elemento entra nello schermo: avvia le animazioni d'ingresso. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setSeen(true); observer.disconnect(); }
    }, { rootMargin: "0px 0px -60px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, seen };
}

/** Larghezza disponibile, per disegnare i grafici a misura. */
export function useWidth() {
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

/** Numero che sale fino al valore; quando il valore cambia riparte da quello mostrato. */
export function useCount(target: number, ms = 1300) {
  const [value, setValue] = useState(() => (calm() ? target : 0));
  const shown = useRef(value);
  useEffect(() => {
    const from = shown.current, start = performance.now();
    const duration = calm() ? 0 : ms;
    let id = 0;
    const tick = (now: number) => {
      const k = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      shown.current = from + (target - from) * (1 - (1 - k) ** 4);
      setValue(shown.current);
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [target, ms]);
  return value;
}

/** Chiama draw(dt) a ogni fotogramma, solo finché il canvas è visibile. */
export function animateWhileVisible(canvas: HTMLCanvasElement, draw: (dt: number) => void) {
  let id = 0, last = 0;
  const tick = (now: number) => {
    draw(last ? (now - last) / 1000 : 0);
    last = now;
    id = requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(id);
    last = 0;
    if (entry.isIntersecting) id = requestAnimationFrame(tick);
  });
  observer.observe(canvas);
  return () => { observer.disconnect(); cancelAnimationFrame(id); };
}

export function lightAt(date: Date): Light {
  const h = date.getHours();
  return h >= 5 && h < 8 ? "alba" : h >= 8 && h < 16 ? "mattina" : h >= 16 && h < 20 ? "tramonto" : "notte";
}
