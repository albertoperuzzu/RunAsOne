import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

/** Un colore per misura, uguale in tutta l'analisi: numeri, grafici, barre e legende. */
export const COLORS = {
  distance: "#f2431f",
  pace: "#1673bd",
  heart: "#c9245f",
  power: "#6d3fc4",
  climb: "#2f8287",
  cadence: "#a8650c",
  time: "#3d3d4a",
  stride: "#7b6a58",
  load: "#8a6d00",
  fitness: "#8a6d00",
  fatigue: "#b23a9a",
  form: "#101014",
} as const;

export type Tab = { id: string; label: string };

/** Testata fissa: titolo, comandi e menu delle sezioni. */
export function Header({ title, subtitle, tabs, children }: { title: string; subtitle?: string; tabs: Tab[]; children?: ReactNode }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const ids = tabs.map((t) => t.id).join();
  useEffect(() => {
    // Attiva è l'ultima sezione il cui inizio ha superato la testata; in fondo alla pagina, l'ultima
    const update = () => {
      const list = ids.split(",").map((id) => document.getElementById(id)).filter((e) => e != null);
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passed = list.filter((e) => e.getBoundingClientRect().top < 220);
      setActive((end && window.scrollY > 0 ? list[list.length - 1] : passed[passed.length - 1] ?? list[0])?.id);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [ids]);
  return (
    <header className="an-top">
      <div className="an-top-row">
        <div><h1>{title}</h1>{subtitle && <p className="an-mut">{subtitle}</p>}</div>
        {children}
      </div>
      {tabs.length > 1 && (
        <nav className="an-tabs" aria-label="Sezioni">
          {tabs.map((t) => (
            <button
              key={t.id} aria-current={t.id === active ? "true" : undefined}
              onClick={() => document.getElementById(t.id)?.scrollIntoView({ behavior: "smooth" })}
            >{t.label}</button>
          ))}
        </nav>
      )}
    </header>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="an-section" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`}>{title}</h2>
      <div className="an-tiles">{children}</div>
    </section>
  );
}

/** Riquadro: titolo a sinistra, comandi a destra, sempre allo stesso posto. */
export function Tile({ title, subtitle, action, className = "", children }: {
  title: string; subtitle?: ReactNode; action?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <section className={`an-card ${className}`}>
      <header className="an-head">
        <div><h3>{title}</h3>{subtitle && <p className="an-mut">{subtitle}</p>}</div>
        {action && <div className="an-actions">{action}</div>}
      </header>
      {children}
    </section>
  );
}

export type Kpi = { label: string; value: string; color?: string; note?: string | null };

export function Kpis({ items, className = "" }: { items: Kpi[]; className?: string }) {
  return (
    <dl className={`an-kpis ${className}`}>
      {items.map((k) => (
        <div key={k.label}>
          <dt>{k.color && <i style={{ background: k.color }} />}{k.label}</dt>
          <dd className="an-num">{k.value}</dd>
          {k.note && <dd className="an-mut">{k.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export const Trio = ({ items }: { items: ([string, string] | null)[] }) => (
  <dl className="an-trio">
    {items.filter((i) => i != null).map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="an-num">{value}</dd></div>)}
  </dl>
);

/** Barra orizzontale con il valore dentro. */
export function Bar({ share, color, delay = 0, children }: { share: number; color: string; delay?: number; children?: ReactNode }) {
  return (
    <u className="an-bar an-num" style={{ width: `${Math.min(100, share * 100)}%`, background: color, "--d": `${Math.min(delay, 0.7)}s` } as CSSProperties}>{children}</u>
  );
}
