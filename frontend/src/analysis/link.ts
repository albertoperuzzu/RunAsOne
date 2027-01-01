/** Una misura che si può incrociare con le altre. `more`, `up` e `down` compongono la frase sotto il grafico. */
export type Measure<T> = {
  id: string;
  label: string;
  /** Tinta della misura, la stessa del resto della pagina. */
  color?: string;
  get: (row: T) => number | null | undefined;
  format: (v: number) => string;
  axis?: (v: number) => string;
  /** Valori bassi in alto o a destra: nel passo "più veloce" viene dopo. */
  invert?: boolean;
  time?: boolean;
  more: string;
  up: string;
  down: string;
};

export type Fit = { n: number; r: number; slope: number; intercept: number };

/** Retta dei minimi quadrati e correlazione di Pearson. null se i dati non bastano. */
export function linearFit(xs: number[], ys: number[]): Fit | null {
  const n = xs.length;
  if (n < 8) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; sxy += (xs[i] - mx) * (ys[i] - my);
  }
  if (!sxx || !syy) return null;
  const slope = sxy / sxx;
  return { n, r: sxy / Math.sqrt(sxx * syy), slope, intercept: my - slope * mx };
}

export type Strength = "none" | "weak" | "medium" | "strong";

/** Un legame conta se supera il caso (circa 95%) e non è trascurabile. */
export function strength({ n, r }: Fit): Strength {
  const size = Math.abs(r);
  const t = size * Math.sqrt((n - 2) / Math.max(1e-9, 1 - r * r));
  if (size < 0.2 || t < 2.1) return "none";
  return size < 0.45 ? "weak" : size < 0.7 ? "medium" : "strong";
}
