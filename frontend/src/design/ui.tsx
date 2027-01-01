import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ImagePlus, X } from "lucide-react";
import { RunnerScene } from "./Runners";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Testata illustrata e foglio: lo scheletro di ogni pagina. L'illustrazione scorre più lenta del foglio. */
export function Screen({ art, bar, head, children, height = "250px" }: { art: ReactNode; bar?: ReactNode; head?: ReactNode; children: ReactNode; height?: string }) {
  const hero = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (calm()) return;
    const move = () => {
      const y = window.scrollY, [picture, text] = hero.current!.children as unknown as HTMLElement[];
      if (y > hero.current!.offsetHeight) return;
      picture.style.transform = `translateY(${Math.max(0, y) * 0.38}px)`;
      text.style.opacity = String(Math.max(0, 1 - y / (hero.current!.offsetHeight * 0.75)));
    };
    addEventListener("scroll", move, { passive: true });
    return () => removeEventListener("scroll", move);
  }, []);
  return (
    <div className="r-page">
      <div className="r-hero" ref={hero} style={{ "--hero": height } as React.CSSProperties}>
        {art}
        <div className="r-wrap">
          <div className="r-bar">{bar}</div>
          {head}
        </div>
      </div>
      <main className="r-sheet"><div className="r-wrap">{children}</div></main>
    </div>
  );
}

export const Logo = () => <strong className="r-logo">Run<i>As</i>One</strong>;

export function BackButton({ to }: { to: string }) {
  const navigate = useNavigate();
  // Dalla notifica o da un link diretto non c'è una pagina precedente nell'app
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(to, { replace: true }));
  return <button className="r-glass" aria-label="Indietro" onClick={back}><ChevronLeft /></button>;
}

export function CountUp({ value, format, ms = 1500, run = 0 }: { value: number; format: (v: number) => string; ms?: number; run?: number }) {
  const [shown, setShown] = useState(calm() ? value : 0);
  useEffect(() => {
    let id = 0;
    const t0 = performance.now(), still = calm();
    const tick = (t: number) => {
      const k = still ? 1 : Math.min(1, Math.max(0, (t - t0) / ms));
      setShown(value * (1 - Math.pow(1 - k, 4)));
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [value, ms, run]);
  return <>{format(shown)}</>;
}

export const Loading = ({ rows = 3 }: { rows?: number }) => <div className="r-load" role="status" aria-label="Caricamento">{Array.from({ length: rows }, (_, i) => <i key={i} />)}</div>;

export function Failure({ text, retry }: { text: string; retry: () => void }) {
  return <div className="r-empty"><h3>Non si carica</h3><p>{text}</p><button className="r-btn small" onClick={retry}>Riprova</button></div>;
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return <div className="r-empty"><h3>{title}</h3><p>{text}</p>{children}</div>;
}

/** Foglio che sale dal basso, come i fogli di iOS. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    if (!d.querySelector("[autofocus]")) d.focus(); // non sul tasto Chiudi
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, []);
  return (
    <dialog ref={ref} tabIndex={-1} className="r-modal" aria-label={title} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <header><h2>{title}</h2><button className="r-x" aria-label="Chiudi" onClick={onClose}><X size={20} /></button></header>
      <div className="body">{children}</div>
    </dialog>
  );
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="r-field"><span>{label}</span>{children}</label>;

export function FileField({ label, hint, accept, file, onPick, current, round = false }: { label: string; hint: string; accept: string; file: File | null; onPick: (f: File | null) => void; current?: string | null; round?: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file?.type.startsWith("image/")) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const src = preview ?? current;
  return (
    <label className="r-file">
      {src ? <img className="pic" src={src} alt="" style={round ? { borderRadius: "50%" } : undefined} /> : <span className="pic"><ImagePlus size={20} /></span>}
      <span><b>{file?.name ?? label}</b><small>{file ? "Tocca per cambiare" : hint}</small></span>
      <input type="file" className="sr-only" accept={accept} onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
    </label>
  );
}

export function Segments<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="r-seg" role="tablist">
      {options.map(([v, label]) => <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );
}

/** Scena bassa per le testate delle sezioni. */
export const SmallScene = ({ light, ids }: { light: Parameters<typeof RunnerScene>[0]["lights"][0]; ids: number[] }) => <RunnerScene compact lights={[light]} ids={ids} />;
