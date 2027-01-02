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
  g.moveTo(3.3, 3.5);
  g.quadraticCurveTo(4.7, 5.1, 6.5, 3.5); // bocca chiusa, angoli appena all'insù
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

// ── Sport: cosa cambia nel mondo e nel personaggio ──
export type Sport = "run" | "trail" | "ride" | "mtb" | "hike";
// speed: px/s del terreno; cad: cicli/s; amp: ondulazione; tilt: pendenza (+ sale); gap: distanza tra le persone
const WORLD: Record<Sport, { speed: number; cad: number; amp: number; tilt: number; gap: number }> = {
  run: { speed: 150, cad: 1.42, amp: 0, tilt: 0, gap: 68 },
  trail: { speed: 135, cad: 1.36, amp: 6, tilt: 0.12, gap: 70 },
  ride: { speed: 330, cad: 1.35, amp: 0, tilt: 0, gap: 92 },
  mtb: { speed: 235, cad: 1.05, amp: 7, tilt: -0.05, gap: 112 },
  hike: { speed: 78, cad: 0.82, amp: 4, tilt: 0.06, gap: 76 },
};
const LIP = 1300, RAMP = 74, KICK = 17; // salti MTB: distanza, lunghezza e altezza della rampa

/** I colori del luogo, sotto la stessa luce della scena. */
function place(pal: Palette, sport: Sport): Palette {
  if (sport === "run") return pal;
  const lit = (h: string) => mix(mix(hex(h), pal.tint, pal.warm * 0.55), pal.ground, pal.night * 0.72);
  const to = (k: "m1" | "m2" | "m3" | "hill" | "tree" | "road" | "ground", h: string, q: number) => mix(pal[k], lit(h), q);
  if (sport === "ride")
    return { ...pal, m2: to("m2", "#8fa96a", 0.45), m3: to("m3", "#a9a84e", 0.6), hill: to("hill", "#d9a441", 0.72), road: to("road", "#6d7182", 0.85), ground: to("ground", "#3a3a22", 0.4) };
  if (sport === "trail")
    return { ...pal, m1: to("m1", "#8fa3bd", 0.5), m2: to("m2", "#6d829c", 0.5), m3: to("m3", "#56737a", 0.5), hill: to("hill", "#4d6b55", 0.5), road: to("road", "#b3a894", 0.75) };
  if (sport === "mtb")
    return { ...pal, m2: to("m2", "#5d9a78", 0.5), m3: to("m3", "#2f7350", 0.65), hill: to("hill", "#1d5638", 0.7), tree: to("tree", "#123d29", 0.7), road: to("road", "#a8612f", 0.8), ground: to("ground", "#2c1d14", 0.6) };
  return { ...pal, m1: to("m1", "#d9a58c", 0.65), m2: to("m2", "#7fa07c", 0.5), m3: to("m3", "#6fa356", 0.6), hill: to("hill", "#7db04f", 0.7), road: to("road", "#cdb083", 0.7), ground: to("ground", "#1f4426", 0.5) };
}

const THIGH_W = [[0, 24], [0.15, 15], [0.35, -5], [0.5, -20], [0.62, -11], [0.75, 15], [0.88, 29]];
const KNEE_W = [[0, 5], [0.15, 15], [0.35, 6], [0.5, 22], [0.62, 54], [0.75, 58], [0.88, 20]];
const FOOT_W = [[0, 18], [0.15, 0], [0.35, 0], [0.5, -36], [0.62, -58], [0.75, -22], [0.88, 12]];

/** Articolazione in mezzo a due punti (ginocchio o gomito). side: da che parte piega. */
function joint(a: P2, b: P2, l1: number, l2: number, side: number): P2 {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.05);
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), n = Math.hypot(dx, dy);
  return [a[0] + (dx * k + dy * h * side) / n, a[1] + (dy * k - dx * h * side) / n];
}
const line = (g: G, pts: P2[], w: number, c: string) => {
  g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = "round";
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
};
const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const poly = (g: G, pts: P2[], c: string) => { g.fillStyle = c; g.beginPath(); pts.forEach((p) => g.lineTo(p[0], p[1])); g.closePath(); g.fill(); };

function helmet(g: G, c: RGB, tone: Tone, visor: boolean) {
  const main = css(tone(c)), dark = css(tone(mix(c, [20, 20, 40], 0.55)));
  line(g, [[-2, -2], [0.5, 7]], 0.9, css(tone([30, 30, 40])));
  g.fillStyle = main;
  g.beginPath();
  g.moveTo(-9.4, -1.6);
  g.bezierCurveTo(-11, -12.5, 3, -15, 8, -5.6);
  g.quadraticCurveTo(0, -4.4, -9.4, -1.6);
  g.fill();
  for (const [a, b, l] of [[-6.4, -7, 4.4], [-1.6, -9, 5], [3, -8.4, 3.2]]) line(g, [[a, b], [a + l, b - 0.6 + l * 0.18]], 1.5, dark);
  if (visor) poly(g, [[3.5, -8.6], [13.6, -7.4], [13, -5.9], [6, -5]], dark);
}

/** Bici e ciclista. wheel: angolo ruote; ph: giro di pedali. */
function rider(g: G, look: Look, ph: number, wheel: number, pal: Palette, mtb: boolean, air: number) {
  const tone: Tone = (c) => mix(c, pal.tint, pal.warm), far: Tone = (c) => tone(mix(c, pal.ground, 0.32));
  const wr = mtb ? 20 : 19.5, rear: P2 = [-26, -wr], front: P2 = [mtb ? 30 : 27, -wr], bb: P2 = [-3, -17];
  const up = mtb ? 5 * air : 0; // in volo ci si alza dalla sella
  const hip: P2 = [-12 - up, -53.5 - up * 1.3 + Math.sin(ph * 4 * Math.PI) * 0.5];
  const lean = (mtb ? 33 : 43) + Math.sin(ph * 4 * Math.PI) * 0.8, sh = step(hip, -28, -lean), grip: P2 = mtb ? [21.5, -60] : [25, -56.5];
  const ink = css(tone([28, 28, 38])), steel = css(tone([196, 200, 210])), frame = css(tone(look.shoe)), skin = (c: Tone) => css(c(look.skin));
  const foot = (p: number): P2 => [bb[0] + Math.cos(p * 2 * Math.PI) * 10, bb[1] + Math.sin(p * 2 * Math.PI) * 10];
  const leg = (p: number, c: Tone) => {
    const pd = foot(p), an: P2 = [pd[0] - 3.6, pd[1] - 5], kn = joint(hip, an, 23.5, 23, 1);
    const calf = css(look.long ? c(look.short) : c(look.skin));
    limb(g, kn, an, 4, 2.5, calf);
    limb(g, hip, kn, 6.6, 4.1, calf);
    limb(g, an, [an[0] + (kn[0] - an[0]) * 0.17, an[1] + (kn[1] - an[1]) * 0.17], 2.6, 2.7, css(c([245, 245, 245])));
    if (!look.long) limb(g, hip, [hip[0] + (kn[0] - hip[0]) * 0.6, hip[1] + (kn[1] - hip[1]) * 0.6], 7.2, mtb ? 6.5 : 5.6, css(c(look.short)));
    limb(g, [an[0] - 0.6, an[1] + 1.6], [pd[0] + 4.4, pd[1] - 1.4], 2.9, 1.9, css(c(mix(look.shoe, [255, 255, 255], 0.5))));
  };
  const arm = (c: Tone) => {
    const s0: P2 = [sh[0] + 0.6, sh[1] + 2.4], el = joint(s0, grip, 14, 12.5, -1);
    limb(g, el, grip, 2.7, 2.1, skin(c));
    limb(g, s0, el, 3.3, 2.7, skin(c));
    limb(g, s0, [s0[0] + (el[0] - s0[0]) * 0.47, s0[1] + (el[1] - s0[1]) * 0.47], 4.1, 3.9, css(c(look.top)));
    disc(g, grip[0], grip[1], 2.8, css(c([30, 30, 40])));
  };
  arm(far);
  line(g, [bb, foot(ph + 0.5)], 2, ink);
  leg(ph + 0.5, far);
  for (const w of [rear, front]) {
    for (let i = 0; i < 7; i++) {
      const a = wheel + (i * Math.PI) / 7;
      line(g, [[w[0] - Math.cos(a) * wr, w[1] - Math.sin(a) * wr], [w[0] + Math.cos(a) * wr, w[1] + Math.sin(a) * wr]], 0.5, css(tone([200, 205, 215]), 0.7));
    }
    const tyre = mtb ? 4.6 : 2.3;
    g.strokeStyle = ink; g.lineWidth = tyre;
    g.beginPath(); g.arc(w[0], w[1], wr - tyre / 2, 0, 7); g.stroke();
    if (mtb) {
      g.lineWidth = 1.6; g.setLineDash([2.2, 2.4]); g.lineDashOffset = -wheel * wr; g.lineCap = "butt";
      g.beginPath(); g.arc(w[0], w[1], wr, 0, 7); g.stroke(); g.setLineDash([]);
    }
    g.strokeStyle = steel; g.lineWidth = 1;
    g.beginPath(); g.arc(w[0], w[1], wr - tyre - 0.6, 0, 7); g.stroke();
    disc(g, w[0], w[1], 2.2, steel);
  }
  const seat: P2 = [-10.5, mtb ? -40 : -44], headT: P2 = [mtb ? 17.5 : 18, -52], headB: P2 = [mtb ? 20 : 19.5, -43];
  const fw = mtb ? 3.6 : 3;
  line(g, [rear, bb], 1.9, frame); line(g, [rear, seat], 1.7, frame);
  line(g, [headB, front], mtb ? 3.6 : 2.2, mtb ? ink : frame);
  if (mtb) line(g, [headB, [headB[0] + 4.6, headB[1] + 9]], 2.6, steel);
  line(g, [seat, bb, headB, headT, seat], fw, frame);
  line(g, [seat, [-12, -47.5]], 2, steel);
  limb(g, [-17.5, -48.3], [-6.5, -47.6], 1.9, 1.2, ink);
  if (mtb) line(g, [headT, [18.5, -57], [22, -60]], 2.2, ink);
  else line(g, [headT, [18, -56], [24, -57.2], [27.4, -54], [26, -48.5], [22.4, -47.6]], 2, ink);
  disc(g, bb[0], bb[1], 4.6, ink); disc(g, bb[0], bb[1], 2, steel);
  line(g, [bb, foot(ph)], 2.4, steel);
  leg(ph, tone);
  const hd = step(sh, -13.5, -lean * 0.62);
  limb(g, step(sh, -4, -lean * 0.8), hd, 3, 3, css(far(look.skin)));
  g.save(); // stesso busto della corsa, inclinato sul manubrio
  g.translate(hip[0], hip[1]); g.rotate(lean * R);
  g.fillStyle = css(tone(look.top));
  g.beginPath(); g.moveTo(-6.8, -1.5); g.quadraticCurveTo(-8.6, -16, -6.4, -29.5); g.quadraticCurveTo(-2, -33.6, 3.8, -31); g.quadraticCurveTo(8.2, -21, 6.6, -0.6); g.closePath(); g.fill();
  g.clip();
  g.fillStyle = css(tone(mix(look.top, pal.ground, 0.3)), 0.5);
  g.beginPath(); g.ellipse(7.5, -12, 4.6, 18, 0.1, 0, 7); g.fill();
  g.restore();
  g.save();
  g.translate(hd[0], hd[1]); g.rotate((mtb ? 2 : 6) * R);
  head(g, look.style === "cap" || look.style === "bun" || look.style === "ricci" ? { ...look, style: "corti" } : look, tone, Math.sin(ph * 4 * Math.PI) * 1.4);
  helmet(g, mix(look.top, [255, 255, 255], 0.25), tone, mtb);
  g.restore();
  arm(tone);
  return { lamp: [grip[0] + 3, grip[1]] };
}

function conifer(g: G, x: number, y: number, h: number, c: string, trunk = c) {
  g.fillStyle = trunk; g.fillRect(x - h * 0.03, y - h * 0.2, h * 0.06, h * 0.28);
  g.fillStyle = c; g.beginPath();
  for (const [b, t, w] of [[0.1, 0.56, 0.25], [0.34, 0.78, 0.2], [0.58, 1, 0.14]]) {
    g.moveTo(x, y - h * t); g.quadraticCurveTo(x + w * h * 0.4, y - h * (b + 0.1), x + w * h, y - h * b);
    g.quadraticCurveTo(x, y - h * (b - 0.05), x - w * h, y - h * b); g.quadraticCurveTo(x - w * h * 0.4, y - h * (b + 0.1), x, y - h * t);
  }
  g.fill();
}
function rock(g: G, x: number, y: number, s: number, c: RGB, light: RGB) {
  poly(g, [[x - 15 * s, y], [x - 11 * s, y - 9 * s], [x - 2 * s, y - 14 * s], [x + 9 * s, y - 10 * s], [x + 15 * s, y]], css(c));
  poly(g, [[x - 2 * s, y - 14 * s], [x + 9 * s, y - 10 * s], [x + 4 * s, y - 6 * s], [x - 5 * s, y - 8 * s]], css(light));
}

/** Elementi sullo sfondo vicino, al posto di cipressi e campanili della corsa. */
function farProp(g: G, sport: Sport, x: number, y: number, r: number, pal: Palette) {
  const k = hash(r + 40), s = 0.8 + hash(r) * 0.5, t = css(pal.tree), stone = mix(pal.road, pal.m2, 0.4);
  const lit = css(mix(pal.tree, [255, 205, 110], pal.night * 0.95 + (pal.warm > 0.2 && pal.night < 0.5 ? 0.5 : 0)));
  if (sport === "trail") {
    if (k < 0.45) conifer(g, x, y, 46 * s, t);
    else rock(g, x, y + 5, 1.1 * s + 0.3, mix(stone, pal.ground, 0.25), mix(stone, pal.sun, 0.35));
  } else if (sport === "mtb") {
    conifer(g, x, y, (70 + 40 * k) * s, t);
    conifer(g, x + 26, y + 3, (48 + 34 * hash(r + 8)) * s, css(mix(pal.tree, pal.hill, 0.45)));
  } else if (sport === "hike") {
    const wood = css(mix(hex("#7a4a2c"), pal.ground, 0.15 + pal.night * 0.6));
    if (k < 0.4) conifer(g, x, y, 52 * s, t);
    else if (k < 0.72 && r % 6 === 0) { // rifugio con bandiera
      g.fillStyle = css(mix(hex("#efe6d6"), pal.ground, 0.06 + pal.night * 0.66)); g.fillRect(x - 24, y - 13, 48, 20);
      g.fillStyle = wood; g.fillRect(x - 24, y - 27, 48, 15);
      poly(g, [[x - 31, y - 25], [x, y - 44], [x + 31, y - 25]], css(mix(hex("#a33a28"), pal.ground, 0.12 + pal.night * 0.6)));
      g.fillStyle = lit; for (const a of [-17, -3, 11]) g.fillRect(x + a, y - 23, 6, 7);
      line(g, [[x + 38, y + 6], [x + 38, y - 44]], 1.4, t);
      ["#2f9d5a", "#f5f2ea", "#e0402f"].forEach((c, i) => { g.fillStyle = css(mix(hex(c), pal.ground, pal.night * 0.5)); g.fillRect(x + 39 + i * 5, y - 44, 5, 10); });
    } else if (k < 0.72) { // mucca al pascolo
      const b = css(mix(hex("#f3ece2"), pal.ground, 0.05 + pal.night * 0.6)), n = css(mix(hex("#6b4130"), pal.ground, pal.night * 0.6));
      g.fillStyle = b; for (const a of [-8, -5, 5, 8]) g.fillRect(x + a - 1, y - 7, 2, 9);
      limb(g, [x - 7, y - 11], [x + 7, y - 11], 5, 5, b); disc(g, x - 3, y - 12, 3.4, n); disc(g, x + 6, y - 9, 2.6, n);
      limb(g, [x + 13, y - 13], [x + 16, y - 8], 2.8, 2, n);
    } else rock(g, x, y + 4, s, mix(stone, pal.ground, 0.2), mix(stone, pal.sun, 0.4));
  }
}

/** A bordo strada, alla velocità del terreno. */
function roadside(g: G, sport: Sport, x: number, y: number, r: number, pal: Palette) {
  const k = hash(r + 61), lit = (h: string) => css(mix(mix(hex(h), pal.tint, pal.warm * 0.6), pal.ground, pal.night * 0.6)), stone = mix(pal.road, pal.m2, 0.4);
  if (sport === "ride") {
    if (k < 0.55) { // guardrail
      for (let i = 0; i <= 4; i++) { g.fillStyle = lit("#7d8494"); g.fillRect(x + i * 46 - 2, y - 16, 4, 18); }
      g.fillStyle = lit("#c9ced8"); g.fillRect(x - 6, y - 19, 196, 9);
      g.fillStyle = lit("#949cab"); g.fillRect(x - 6, y - 15.5, 196, 2);
    } else if (k < 0.8) { // pietra chilometrica
      g.fillStyle = lit("#f4f1ea"); g.beginPath(); g.moveTo(x - 9, y + 2); g.lineTo(x - 9, y - 16); g.arc(x, y - 16, 9, Math.PI, 0); g.lineTo(x + 9, y + 2); g.fill();
      g.fillStyle = lit("#e0402f"); g.beginPath(); g.arc(x, y - 16, 9, Math.PI, 0); g.fill();
    } else for (const a of [0, 90]) { g.fillStyle = lit("#f4f1ea"); g.fillRect(x + a - 2.5, y - 24, 5, 26); g.fillStyle = lit("#e0402f"); g.fillRect(x + a - 2.5, y - 20, 5, 5); }
  } else if (sport === "trail") {
    if (k < 0.3) { // bandierina del tracciato
      line(g, [[x, y + 3], [x, y - 30]], 1.6, lit("#f4f1ea")); poly(g, [[x, y - 31], [x + 17, y - 26], [x, y - 20]], lit("#ff4b2b"));
    } else if (k < 0.5) [[0, 1], [1, 0.75], [-1, 0.52], [0, 0.34]].forEach(([a, s], i) => { // ometto di pietre
      g.fillStyle = css(mix(stone, i % 2 ? pal.sun : pal.ground, 0.25)); g.beginPath(); g.ellipse(x + a, y - 2 - i * 6.4, 13 * s, 4.2, 0, 0, 7); g.fill();
    });
    else rock(g, x, y + 4, 0.8 + k, mix(stone, pal.ground, 0.3), mix(stone, pal.sun, 0.35));
  } else if (sport === "mtb") {
    if (k < 0.55) conifer(g, x, y + 2, 120 + 60 * hash(r + 3), css(mix(pal.tree, pal.ground, 0.35)));
    else if (k < 0.75) { limb(g, [x - 24, y - 5], [x + 24, y - 5], 7, 7, lit("#7a4f30")); disc(g, x + 24, y - 5, 6.6, lit("#d9a871")); disc(g, x + 24, y - 5, 3.4, lit("#b98550")); }
    else rock(g, x, y + 3, 1, mix(stone, pal.ground, 0.5), mix(stone, pal.hill, 0.3));
  } else if (sport === "hike") {
    if (k < 0.3) { // segnavia
      line(g, [[x, y + 4], [x, y - 50]], 4, lit("#7a4a2c"));
      [[-47, 1], [-34, -1]].forEach(([h, d]) => {
        poly(g, [[x - 20 * d, y + h], [x + 18 * d, y + h], [x + 26 * d, y + h + 5], [x + 18 * d, y + h + 10], [x - 20 * d, y + h + 10]], lit("#f4f1ea"));
        g.fillStyle = lit("#d83a2a"); g.fillRect(x - 20 * d - (d < 0 ? 5 : 0), y + h, 5, 10);
      });
    } else if (k < 0.65) { // staccionata
      for (let i = 0; i < 4; i++) line(g, [[x + i * 38, y + 3], [x + i * 38, y - 19]], 4, lit("#8a5a38"));
      for (const h of [-15, -7]) line(g, [[x - 6, y + h], [x + 120, y + h + 1]], 2.8, lit("#a06f48"));
    } else { rock(g, x, y + 4, 1.1, mix(stone, pal.ground, 0.2), mix(stone, pal.sun, 0.4)); g.fillStyle = lit("#d83a2a"); g.fillRect(x - 6, y - 5, 9, 2.6); g.fillStyle = lit("#ffffff"); g.fillRect(x - 6, y - 2.4, 9, 2.6); }
  }
}

function runner(g: G, look: Look, phase: number, pal: Palette, jump = 0, sport: Sport = "run") {
  const walk = sport === "hike", T = walk ? THIGH_W : THIGH, N = walk ? KNEE_W : KNEE, F = walk ? FOOT_W : FOOT;
  if (walk) look = { ...look, long: true, shoe: hex("#8a5230") };
  const tone: Tone = (c) => mix(c, pal.tint, pal.warm);
  const far: Tone = (c) => tone(mix(c, pal.ground, 0.3));
  const q = ((phase % 0.5) + 0.5) % 0.5;
  const lift = q > 0.33 ? Math.sin(((q - 0.33) / 0.17) * Math.PI) * 3.6 : -Math.sin((q / 0.33) * Math.PI) * 1.1;
  const stand = (p: number) => { const a = key(T, p), f = key(F, p); return 23.5 * Math.cos(a * R) + 23 * Math.cos((a - key(N, p)) * R) + 4.4 + Math.max(0, Math.sin(-f * R) * 9); };
  const hip = [0, -((walk ? Math.max(stand(phase), stand(phase + 0.5)) : 48.5 + lift) + jump)];
  const lean = (walk ? 12 : sport === "trail" ? 15 : 9) + Math.sin(phase * 4 * Math.PI) * (walk ? 0.7 : 1.5);
  const sh = step(hip, -28, -lean),
    neck = step(hip, -33, -lean),
    hd = step(hip, -41.5, -lean * 0.9);

  const leg = (p: number, c: Tone) => {
    const th = key(T, p),
      kn = step(hip, 23.5, th),
      sa = th - key(N, p),
      an = step(kn, 23, sa);
    const skin = css(look.long ? c(look.short) : c(look.skin));
    limb(g, kn, an, 4, 2.5, skin);
    limb(g, hip, kn, 6.6, 4.1, skin);
    g.fillStyle = css(c([245, 245, 245]));
    limb(g, step(an, -3.4, sa), an, 2.7, 2.6, css(c([245, 245, 245])));
    if (!look.long) limb(g, hip, step(hip, 13.5, th), 7.2, 6.5, css(c(look.short)));
    g.save();
    g.translate(an[0], an[1]);
    g.rotate(-key(F, p) * R);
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
      ua = walk ? 14 - 20 * Math.cos((p - 0.9) * 2 * Math.PI) : -10 - 40 * Math.cos((p - 0.8) * 2 * Math.PI),
      el = step(s0, 14, ua);
    const wr = step(el, 12.5, ua + (walk ? 62 : 92 + 16 * Math.cos((p - 0.3) * 2 * Math.PI)));
    if (walk) { // bastoncino: puntato in appoggio, sollevato quando torna avanti
      const up = Math.max(0, Math.sin((p - 0.42) * 2 * Math.PI)) * 7, tip = [wr[0] - 13 + up * 0.8, -up - jump];
      line(g, [[wr[0] + 1, wr[1] - 4], tip], 1.7, css(c([60, 64, 78])));
      line(g, [[tip[0] - 2.5, tip[1] - 4], [tip[0] + 3.5, tip[1] - 4.5]], 1.5, css(c([255, 75, 43])));
    }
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
  if (walk) { // zaino con materassino
    g.save(); g.translate(sh[0], sh[1]); g.rotate(lean * R);
    const bag = mix(look.short, [255, 138, 60], 0.55);
    g.fillStyle = css(tone(bag)); g.beginPath(); g.roundRect(-22, -6, 18, 31, 7); g.fill();
    g.fillStyle = css(tone(mix(bag, pal.ground, 0.35))); g.beginPath(); g.roundRect(-24, 9, 11, 13, 4); g.fill();
    limb(g, [-19, -9], [-8, -9], 4.2, 4.2, css(tone([47, 130, 135])));
    g.restore();
  }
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
  if (walk) line(g, [[sh[0] - 4, sh[1] - 2], [sh[0] + 4.5, sh[1] + 6], [sh[0] + 1, sh[1] + 18]], 2.3, css(tone(mix(look.short, pal.ground, 0.3))));
  if (sport === "trail") { // gilet idrico con borraccia
    const v = css(tone([32, 36, 52]));
    g.save(); g.translate(sh[0], sh[1]); g.rotate(lean * R);
    g.fillStyle = v; g.beginPath(); g.roundRect(-11.5, -3, 8.5, 19, 4); g.fill();
    line(g, [[-5, -3], [3, 1], [4, 12], [-6, 14]], 2.6, v);
    g.fillStyle = css(tone([120, 215, 235])); g.beginPath(); g.roundRect(2, 1.5, 5, 9, 2); g.fill();
    g.restore();
  }
  g.save();
  g.translate(hd[0], hd[1]);
  g.rotate(lean * 0.3 * R);
  head(g, look, tone, Math.sin(phase * 4 * Math.PI + 1) * 1.7);
  if (walk && look.style !== "ricci" && look.style !== "bun") { // cappellino tecnico: visiera curva, retina, fascia riflettente
    const cap = tone(mix(look.top, [24, 30, 48], 0.72)), hi = css(tone(mix(look.top, [255, 255, 255], 0.2)));
    g.fillStyle = css(cap); g.beginPath(); g.moveTo(-7.5, -3.2); g.bezierCurveTo(-8.4, -13, 5.2, -13.6, 6.5, -4.7); g.closePath(); g.fill();
    g.fillStyle = css(mix(cap, [255, 255, 255], 0.2)); g.beginPath(); g.moveTo(-7.5, -3.3); g.bezierCurveTo(-8, -9, -5, -11, -2.4, -11); g.quadraticCurveTo(-3.6, -7, -2.6, -3.9); g.closePath(); g.fill();
    g.fillStyle = hi; g.beginPath(); g.moveTo(5.4, -6); g.quadraticCurveTo(11, -5.8, 13.2, -2.9); g.quadraticCurveTo(9, -4, 5.6, -3.8); g.closePath(); g.fill();
    line(g, [[-7.3, -3.7], [6.2, -4.7]], 1.3, hi);
    poly(g, [[1, -9.4], [3.6, -6.3], [-0.6, -6.3]], "rgba(255,255,255,.9)");
  } else if (walk) { // fascia tecnica
    line(g, [[-7.4, -4.6], [-1, -6.3], [6, -5.7]], 3.2, css(tone([47, 130, 135])));
    line(g, [[-7.2, -4.9], [-1, -6.6], [5.9, -6]], 0.8, css(tone([255, 197, 49])));
  }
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

type Runner = { id: number; look: Look; x: number | null; jump: number; foot: number; lip?: number };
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
  sport: Sport = "run";
  private old: HTMLCanvasElement | null = null;
  private fade = 0;
  private fadeAt = 0;
  private peaks: Record<number, { c: HTMLCanvasElement; pal: Palette; sport: Sport; W: number; base: number; d: number; off: number }> = {};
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
  /** Cambia sport: la scena di prima sfuma in quella nuova. */
  setSport(sport: Sport) {
    if (sport === this.sport) return;
    if (this.W && this.t > 0 && !this.still) {
      this.old = document.createElement("canvas");
      this.old.width = this.c.width; this.old.height = this.c.height;
      this.old.getContext("2d")!.drawImage(this.c, 0, 0);
      this.fade = 1;
      this.fadeAt = performance.now();
    }
    this.sport = sport;
    this.dust = [];
    this.squad.forEach((q) => (q.lip = undefined));
    if (this.still) this.frame(0);
  }
  /** Quota del terreno rispetto alla strada piana (negativa = più in alto). */
  private rise(x: number) {
    const w = WORLD[this.sport], u = x + this.dist, tilt = Math.sign(w.tilt) * Math.min(Math.abs(w.tilt), (this.sport === "trail" ? 92 : 44) / this.W);
    return -(x - this.W / 2) * tilt + w.amp * (Math.sin(u * 0.011) + 0.45 * Math.sin(u * 0.027 + 1));
  }
  private slope(x: number) {
    const w = WORLD[this.sport];
    return -(x - this.W / 2) * Math.sign(w.tilt) * Math.min(Math.abs(w.tilt), (this.sport === "trail" ? 92 : 44) / this.W);
  }
  private ramp(x: number) {
    const u = (((x + this.dist) % LIP) + LIP) % LIP;
    return this.sport === "mtb" && u < RAMP ? KICK * Math.pow(u / RAMP, 1.7) : 0;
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
    const sp = this.sport, tooth = (w: number, h: number) => { const i = Math.floor(x / w), f = x / w - i; return (1 - Math.abs(f * 2 - 1)) * h * (0.45 + hash(i) * 0.55); };
    if (sp === "ride") {
      if (k === 0) return 30 + Math.sin(x * 0.008) * 22 + Math.sin(x * 0.019 + 1) * 8;
      if (k === 1) return 24 + Math.sin(x * 0.009 + 2) * 20;
      if (k === 2) return 22 + Math.sin(x * 0.008 + 0.6) * 18;
    } else if (sp === "trail") {
      if (k === 0) return Math.pow(1 - Math.abs(Math.sin(x * 0.0056 + 0.5)), 1.1) * 150 + (1 - Math.abs(Math.sin(x * 0.019 + 1.3))) * 36 + tooth(23, 13) + tooth(9, 5);
      if (k === 1) return (1 - Math.abs(Math.sin(x * 0.0076 + 2))) * 92 + (1 - Math.abs(Math.sin(x * 0.027))) * 20 + tooth(15, 8);
    } else if (sp === "mtb") {
      if (k === 0) return 44 + Math.sin(x * 0.0092) * 24 + Math.sin(x * 0.02) * 8;
      if (k === 1) return 38 + Math.sin(x * 0.0085 + 2) * 20 + tooth(12, 13);
      if (k === 2) return 40 + Math.sin(x * 0.0105) * 12 + tooth(18, 26);
    } else if (sp === "hike" && k === 0) { // torri dolomitiche
      const c = 62, i = Math.floor(x / c), f = x / c - i, a = (j: number) => (hash(j + 50) > 0.5 ? 62 + hash(j + 3) * 48 : 20 + hash(j + 3) * 26);
      const e = clamp((f - 0.5) / 0.5), q = e * e * (3 - 2 * e);
      return a(i) + (a(i + 1) - a(i)) * q + tooth(41, 46) + tooth(17, 15) + tooth(7, 5);
    }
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
    for (let x = -4 - (off % 3); x <= W + 6; x += 3) g.lineTo(x, base - this.ridge(x + off, k) + (k === 3 ? this.slope(x) * 0.7 : 0));
    g.lineTo(W + 6, H);
    g.closePath();
    const f = g.createLinearGradient(0, base - 90, 0, base + 46);
    f.addColorStop(0, css(color));
    f.addColorStop(1, css(low));
    g.fillStyle = f;
    g.fill();
  }
  /** Dà volume alle cime: versante in ombra, canaloni con neve, cenge e ghiaioni. */
  private rocks(base: number, speed: number, k: number, pal: Palette, tint: RGB, dolomite: boolean) {
    // Le cime scorrono di pochi px al secondo: si disegnano su un'immagine larga e si rifanno ogni SPAN px
    const SPAN = 48, off = this.dist * speed, old = this.peaks[k];
    const same = old && old.pal === this.pal && old.sport === this.sport && old.W === this.W && old.base === base && old.d === this.d && off >= old.off && off - old.off < SPAN;
    const w = this.W + SPAN + 8, h = Math.ceil(base) + 8;
    if (!same) {
      const c = old?.c ?? document.createElement("canvas");
      c.width = w * this.d; c.height = h * this.d;
      const g = c.getContext("2d")!;
      g.scale(this.d, this.d);
      this.paintRocks(g, w, off, base, k, pal, tint, dolomite);
      this.peaks[k] = { c, pal: this.pal, sport: this.sport, W: this.W, base, d: this.d, off };
    }
    const now = this.peaks[k];
    this.g.drawImage(now.c, now.off - off, 0, now.c.width / this.d, now.c.height / this.d);
  }
  private paintRocks(g: G, W: number, off: number, base: number, k: number, pal: Palette, tint: RGB, dolomite: boolean) {
    const st = 3, a = Math.floor((off - 260) / st), n = Math.ceil((W + 520) / st);
    const X = (i: number) => (a + i) * st - off, hs = Array.from({ length: n }, (_, i) => this.ridge((a + i) * st, k));
    const win = dolomite ? 7 : 11, tops: number[] = [], side = pal.sx > 0.5 ? -1 : 1;
    for (let i = win; i < n - win; i++) {
      let top = hs[i] > (dolomite ? 58 : k ? 48 : 70);
      for (let j = 1; top && j <= win; j++) top = hs[i] > hs[i - j] && hs[i] >= hs[i + j];
      if (top) tops.push(i);
    }
    const dark = mix(mix(tint, pal.m3, 0.42), pal.top, 0.16), light = mix(tint, pal.sun, 0.5 - pal.night * 0.25);
    const fade = (c: RGB, q: number, y: number) => { const f = g.createLinearGradient(0, y, 0, base + 4); f.addColorStop(0, css(c, q)); f.addColorStop(0.75, css(c, q * 0.6)); f.addColorStop(1, css(c, 0)); return f; };
    g.save();
    g.beginPath(); g.moveTo(X(0), base + 6); hs.forEach((v, i) => g.lineTo(X(i), base - v)); g.lineTo(X(n - 1), base + 6); g.clip();
    for (const t of tops) {
      const id = a + t, y0 = base - hs[t], H0 = hs[t];
      // crinale a zigzag dalla cima al piede
      const rib = (sd: number, drift: number, seed: number): P2[] => Array.from({ length: 8 }, (_, j) => [X(t) + sd * drift * H0 * (j / 7) + (j ? (hash(id * 0.37 + j + seed) - 0.5) * 11 : 0), y0 + (H0 * j) / 7]);
      const flank = (sd: number) => { // segue il profilo fino alla sella
        const out: P2[] = []; let i = t, low = hs[t];
        while (i > 0 && i < n - 1 && Math.abs(i - t) < 80 && hs[i] < low + 9) { low = Math.min(low, hs[i]); out.push([X(i), base - hs[i]]); i += sd; if (i !== t && tops.includes(i)) break; }
        out.push([X(i - sd) - (X(i - sd) - X(t)) * 0.45, base + 4]); return out;
      };
      g.fillStyle = fade(dark, 0.85, y0);
      g.beginPath(); for (const q of [...flank(side), ...rib(-side, 0.07, 0).reverse()]) g.lineTo(q[0], q[1]); g.fill();
      // spigolo illuminato
      const r0 = rib(-side, 0.07, 0), r1 = rib(-side, 0.2, 5);
      g.fillStyle = fade(light, 0.75, y0);
      g.beginPath(); for (const q of [...r0, ...r1.slice(1).reverse()]) g.lineTo(q[0], q[1]); g.fill();
      for (let j = 0; j < 3; j++) { // canaloni
        const sx = X(t) + (hash(id + j * 7) - 0.5) * H0 * 0.55, i = Math.round((sx + off) / st) - a, top = base - (hs[i] ?? 0), L = (base - top) * (0.35 + hash(id + j) * 0.3);
        if (L < 14) continue;
        const sn = mix(pal.sun, pal.cloud, 0.4), w = 2 + hash(id + j + 3) * 2.4, y = top + 7;
        g.fillStyle = css(j === 1 || !dolomite ? dark : mix(sn, pal.ground, pal.night * 0.55), 0.7);
        g.beginPath(); g.moveTo(sx, y); g.lineTo(sx + w, y + L * 0.4); g.lineTo(sx - 1, y + L); g.lineTo(sx - w, y + L * 0.5); g.fill();
      }
      if (dolomite) for (let j = 1; j < 5; j++) { // cenge orizzontali, tipiche della dolomia
        const y = y0 + H0 * (0.16 + j * 0.15), w = 7 + H0 * 0.05 * j, c = X(t) + (hash(id + j * 3) - 0.5) * 12;
        line(g, [[c - w, y + 1.5], [c - w * 0.2, y - 0.6], [c + w, y + 1]], 1.3, css(j % 2 ? dark : light, 0.6));
      }
    }
    g.restore();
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
    const sport = this.sport, world = WORLD[sport];
    this.dist += this.still ? 0 : dt * world.speed;
    this.zoom += (this.zoomTo - this.zoom) * (1 - Math.exp(-dt * 4.5));
    const { g, W, t, d } = this,
      pal = place(this.pal, sport),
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
    if (sport === "run" || sport === "trail") {
      const base = H * 0.69,
        off = this.dist * 0.05,
        snow = 74;
      g.fillStyle = css(mix(pal.m1, pal.sun, 0.62 - pal.night * 0.47), 0.92);
      g.beginPath();
      const under: P2[] = [];
      for (let x = -4 - (off % 2); x <= W + 6; x += 2) {
        const r = this.ridge(x + off, 0),
          low = snow + 7 * Math.sin((x + off) * 0.33) + 4 * Math.sin((x + off) * 0.81);
        g.lineTo(x, base - r);
        under.push([x, base - Math.min(r, low)]);
      }
      for (const [x, y] of under.reverse()) g.lineTo(x, y);
      g.closePath();
      g.fill();
    }
    if (sport === "trail" || sport === "hike") this.rocks(H * 0.69, 0.05, 0, pal, pal.m1, sport === "hike");
    this.layer(H * 0.725, 0.11, 1, pal.m2, mix(pal.m2, pal.low, 0.3));
    if (sport === "trail") this.rocks(H * 0.725, 0.11, 1, pal, pal.m2, false);
    this.layer(H * 0.765, 0.24, 2, pal.m3, mix(pal.m3, pal.hill, 0.5));
    {
      const off = this.dist * 0.42,
        cell = 58,
        a = Math.floor((off - 80) / cell);
      this.layer(H * 0.805, 0.42, 3, pal.hill, sport === "hike" ? mix(pal.hill, pal.tree, 0.3) : pal.tree);
      for (let i = a; i < a + W / cell + 4; i++)
        if (hash(i + 7) > 0.3) {
          const x = i * cell + hash(i) * 30 - off;
          if (sport === "run" || sport === "ride") this.prop(x, H * 0.805 - this.ridge(x + off, 3) + 5 + this.slope(x) * 0.7, sport === "ride" && hash(i + 40) > 0.46 && hash(i + 40) < 0.8 ? i + 0.5 : i, pal);
          else farProp(g, sport, x, H * 0.805 - this.ridge(x + off, 3) + 5 + this.slope(x) * 0.7, i, pal);
        }
    }
    // strada
    const rd = g.createLinearGradient(0, road - 20, 0, road + 26);
    rd.addColorStop(0, css(pal.road));
    rd.addColorStop(1, css(mix(pal.road, pal.ground, 0.5)));
    const top = (x: number) => road + this.rise(x);
    if (sport !== "run") {
      const cell = sport === "mtb" ? 150 : 260, a = Math.floor(this.dist / cell) - 2;
      for (let i = a; i < a + W / cell + 4; i++) {
        const x = i * cell + hash(i + 70) * cell * 0.3 - this.dist;
        roadside(g, sport, x, top(x) - 17, i, pal);
      }
    }
    for (const [dy, fill] of [[-20, rd], [24, css(pal.ground)]] as [number, string | CanvasGradient][]) {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(-10, this.H + 80);
      for (let x = -10; x <= W + 14; x += world.amp ? 6 : W + 20) g.lineTo(x, top(x) + dy);
      g.lineTo(W + 14, top(W + 14) + dy);
      g.lineTo(W + 14, this.H + 80);
      g.fill();
    }
    if (sport === "ride") { // riga laterale e mezzeria
      g.fillStyle = css(mix([255, 255, 255], pal.ground, 0.1 + pal.night * 0.5), 0.9);
      g.fillRect(-10, road - 16, W + 20, 1.6);
      for (let x = -(this.dist % 92) - 46; x < W + 50; x += 92) g.fillRect(x, road + 16, 46, 3);
    }
    if (sport === "mtb") for (let i = Math.floor(this.dist / LIP); i * LIP - this.dist < W + 10; i++) { // rampe di terra
      const x0 = i * LIP - this.dist, pts: P2[] = [[x0, top(x0) + 12]];
      for (let u = 0; u < RAMP; u += 6) pts.push([x0 + u, top(x0 + u) - KICK * Math.pow(u / RAMP, 1.7) - 8]);
      pts.push([x0 + RAMP, top(x0 + RAMP) - KICK - 8], [x0 + RAMP + 7, top(x0 + RAMP) + 12]);
      poly(g, pts, css(mix(pal.road, pal.ground, 0.38)));
      line(g, pts.slice(1, -1), 3, css(mix(pal.road, pal.sun, 0.3)));
    }
    {
      const off = this.dist,
        a = Math.floor(off / 26) - 2;
      g.fillStyle = css(mix(pal.road, pal.ground, 0.35), sport === "ride" ? 0.25 : 0.6);
      for (let i = a; i < a + W / 26 + 5; i++) {
        const x = i * 26 + hash(i) * 20 - off;
        g.beginPath();
        g.ellipse(x, top(x) - 10 + hash(i + 2) * 28, 1 + hash(i + 9) * (sport === "trail" ? 6 : 3.4), sport === "trail" ? 1.8 : 0.9, 0, 0, 7);
        g.fill();
      }
    }
    // squadra
    const n = this.squad.length,
      bike = sport === "ride" || sport === "mtb",
      S = Math.min(this.compact ? 0.82 : 1.24, W / 330, H / 220) * (bike ? 0.94 : 1),
      gap = Math.min(world.gap * S, (W - (bike ? 118 : 74)) / Math.max(1, n - 1)),
      order = [...Array(n).keys()].sort((a, b) => (a % 2) - (b % 2)).reverse();
    this.spots = [];
    for (const i of order) {
      const who = this.squad[i],
        look = who.look,
        s = S * look.h * 0.98,
        goal = W / 2 - (i - (n - 1) / 2) * gap + Math.sin(t * 0.5 + i * 1.7) * 5;
      who.x = who.x === null || this.still ? goal : who.x + (goal - who.x) * (1 - Math.exp(-dt * 2.6));
      const x = who.x,
        y = top(x) + (i % 2 ? -7 : 9) - this.ramp(x),
        ph = t * world.cad * (1 + (i % 3) * 0.013) + i * 0.37;
      if (sport === "mtb") { // al bordo della rampa si decolla
        const lip = Math.floor((x + this.dist - RAMP) / LIP);
        if (who.lip !== undefined && lip > who.lip) who.jump = t;
        who.lip = lip;
      }
      const air = sport === "mtb" ? 0.78 : 0.62, j = t - who.jump, fly = j >= 0 && j < air,
        jump = fly ? Math.sin((j / air) * Math.PI) * 34 + (sport === "mtb" ? KICK * (1 - j / air) : 0) : 0;
      this.spots[i] = { x: W / 2 + (x - W / 2) * z, y: road + (y - road) * z, s: s * z };
      g.fillStyle = css(pal.ground, 0.3 - jump * 0.004);
      g.beginPath();
      g.ellipse(x + 2, y + 1.5, (25 - jump * 0.25) * s * 0.8, 3.4 * s, 0, 0, 7);
      g.fill();
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      let o: { lamp: number[] };
      if (bike) {
        const b = 28 * s, ya = this.rise(x - b) - this.ramp(x - b), yb = this.rise(x + b) - (this.ramp(x + b) || this.ramp(x));
        g.translate(0, -jump);
        g.rotate(fly ? (-0.24 + (j / air) * 0.38) : Math.atan2(yb - ya, 2 * b));
        o = rider(g, look, fly && sport === "mtb" ? 0.02 : ph, this.dist / (20 * s), pal, sport === "mtb", fly ? Math.sin((j / air) * Math.PI) : 0);
      } else o = runner(g, look, ph, pal, jump, sport);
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
      if (sport === "mtb" && !fly && !this.still && Math.random() < dt * 26) this.dust.push({ x: x - 30 * s, y, vx: -90 - Math.random() * 90, vy: -22 - Math.random() * 46, a: 0.5, r: 1.4 + Math.random() * 2.4 });
      if (!this.still && !bike && sport !== "hike" && who.foot !== c) {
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
          y = top(x) + 31 + hash(i + 4) * 7,
          h = (10 + hash(i + 1) * 16) * (sport === "trail" ? 0.6 : 1),
          b = Math.sin(t * 3 + i) * 2 - 5;
        if (sport === "trail" && hash(i + 21) > 0.9) { rock(g, x, y + 8, 1.1, mix(pal.ground, pal.road, 0.25), mix(pal.ground, pal.road, 0.5)); continue; }
        g.strokeStyle = css(mix(pal.ground, pal.hill, hash(i + 6) * 0.8));
        g.lineWidth = 2.6;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x, y + 6);
        g.quadraticCurveTo(x, y - h * 0.5, x + b, y - h);
        g.stroke();
        if (sport === "mtb") { // felci
          if (hash(i + 13) > 0.6) for (let q = 1; q < 6; q++) { const e = q / 6, px = x + b * e * e, py = y - h * 1.1 * e; line(g, [[px - 6 * (1.1 - e), py - 3], [px, py], [px + 6 * (1.1 - e), py - 3]], 1.7, css(mix(pal.hill, pal.m3, 0.5))); }
        } else if (sport === "ride" && hash(i + 13) > 0.8) { // girasoli
          const sun = mix(hex("#ffc531"), pal.ground, pal.night * 0.7), yy = y - h - 9;
          line(g, [[x + b, y - h], [x + b, yy]], 2.4, css(mix(pal.ground, pal.hill, 0.35)));
          for (let q = 0; q < 8; q++) disc(g, x + b + Math.cos(q * 0.785) * 5, yy + Math.sin(q * 0.785) * 5, 2.7, css(sun));
          disc(g, x + b, yy, 3.9, css(mix(hex("#5a3218"), pal.ground, pal.night * 0.6)));
        } else if (sport !== "ride" && hash(i + 13) > (sport === "hike" ? 0.68 : sport === "trail" ? 0.93 : 0.84)) {
          g.fillStyle = css(mix(sport === "hike" ? [[255, 255, 255], [255, 211, 77], [124, 108, 240]][i % 3 < 0 ? 0 : Math.abs(i) % 3] : sport === "trail" ? [190, 150, 240] : [255, 75, 43], pal.ground, pal.night * 0.7));
          g.beginPath();
          g.arc(x + b, y - h - 1, 3.4, 0, 7);
          g.fill();
        }
      }
    }
    g.restore();
    if (this.old) {
      this.fade = 1 - (performance.now() - this.fadeAt) / 700;
      if (this.fade <= 0) this.old = null;
      else {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = this.fade;
        g.drawImage(this.old, 0, 0, this.c.width, this.c.height);
        g.globalAlpha = 1;
      }
    }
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
