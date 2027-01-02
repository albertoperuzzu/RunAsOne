// Scena illustrata su canvas: paesaggio che scorre, luce che segue l'ora, squadra che corre.
// Tutto disegnato da codice: nessuna immagine esterna.

export type RGB = number[];
export type Light = "alba" | "mattina" | "tramonto" | "notte";
type Style = "coda" | "corti" | "ricci" | "cap" | "bun";
export type Look = { skin: RGB; hair: RGB; top: RGB; short: RGB; shoe: RGB; cap: RGB; style: Style; long: boolean; h: number };
type Palette = Record<
  "top" | "mid" | "low" | "sun" | "m1" | "m2" | "m3" | "hill" | "tree" | "road" | "ground" | "cloud" | "tint",
  RGB
> &
  Record<"sx" | "sy" | "night" | "warm", number>;
type P2 = number[];
type G = CanvasRenderingContext2D;
type Tone = (c: RGB) => RGB;

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

// sole: x,y in frazione della scena; notte: 0..1; tinta: luce ambiente sui personaggi
const RAW: Record<Light, Record<string, string | number>> = {
  alba: {
    top: "#2c4f8f",
    mid: "#e98a74",
    low: "#ffd6a3",
    sun: "#fff0cf",
    m1: "#d79a93",
    m2: "#a56f86",
    m3: "#6d4f7b",
    hill: "#46406f",
    tree: "#2f2f59",
    road: "#c98d83",
    ground: "#25264c",
    cloud: "#ffd9c7",
    tint: "#ffb38a",
    sx: 0.66,
    sy: 0.6,
    night: 0,
    warm: 0.22,
  },
  mattina: {
    top: "#1673bd",
    mid: "#79c7e6",
    low: "#fff0c2",
    sun: "#fffbe6",
    m1: "#a3cbd9",
    m2: "#5fa3b4",
    m3: "#2f8287",
    hill: "#1f6b66",
    tree: "#12504f",
    road: "#f0cf96",
    ground: "#0e3d42",
    cloud: "#ffffff",
    tint: "#fff3cf",
    sx: 0.78,
    sy: 0.43,
    night: 0,
    warm: 0.06,
  },
  tramonto: {
    top: "#3a2a6e",
    mid: "#e2525f",
    low: "#ffb45e",
    sun: "#ffe9a8",
    m1: "#c4566f",
    m2: "#8b3d68",
    m3: "#5b2d5d",
    hill: "#3d2350",
    tree: "#291a40",
    road: "#d97a63",
    ground: "#1f1436",
    cloud: "#ff9d86",
    tint: "#ff7d55",
    sx: 0.3,
    sy: 0.62,
    night: 0.12,
    warm: 0.28,
  },
  notte: {
    top: "#060a22",
    mid: "#13224f",
    low: "#33528f",
    sun: "#f6f1da",
    m1: "#2c4179",
    m2: "#203163",
    m3: "#17254f",
    hill: "#111c40",
    tree: "#0b1432",
    road: "#33466f",
    ground: "#080f27",
    cloud: "#2b3f73",
    tint: "#3c5aa8",
    sx: 0.8,
    sy: 0.46,
    night: 1,
    warm: 0.42,
  },
};
const PAL = Object.fromEntries(
  Object.entries(RAW).map(([k, p]) => [
    k,
    Object.fromEntries(Object.entries(p).map(([n, v]) => [n, typeof v === "string" ? hex(v) : v])),
  ]),
) as unknown as Record<Light, Palette>;
const blend = (a: Palette, b: Palette, t: number) =>
  Object.fromEntries(
    (Object.keys(a) as (keyof Palette)[]).map((k) => {
      const x = a[k],
        y = b[k];
      return [k, typeof x === "number" ? x + ((y as number) - x) * t : mix(x, y as RGB, t)];
    }),
  ) as unknown as Palette;

/** Cielo della stessa luce della scena, per le superfici senza canvas. */
export const skyGradient = (l: Light, angle = 180) =>
  `linear-gradient(${angle}deg, ${RAW[l].top}, ${RAW[l].mid} 65%, ${RAW[l].low})`;

// ── Ciclo di corsa: angoli chiave (gradi) lungo la falcata, 0 = appoggio ──
const THIGH = [
  [0, 30],
  [0.15, 8],
  [0.35, -24],
  [0.5, -10],
  [0.65, 22],
  [0.8, 52],
  [0.9, 44],
];
const KNEE = [
  [0, 14],
  [0.15, 36],
  [0.35, 16],
  [0.5, 72],
  [0.65, 108],
  [0.8, 82],
  [0.9, 32],
];
const FOOT = [
  [0, 14],
  [0.15, 0],
  [0.35, -52],
  [0.5, -86],
  [0.65, -70],
  [0.8, -18],
  [0.9, 8],
];
function key(K: number[][], p: number) {
  p = ((p % 1) + 1) % 1;
  let i = K.length - 1;
  while (K[i][0] > p) i--;
  const n = K.length,
    at = (j: number) => {
      const w = Math.floor(j / n),
        k = K[((j % n) + n) % n];
      return [k[0] + w, k[1]];
    };
  const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const h = p2[0] - p1[0],
    t = (p - p1[0]) / h;
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * h,
    m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * h;
  const t2 = t * t,
    t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}
const R = Math.PI / 180;
const step = (o: P2, len: number, deg: number): P2 => [o[0] + len * Math.sin(deg * R), o[1] + len * Math.cos(deg * R)]; // y verso il basso

function limb(g: G, a: P2, b: P2, ra: number, rb: number, fill: string) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  g.beginPath();
  g.arc(a[0], a[1], ra, ang + Math.PI / 2, ang - Math.PI / 2);
  g.arc(b[0], b[1], rb, ang - Math.PI / 2, ang + Math.PI / 2);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

// ── Personaggi: ogni persona ha sempre lo stesso aspetto, ricavato dal suo id ──
const SKIN = ["#e9a986", "#8a5438", "#f0bd97", "#d99a70", "#f3c6a5", "#b97a53"].map(hex);
const HAIR = ["#3a1f1a", "#1c1213", "#6b3f22", "#c9c4bd", "#d8893b", "#2a2226"].map(hex);
const TOP = ["#ff4b2b", "#ffc531", "#15b8c9", "#f4f1ea", "#7a5cff", "#2bd48f", "#ff7fae"].map(hex);
const SHORT = ["#1b1b2a", "#5a2a7a", "#20345e", "#e0315c", "#17172a"].map(hex);
const SHOE = ["#ffe14d", "#ffffff", "#ff6a3d", "#2bd48f", "#ff8fb0"].map(hex);
const BACK = ["#ffd2c2", "#ffe6a3", "#c4ecf0", "#f8c6d3", "#dad1ff", "#cdeedd", "#ffd9e8"];
const STYLE: Style[] = ["coda", "ricci", "corti", "cap", "bun"];
const HEIGHT = [1, 0.98, 1.08, 1.05, 0.96];

export function lookFor(id: number): Look {
  const n = Math.max(0, id - 1),
    turn = Math.floor(n / 5),
    at = <T>(list: T[], shift = 0) => list[(n + turn * shift) % list.length];
  return {
    skin: at(SKIN, 1),
    hair: at(HAIR, 2),
    top: at(TOP),
    short: at(SHORT, 3),
    shoe: at(SHOE, 2),
    cap: at(SHORT, 3),
    style: at(STYLE, 1),
    long: n % 3 === 1,
    h: at(HEIGHT, 2),
  };
}
export const lookBackground = (id: number) => BACK[Math.max(0, id - 1) % BACK.length];

/** Testa di profilo, rivolta a destra. Unità: raggio ~7. */
function head(g: G, look: Look, tone: Tone, swing = 0) {
  const skin = css(tone(look.skin)),
    hair = css(tone(look.hair)),
    dark = css(tone(mix(look.skin, [60, 20, 30], 0.28)));
  if (look.style === "coda") {
    // coda di cavallo che ondeggia
    g.fillStyle = hair;
    g.beginPath();
    g.moveTo(-4, -5);
    g.bezierCurveTo(-11, -9 - swing, -17, -3 - swing * 2, -19, 5 - swing * 3);
    g.bezierCurveTo(-15, 2 - swing * 2, -11, 1 - swing, -5, 1);
    g.fill();
  }
  if (look.style === "bun") {
    g.fillStyle = hair;
    g.beginPath();
    g.arc(-7.6, -7 - swing * 0.3, 3.9, 0, 7);
    g.fill();
  }
  if (look.style === "ricci") {
    g.fillStyle = hair;
    for (const [x, y, r] of [
      [-6, -4, 5.6],
      [-3, -9, 5.4],
      [3, -9.5, 4.4],
      [-8, 1, 4.6],
      [-6, 5, 3.6],
    ]) {
      g.beginPath();
      g.arc(x, y - swing * 0.25, r, 0, 7);
      g.fill();
    }
  }
  g.fillStyle = skin;
  g.beginPath(); // cranio, fronte, naso, mento
  g.moveTo(-6.6, -1);
  g.bezierCurveTo(-6.8, -9.6, 5.6, -10.4, 6.2, -3.2);
  g.lineTo(6.3, -1.6);
  g.quadraticCurveTo(8.7, 0.9, 8.1, 1.7);
  g.quadraticCurveTo(6.9, 2.1, 6.6, 2.4);
  g.quadraticCurveTo(7, 7.4, 3.2, 7.8);
  g.quadraticCurveTo(-1, 7.9, -3.4, 4.2);
  g.quadraticCurveTo(-6.2, 3, -6.6, -1);
  g.fill();
  g.fillStyle = css(tone([35, 22, 30]));
  g.beginPath();
  g.ellipse(4.2, -1.4, 0.75, 1.15, 0, 0, 7);
  g.fill();
  g.strokeStyle = css(tone([35, 22, 30]), 0.75);
  g.lineWidth = 0.7;
  g.lineCap = "round";
  g.beginPath();
  g.arc(4, 3.3, 1.9, 0.25, 1.5);
  g.stroke();
  g.fillStyle = hair;
  g.beginPath();
  if (look.style === "cap") {
    g.moveTo(-6.9, 1.6);
    g.quadraticCurveTo(-7.8, -5, -5, -6);
    g.lineTo(-2, -4);
    g.lineTo(-3.2, 1.4);
    g.fill();
    g.fillStyle = css(tone(look.cap));
    g.beginPath();
    g.moveTo(-7.1, -3.6);
    g.bezierCurveTo(-7, -11.6, 5.4, -11.8, 6.2, -4.6);
    g.lineTo(11.6, -3.4);
    g.quadraticCurveTo(11.4, -2.4, 9.6, -2.5);
    g.lineTo(-7.1, -3.2);
    g.fill();
  } else {
    g.moveTo(-6.9, 2);
    g.bezierCurveTo(-9.4, -10.6, 3.6, -13, 6.6, -5.2);
    g.bezierCurveTo(3.4, -4.6, 0.6, -6.2, -1.2, -4.6);
    g.quadraticCurveTo(-2.2, -2, -3.2, 1.6);
    g.closePath();
    g.fill();
  }
  g.fillStyle = dark;
  g.beginPath();
  g.ellipse(-1.6, 0.6, 1.2, 1.7, 0.1, 0, 7);
  g.fill();
}

function runner(g: G, look: Look, phase: number, pal: Palette, jump = 0) {
  const tone: Tone = (c) => mix(c, pal.tint, pal.warm);
  const far: Tone = (c) => tone(mix(c, pal.ground, 0.3));
  const q = ((phase % 0.5) + 0.5) % 0.5;
  const lift = q > 0.33 ? Math.sin(((q - 0.33) / 0.17) * Math.PI) * 3.6 : -Math.sin((q / 0.33) * Math.PI) * 1.1;
  const hip = [0, -(48.5 + lift + jump)];
  const lean = 9 + Math.sin(phase * 4 * Math.PI) * 1.5;
  const sh = step(hip, -28, -lean),
    neck = step(hip, -33, -lean),
    hd = step(hip, -41.5, -lean * 0.9);

  const leg = (p: number, c: Tone) => {
    const th = key(THIGH, p),
      kn = step(hip, 23.5, th),
      sa = th - key(KNEE, p),
      an = step(kn, 23, sa);
    const skin = css(look.long ? c(look.short) : c(look.skin));
    limb(g, kn, an, 4, 2.5, skin);
    limb(g, hip, kn, 6.6, 4.1, skin);
    g.fillStyle = css(c([245, 245, 245]));
    limb(g, step(an, -3.4, sa), an, 2.7, 2.6, css(c([245, 245, 245])));
    if (!look.long) limb(g, hip, step(hip, 13.5, th), 7.2, 6.5, css(c(look.short)));
    g.save();
    g.translate(an[0], an[1]);
    g.rotate(-key(FOOT, p) * R);
    g.fillStyle = css(c(look.shoe));
    g.beginPath();
    g.moveTo(-3.6, -1.6);
    g.quadraticCurveTo(-0.4, -2.6, 2.4, -1.4);
    g.quadraticCurveTo(6, 0.6, 9.4, 1.2);
    g.quadraticCurveTo(10.8, 3.2, 9, 3.6);
    g.lineTo(-4, 3.6);
    g.quadraticCurveTo(-5, 1, -3.6, -1.6);
    g.fill();
    g.fillStyle = css(c([255, 255, 255]));
    g.beginPath();
    g.moveTo(-4.4, 2.8);
    g.lineTo(10, 2.8);
    g.quadraticCurveTo(10, 4.6, 7.6, 4.5);
    g.lineTo(-3.6, 4.7);
    g.closePath();
    g.fill();
    g.restore();
  };
  const arm = (p: number, c: Tone) => {
    // braccio opposto alla gamba dello stesso lato
    const s0 = [sh[0] + 0.4, sh[1] + 2.4],
      ua = -10 - 40 * Math.cos((p - 0.8) * 2 * Math.PI),
      el = step(s0, 14, ua);
    const wr = step(el, 12.5, ua + 92 + 16 * Math.cos((p - 0.3) * 2 * Math.PI));
    limb(g, el, wr, 2.7, 2.1, css(c(look.skin)));
    limb(g, s0, el, 3.3, 2.7, css(c(look.skin)));
    limb(g, s0, step(s0, 6.5, ua), 4.1, 3.9, css(c(look.top)));
    g.fillStyle = css(c(look.skin));
    g.beginPath();
    g.arc(wr[0], wr[1], 2.7, 0, 7);
    g.fill();
  };

  arm(phase + 0.5, far);
  leg(phase + 0.5, far);
  leg(phase, tone);
  limb(g, neck, hd, 3, 3, css(far(look.skin)));
  // busto con pettorale
  const w = step(hip, -3, -lean);
  g.fillStyle = css(tone(look.top));
  g.beginPath();
  g.moveTo(w[0] - 6.8, w[1] + 1.5);
  g.quadraticCurveTo(sh[0] - 8.4, sh[1] + 12, sh[0] - 6.4, sh[1] - 1.5);
  g.quadraticCurveTo(sh[0] - 2, sh[1] - 5.6, sh[0] + 3.8, sh[1] - 3);
  g.quadraticCurveTo(sh[0] + 8.4, sh[1] + 7, w[0] + 6.6, w[1] + 2.4);
  g.closePath();
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = css(tone(mix(look.top, pal.ground, 0.3)), 0.55);
  g.beginPath();
  g.ellipse(sh[0] - 7.5, sh[1] + 14, 5, 19, 0.16, 0, 7);
  g.fill();
  g.restore();
  g.save();
  g.translate(hd[0], hd[1]);
  g.rotate(lean * 0.3 * R);
  head(g, look, tone, Math.sin(phase * 4 * Math.PI + 1) * 1.7);
  if (pal.night > 0.5) {
    g.fillStyle = "#20222e";
    g.fillRect(-7, -5.6, 13.4, 1.9);
    g.fillStyle = "#fffbe0";
    g.beginPath();
    g.arc(6.9, -4.7, 1.7, 0, 7);
    g.fill();
  }
  g.restore();
  arm(phase, tone);
  return { lamp: [hd[0] + 7, hd[1] - 4.5] };
}

/** Avatar illustrato, stesso personaggio della scena. */
export function avatar(canvas: HTMLCanvasElement, id: number) {
  const look = lookFor(id),
    s = canvas.width,
    g = canvas.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = lookBackground(id);
  g.fillRect(0, 0, s, s);
  g.translate(s * 0.49, s * 0.53);
  g.scale(s / 31, s / 31);
  g.fillStyle = css(look.top);
  g.beginPath();
  g.ellipse(-1.5, 16.5, 10.5, 7, 0, 0, 7);
  g.fill();
  limb(g, [-1.4, 4], [-1.6, 11], 3.1, 3.4, css(mix(look.skin, [60, 20, 30], 0.2)));
  head(g, look, (c) => c, 0.6);
}

type Runner = { id: number; look: Look; x: number | null; jump: number; foot: number };
type Dust = { x: number; y: number; vx: number; vy: number; a: number; r: number };
const prefersCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export class Scene {
  keys: Light[] = ["mattina"];
  zoom = 1;
  zoomTo = 1;
  private c: HTMLCanvasElement;
  private g: G;
  private pal: Palette = PAL.mattina;
  private t = 0;
  private dist = 0;
  private W = 0;
  private H = 0;
  private d = 1;
  private squad: Runner[] = [];
  private spots: { x: number; y: number; s: number }[] = [];
  private dust: Dust[] = [];
  private still = prefersCalm();
  /** compact: testata bassa, orizzonte e sole più in alto */
  private compact: boolean;
  /** pixel da lasciare sotto la strada */
  foot: number;

  constructor(canvas: HTMLCanvasElement, { compact = false, foot = 62 } = {}) {
    this.c = canvas;
    this.g = canvas.getContext("2d")!;
    this.compact = compact;
    this.foot = foot;
    this.resize();
  }
  /** Massimo cinque corridori; chi arriva entra di corsa da sinistra, chi manca esce. */
  setSquad(ids: number[]) {
    const first = this.squad.length === 0;
    this.squad = ids
      .slice(0, 5)
      .map((id) => this.squad.find((r) => r.id === id) ?? { id, look: lookFor(id), x: first ? null : -60, jump: -9, foot: 0 });
  }
  resize() {
    const d = Math.min(devicePixelRatio || 1, 2.5),
      w = this.c.clientWidth,
      h = this.c.clientHeight;
    if (!w || (w === this.W && h === this.H && d === this.d)) return;
    const first = !this.W;
    this.W = w;
    this.H = h;
    this.c.width = w * d;
    this.c.height = h * d;
    this.d = d;
    // Cambiare misura svuota il canvas: si ridisegna subito, o per un fotogramma resta vuoto
    if (!first) this.frame(0);
  }
  setPosition(p: number) {
    const i = clamp(Math.floor(p), 0, this.keys.length - 1),
      j = Math.min(i + 1, this.keys.length - 1);
    this.pal = blend(PAL[this.keys[i]], PAL[this.keys[j]], clamp(p - i));
  }
  /** Saltano tutti, uno dopo l'altro. */
  cheer() {
    this.squad.forEach((r, i) => (r.jump = this.t + i * 0.07));
  }
  poke(x: number, y: number) {
    let hit = false;
    this.spots.forEach((s, i) => {
      if (Math.abs(s.x - x) < s.s * 26 && y > s.y - s.s * 108 && y < s.y + 12) {
        this.squad[i].jump = this.t;
        hit = true;
      }
    });
    return hit;
  }

  private ridge(x: number, k: number) {
    // profilo dei rilievi: k = livello
    if (k === 0)
      return (
        Math.pow(1 - Math.abs(Math.sin(x * 0.0092)), 1.25) * 88 +
        (1 - Math.abs(Math.sin(x * 0.0213 + 1.3))) * 34 +
        (1 - Math.abs(Math.sin(x * 0.058))) * 7
      );
    if (k === 1) return (1 - Math.abs(Math.sin(x * 0.0075 + 2))) * 46 + Math.sin(x * 0.021) * 11 + Math.sin(x * 0.07) * 2;
    if (k === 2) return Math.sin(x * 0.0105 + 0.6) * 17 + Math.sin(x * 0.023) * 8 + 24;
    return Math.sin(x * 0.0132 + 4) * 9 + Math.sin(x * 0.031) * 3.5 + 13;
  }
  private layer(base: number, speed: number, k: number, color: RGB, low: RGB) {
    const { g, W, H } = this,
      off = this.dist * speed;
    g.beginPath();
    g.moveTo(-4, H);
    for (let x = -4; x <= W + 6; x += 4) g.lineTo(x, base - this.ridge(x + off, k));
    g.lineTo(W + 6, H);
    g.closePath();
    const f = g.createLinearGradient(0, base - 90, 0, base + 46);
    f.addColorStop(0, css(color));
    f.addColorStop(1, css(low));
    g.fillStyle = f;
    g.fill();
  }
  private cloud(x: number, y: number, s: number) {
    const { g, pal } = this;
    g.fillStyle = css(pal.cloud, 0.78 - pal.night * 0.35);
    g.beginPath();
    for (const [a, b, r] of [
      [0, 0, 15],
      [17, -8, 19],
      [38, -3, 15],
      [54, 3, 9],
      [-14, 4, 9],
    ]) {
      g.moveTo(x + a * s + r * s, y + b * s);
      g.arc(x + a * s, y + b * s, r * s, 0, 7);
    }
    g.rect(x - 14 * s, y + 3 * s, 68 * s, 10 * s);
    g.fill();
  }

  private prop(x: number, y: number, r: number, pal: Palette) {
    // alberi, cascina, campanile
    const { g } = this,
      t = css(pal.tree),
      s = 0.8 + hash(r) * 0.5,
      k = hash(r + 40);
    const lit = css(mix(pal.tree, [255, 205, 110], pal.night * 0.95 + (pal.warm > 0.2 && pal.night < 0.5 ? 0.5 : 0)));
    g.fillStyle = t;
    if (k < 0.46) {
      g.beginPath();
      g.moveTo(x, y - 54 * s);
      g.bezierCurveTo(x + 11 * s, y - 28 * s, x + 8 * s, y - 5, x, y - 4);
      g.bezierCurveTo(x - 8 * s, y - 5, x - 11 * s, y - 28 * s, x, y - 54 * s);
      g.fill();
      g.fillRect(x - 1.4, y - 6, 2.8, 10);
    } else if (k < 0.8) {
      g.fillRect(x - 1.7, y - 24 * s, 3.4, 30 * s);
      for (const [a, b, q] of [
        [0, -34, 14],
        [-11, -26, 10],
        [11, -27, 11],
      ]) {
        g.beginPath();
        g.arc(x + a * s, y + b * s, q * s, 0, 7);
        g.fill();
      }
    } else if (k < 0.92) {
      g.fillRect(x - 24, y - 20, 48, 28);
      g.beginPath();
      g.moveTo(x - 29, y - 19);
      g.lineTo(x - 17, y - 34);
      g.lineTo(x + 17, y - 34);
      g.lineTo(x + 29, y - 19);
      g.fill();
      g.fillStyle = lit;
      for (const a of [-16, -3, 10]) g.fillRect(x + a, y - 14, 6, 8);
    } else {
      g.fillRect(x - 7, y - 56, 14, 62);
      g.beginPath();
      g.moveTo(x - 9, y - 55);
      g.lineTo(x, y - 76);
      g.lineTo(x + 9, y - 55);
      g.fill();
      g.fillRect(x + 6, y - 24, 32, 30);
      g.beginPath();
      g.moveTo(x + 3, y - 23);
      g.lineTo(x + 22, y - 37);
      g.lineTo(x + 41, y - 23);
      g.fill();
      g.fillStyle = lit;
      g.beginPath();
      g.arc(x, y - 44, 3, Math.PI, 0);
      g.fillRect(x - 3, y - 44, 6, 7);
      g.fill();
    }
  }

  frame(dt: number) {
    if (!this.W) this.resize();
    if (!this.W) return;
    dt = Math.min(dt, 0.05);
    this.t += this.still ? 0 : dt;
    this.dist = this.t * 150;
    this.zoom += (this.zoomTo - this.zoom) * (1 - Math.exp(-dt * 4.5));
    const { g, W, pal, t, d } = this,
      z = this.zoom,
      // il foglio copre gli ultimi 34 px: la strada resta sempre sopra
      road = Math.min(this.H * 0.835, this.H - this.foot),
      H = road / 0.835;
    g.setTransform(d, 0, 0, d, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, H * 0.74);
    sky.addColorStop(0, css(pal.top));
    sky.addColorStop(0.6, css(pal.mid));
    sky.addColorStop(1, css(pal.low));
    g.fillStyle = sky;
    g.fillRect(0, 0, W, this.H);
    if (pal.night > 0.02)
      for (let i = 0; i < 70; i++) {
        const a = (0.35 + 0.65 * Math.abs(Math.sin(t * (0.5 + hash(i) * 1.4) + i))) * pal.night;
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.arc(hash(i + 3) * W, hash(i + 90) * H * 0.5, 0.5 + hash(i + 7) * 1.1, 0, 7);
        g.fill();
      }
    // zoom centrato sulla squadra
    g.save();
    g.translate(W * 0.5, road);
    g.scale(z, z);
    g.translate(-W * 0.5, -road);
    const sx = pal.sx * W,
      sy = this.compact ? Math.max(pal.sy * H * 0.9, this.H > 220 ? 150 : 0) : Math.max(pal.sy * H, 198),
      sr = 31 - pal.night * 8,
      glow = g.createRadialGradient(sx, sy, sr * 0.5, sx, sy, W * 0.62);
    glow.addColorStop(0, css(pal.sun, 0.85 - pal.night * 0.45));
    glow.addColorStop(0.22, css(pal.sun, 0.28 - pal.night * 0.12));
    glow.addColorStop(1, css(pal.sun, 0));
    g.fillStyle = glow;
    g.fillRect(-W, -H, W * 3, H * 3);
    g.fillStyle = css(pal.sun);
    g.beginPath();
    g.arc(sx, sy, sr, 0, 7);
    g.fill();
    if (pal.night > 0.3) {
      g.fillStyle = css(mix(pal.sun, pal.mid, 0.28), pal.night);
      for (const [a, b, r] of [
        [-7, -5, 4.6],
        [6, 4, 6],
        [3, -10, 2.7],
        [-6, 9, 3],
      ]) {
        g.beginPath();
        g.arc(sx + a, sy + b, r, 0, 7);
        g.fill();
      }
    }
    for (let i = 0; i < 4; i++) {
      const span = W + 170,
        x = ((((hash(i + 20) * span * 1.7 - this.dist * (0.035 + i * 0.008)) % span) + span) % span) - 90;
      this.cloud(x, (this.compact ? H * 0.46 : Math.max(H * 0.52, 190)) + H * hash(i + 5) * 0.13, 0.55 + hash(i) * 0.5);
    }
    if (pal.night < 0.5 && innerHeight > 720 && !this.compact) {
      g.strokeStyle = css(mix(pal.tree, pal.mid, 0.25), 1 - pal.night * 2);
      g.lineWidth = 1.6;
      g.lineCap = "round";
      for (let i = 0; i < 5; i++) {
        const x = W * 0.42 + i * 13 + Math.sin(t * 0.4) * 22,
          y = H * 0.46 + Math.abs(i - 2) * 6 + Math.sin(t + i) * 3,
          f = Math.sin(t * 8 + i) * 3;
        g.beginPath();
        g.moveTo(x - 5, y - f);
        g.quadraticCurveTo(x - 2, y - 2, x, y);
        g.quadraticCurveTo(x + 2, y - 2, x + 5, y - f);
        g.stroke();
      }
    }
    this.layer(H * 0.69, 0.05, 0, pal.m1, mix(pal.m1, pal.low, 0.55));
    {
      const base = H * 0.69,
        off = this.dist * 0.05,
        snow = 74;
      g.fillStyle = css(mix(pal.m1, pal.sun, 0.62 - pal.night * 0.47), 0.92);
      g.beginPath();
      const under: P2[] = [];
      for (let x = -4; x <= W + 6; x += 2) {
        const r = this.ridge(x + off, 0),
          low = snow + 7 * Math.sin((x + off) * 0.33) + 4 * Math.sin((x + off) * 0.81);
        g.lineTo(x, base - r);
        under.push([x, base - Math.min(r, low)]);
      }
      for (const [x, y] of under.reverse()) g.lineTo(x, y);
      g.closePath();
      g.fill();
    }
    this.layer(H * 0.725, 0.11, 1, pal.m2, mix(pal.m2, pal.low, 0.3));
    this.layer(H * 0.765, 0.24, 2, pal.m3, mix(pal.m3, pal.hill, 0.5));
    {
      const off = this.dist * 0.42,
        cell = 58,
        a = Math.floor((off - 80) / cell);
      this.layer(H * 0.805, 0.42, 3, pal.hill, pal.tree);
      for (let i = a; i < a + W / cell + 4; i++)
        if (hash(i + 7) > 0.3) {
          const x = i * cell + hash(i) * 30 - off;
          this.prop(x, H * 0.805 - this.ridge(x + off, 3) + 5, i, pal);
        }
    }
    // strada
    const rd = g.createLinearGradient(0, road - 20, 0, road + 26);
    rd.addColorStop(0, css(pal.road));
    rd.addColorStop(1, css(mix(pal.road, pal.ground, 0.5)));
    g.fillStyle = rd;
    g.fillRect(-W, road - 20, W * 3, 48);
    g.fillStyle = css(pal.ground);
    g.fillRect(-W, road + 24, W * 3, this.H);
    {
      const off = this.dist,
        a = Math.floor(off / 26) - 2;
      g.fillStyle = css(mix(pal.road, pal.ground, 0.35), 0.6);
      for (let i = a; i < a + W / 26 + 5; i++) {
        const x = i * 26 + hash(i) * 20 - off;
        g.beginPath();
        g.ellipse(x, road - 10 + hash(i + 2) * 28, 1 + hash(i + 9) * 3.4, 0.9, 0, 0, 7);
        g.fill();
      }
    }
    // squadra
    const n = this.squad.length,
      S = Math.min(this.compact ? 0.82 : 1.24, W / 330, H / 220),
      gap = Math.min(68 * S, (W - 74) / Math.max(1, n - 1)),
      order = [...Array(n).keys()].sort((a, b) => (a % 2) - (b % 2)).reverse();
    this.spots = [];
    for (const i of order) {
      const who = this.squad[i],
        look = who.look,
        s = S * look.h * 0.98,
        goal = W / 2 - (i - (n - 1) / 2) * gap + Math.sin(t * 0.5 + i * 1.7) * 5;
      who.x = who.x === null || this.still ? goal : who.x + (goal - who.x) * (1 - Math.exp(-dt * 2.6));
      const x = who.x,
        y = road + (i % 2 ? -7 : 9),
        ph = t * 1.42 * (1 + (i % 3) * 0.013) + i * 0.37;
      const j = t - who.jump,
        jump = j >= 0 && j < 0.62 ? Math.sin((j / 0.62) * Math.PI) * 34 : 0;
      this.spots[i] = { x: W / 2 + (x - W / 2) * z, y: road + (y - road) * z, s: s * z };
      g.fillStyle = css(pal.ground, 0.3 - jump * 0.004);
      g.beginPath();
      g.ellipse(x + 2, y + 1.5, (25 - jump * 0.25) * s * 0.8, 3.4 * s, 0, 0, 7);
      g.fill();
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      const o = runner(g, look, ph, pal, jump);
      g.restore();
      if (pal.night > 0.5) {
        const lx = x + o.lamp[0] * s,
          ly = y + o.lamp[1] * s,
          k = (pal.night - 0.5) * 2,
          f = g.createRadialGradient(lx, ly, 2, lx, ly, 150);
        f.addColorStop(0, `rgba(255,246,205,${0.5 * k})`);
        f.addColorStop(1, "rgba(255,246,205,0)");
        g.fillStyle = f;
        g.beginPath();
        g.moveTo(lx, ly);
        g.lineTo(lx + 150, ly + 18);
        g.lineTo(lx + 118, ly + 96);
        g.closePath();
        g.fill();
      }
      const c = Math.floor(ph * 2);
      if (!this.still && who.foot !== c) {
        who.foot = c;
        for (let k = 0; k < 3; k++)
          this.dust.push({
            x: x + 10,
            y: y,
            vx: -80 - Math.random() * 60,
            vy: -14 - Math.random() * 22,
            a: 0.34,
            r: 1 + Math.random() * 1.6,
          });
      }
    }
    this.dust = this.dust.filter((p) => (p.a -= dt * 1.1) > 0);
    for (const p of this.dust) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 26 * dt;
      g.fillStyle = css(mix(pal.road, [255, 255, 255], 0.4 - pal.night * 0.3), p.a);
      g.beginPath();
      g.arc(p.x, p.y, p.r * (1.6 - p.a), 0, 7);
      g.fill();
    }
    // primo piano: erba e papaveri
    {
      const off = this.dist * 1.5,
        cell = 15,
        a = Math.floor(off / cell) - 3;
      for (let i = a; i < a + W / cell + 7; i++) {
        const x = i * cell + hash(i) * 12 - off,
          y = road + 31 + hash(i + 4) * 7,
          h = 10 + hash(i + 1) * 16,
          b = Math.sin(t * 3 + i) * 2 - 5;
        g.strokeStyle = css(mix(pal.ground, pal.hill, hash(i + 6) * 0.8));
        g.lineWidth = 2.6;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x, y + 6);
        g.quadraticCurveTo(x, y - h * 0.5, x + b, y - h);
        g.stroke();
        if (hash(i + 13) > 0.84) {
          g.fillStyle = css(mix([255, 75, 43], pal.ground, pal.night * 0.7));
          g.beginPath();
          g.arc(x + b, y - h - 1, 3.4, 0, 7);
          g.fill();
        }
      }
    }
    g.restore();
  }
}

/** Percorso in 3D: si disegna, ruota da solo e si può girare col dito. */
export class Route3D {
  private c: HTMLCanvasElement;
  private g: G;
  private pts: P2[];
  private a: RGB;
  private b: RGB;
  private wall: number;
  private rot = -0.5;
  private spin = 0.22;
  private p = 0;
  private still = prefersCalm();
  private last: number | null = null;

  constructor(canvas: HTMLCanvasElement, pts: P2[], { from = "#ffe14d", to = "#ff4b2b", wall = 17 } = {}) {
    this.c = canvas;
    this.g = canvas.getContext("2d")!;
    this.pts = pts;
    this.a = hex(from);
    this.b = hex(to);
    this.wall = wall;
    if (this.still) this.p = 1;
  }
  grab(x: number) {
    this.last = x;
  }
  drag(x: number) {
    if (this.last === null) return;
    const d = (x - this.last) * 0.011;
    this.rot -= d;
    this.spin = clamp(-d * 40, -5, 5);
    this.last = x;
  }
  drop() {
    this.last = null;
  }
  replay() {
    this.p = this.still ? 1 : 0;
  }
  frame(dt: number) {
    const W = this.c.clientWidth,
      H = this.c.clientHeight,
      d = Math.min(devicePixelRatio || 1, 2.5),
      g = this.g;
    if (!W) return;
    if (this.c.width !== Math.round(W * d)) {
      this.c.width = Math.round(W * d);
      this.c.height = Math.round(H * d);
    }
    dt = Math.min(dt, 0.05);
    this.p = Math.min(1, this.p + dt / 2.6);
    this.spin += ((this.still ? 0 : 0.22) - this.spin) * (1 - Math.exp(-dt * 1.6));
    this.rot += this.spin * dt;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, W, H);
    const R0 = Math.min(W * 0.41, H * 0.6),
      cs = Math.cos(this.rot),
      sn = Math.sin(this.rot);
    const P = (x: number, y: number, z: number): P2 => {
      const X = x * cs - y * sn,
        Y = x * sn + y * cs,
        k = 1 / (1 - Y * 0.24);
      return [W / 2 + X * R0 * k, H * 0.55 + Y * R0 * 0.5 * k - z * k, Y];
    };
    const at = (i: number, z: number) => P(this.pts[i][0], this.pts[i][1], z);
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++) {
        const r = Math.hypot(i, j) / 5;
        if (r > 1.05) continue;
        const q = P(i * 0.27, j * 0.27, 0);
        g.fillStyle = `rgba(255,255,255,${0.24 * (1.1 - r)})`;
        g.beginPath();
        g.arc(q[0], q[1], 1.3, 0, 7);
        g.fill();
      }
    if (this.pts.length < 2) return;
    const e = 1 - Math.pow(1 - this.p, 2.2),
      n = this.pts.length - 1,
      m = Math.max(1, Math.round(n * e)),
      seg: [P2, P2, P2, P2, RGB, number][] = [];
    for (let i = 0; i < m; i++) {
      const a = at(i, 0),
        b = at(i + 1, 0);
      seg.push([a, b, at(i, this.wall), at(i + 1, this.wall), mix(this.a, this.b, i / n), (a[2] + b[2]) / 2]);
    }
    g.lineCap = "round";
    for (const [a, b, A, B, c] of seg.sort((p, q) => p[5] - q[5])) {
      g.fillStyle = css(c, 0.34);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.lineTo(B[0], B[1]);
      g.lineTo(A[0], A[1]);
      g.fill();
      g.strokeStyle = css(c);
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(A[0], A[1]);
      g.lineTo(B[0], B[1]);
      g.stroke();
    }
    const h = at(m, this.wall),
      pulse = (performance.now() / 900) % 1;
    g.fillStyle = `rgba(255,255,255,${0.4 * (1 - pulse)})`;
    g.beginPath();
    g.arc(h[0], h[1], 7 + pulse * 13, 0, 7);
    g.fill();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(h[0], h[1], 6.5, 0, 7);
    g.fill();
    g.fillStyle = css(this.b);
    g.beginPath();
    g.arc(h[0], h[1], 3.4, 0, 7);
    g.fill();
  }
}

/** Colore del terreno, per continuare la scena sotto al canvas. */
export const groundColor = (l: Light) => String(RAW[l].ground);
