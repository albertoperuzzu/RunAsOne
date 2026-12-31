import type { ActivitySummary, Category, Series } from "./types";

export type Period = "4w" | "13w" | "26w" | "52w" | "all";
export const PERIODS: { id: Period; label: string; weeks: number | null }[] = [
  { id: "4w", label: "4 settimane", weeks: 4 },
  { id: "13w", label: "3 mesi", weeks: 13 },
  { id: "26w", label: "6 mesi", weeks: 26 },
  { id: "52w", label: "1 anno", weeks: 52 },
  { id: "all", label: "Tutto", weeks: null },
];

export type Sport = "running" | "run" | "trail" | "hike" | "ride";
export const SPORTS: { id: Sport; label: string; categories: Category[] }[] = [
  { id: "running", label: "Corsa e trail", categories: ["run", "trail"] },
  { id: "run", label: "Solo corsa", categories: ["run"] },
  { id: "trail", label: "Solo trail", categories: ["trail"] },
  { id: "hike", label: "Escursioni", categories: ["hike"] },
  { id: "ride", label: "Bici", categories: ["ride"] },
];

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// setDate e non millisecondi: con l'ora legale un giorno può durare 23 o 25 ore
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

export type Range = { start: Date; end: Date }; // end escluso

/** Settimane intere da lunedì, più quella in corso. Il periodo precedente è lo stesso
 *  intervallo spostato indietro, così il confronto è a parità di giorni trascorsi. */
export function periodRanges(period: Period, activities: ActivitySummary[], today: Date) {
  const end = addDays(today, 1);
  const weeks = PERIODS.find((p) => p.id === period)!.weeks;
  if (weeks == null) {
    const first = activities.length ? new Date(activities[0].date) : today;
    return { current: { start: mondayOf(first), end }, previous: null };
  }
  const start = addDays(mondayOf(today), -7 * (weeks - 1));
  return {
    current: { start, end },
    previous: { start: addDays(start, -7 * weeks), end: addDays(end, -7 * weeks) },
  };
}

export const inRange = (list: ActivitySummary[], r: Range) =>
  list.filter((a) => {
    const d = new Date(a.date);
    return d >= r.start && d < r.end;
  });

export function totals(list: ActivitySummary[]) {
  let distance = 0, duration = 0, elevation = 0, timedDistance = 0;
  for (const a of list) {
    distance += a.distance_m;
    elevation += a.elevation_gain_m ?? 0;
    if (a.duration_s) {
      duration += a.duration_s;
      timedDistance += a.distance_m;
    }
  }
  return {
    count: list.length, distance, duration, elevation,
    // media vera sul totale, non media delle medie
    speed: duration && timedDistance ? timedDistance / duration : null,
  };
}

export type Bucket = Range & { items: ActivitySummary[] };

export function buckets(list: ActivitySummary[], range: Range, by: "week" | "month"): Bucket[] {
  const out: Bucket[] = [];
  let start = by === "week" ? range.start : new Date(range.start.getFullYear(), range.start.getMonth(), 1);
  while (start < range.end) {
    const end = by === "week" ? addDays(start, 7) : new Date(start.getFullYear(), start.getMonth() + 1, 1);
    out.push({ start, end, items: [] });
    start = end;
  }
  let i = 0;
  for (const a of list) {
    const d = new Date(a.date);
    while (i < out.length - 1 && d >= out[i].end) i++;
    out[i]?.items.push(a);
  }
  return out;
}

/** Km degli ultimi 7 giorni e media settimanale degli ultimi 28, giorno per giorno. */
export function trainingLoad(all: ActivitySummary[], range: Range) {
  const byDay = new Map<number, number>();
  for (const a of all) {
    const key = startOfDay(new Date(a.date)).getTime();
    byDay.set(key, (byDay.get(key) ?? 0) + a.distance_m / 1000);
  }
  const sum = (day: Date, days: number) => {
    let s = 0;
    for (let i = 0; i < days; i++) s += byDay.get(addDays(day, -i).getTime()) ?? 0;
    return s;
  };
  // Prima di 28 giorni di storico la media sarebbe falsata verso il basso
  const reliable = all.length ? addDays(startOfDay(new Date(all[0].date)), 27) : range.end;
  const out: { day: Date; acute: number; chronic: number | null }[] = [];
  for (let day = range.start; day < range.end; day = addDays(day, 1)) {
    out.push({ day, acute: sum(day, 7), chronic: day >= reliable ? sum(day, 28) / 4 : null });
  }
  return out;
}

/** Velocità media pesata sulla distanza nei 28 giorni fino a ciascuna attività. */
export function rollingSpeed(all: ActivitySummary[], points: ActivitySummary[]) {
  return points.map((p) => {
    const end = new Date(p.date);
    const start = addDays(end, -28);
    return totals(all.filter((a) => new Date(a.date) > start && new Date(a.date) <= end)).speed;
  });
}

export function distanceBins(list: ActivitySummary[]) {
  const edges = [0, 5, 10, 15, 21, 30, Infinity];
  return edges.slice(0, -1).map((from, i) => {
    const to = edges[i + 1];
    return {
      label: to === Infinity ? `${from}+` : `${from}-${to}`,
      count: list.filter((a) => a.distance_m / 1000 >= from && a.distance_m / 1000 < to).length,
    };
  });
}

/** Media mobile centrata che salta i valori mancanti. */
export function smooth(values: Series, radius: number): Series {
  return values.map((v, i) => {
    if (v == null) return null;
    let sum = 0, n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      const w = values[j];
      if (w != null) { sum += w; n++; }
    }
    return sum / n;
  });
}

/** Limiti delle zone in % della FC massima. */
export const HR_ZONES = [
  { name: "Z1", label: "Recupero", from: 0, to: 0.6 },
  { name: "Z2", label: "Fondo lento", from: 0.6, to: 0.7 },
  { name: "Z3", label: "Medio", from: 0.7, to: 0.8 },
  { name: "Z4", label: "Soglia", from: 0.8, to: 0.9 },
  { name: "Z5", label: "Massimale", from: 0.9, to: Infinity },
];

export function timeInZones(time: number[], hr: Series, maxHr: number) {
  const seconds = HR_ZONES.map(() => 0);
  for (let i = 1; i < time.length; i++) {
    const v = hr[i];
    if (v == null) continue;
    seconds[HR_ZONES.findIndex((z) => v / maxHr < z.to)] += time[i] - time[i - 1];
  }
  return seconds;
}

/** Tacche "tonde" che coprono l'intervallo. Per i ritmi (secondi) usa multipli di 15/30/60. */
export function niceTicks(min: number, max: number, count = 4, time = false): number[] {
  if (max <= min) max = min + 1;
  const raw = (max - min) / count;
  let step: number;
  if (time) {
    step = [5, 10, 15, 30, 60, 120, 300, 600].find((s) => s >= raw) ?? Math.ceil(raw / 600) * 600;
  } else {
    const pow = 10 ** Math.floor(Math.log10(raw));
    step = (pow >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]).map((m) => m * pow).find((s) => s >= raw)!;
  }
  const ticks = [];
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + 1e-9; k++) ticks.push(k * step || 0); // || 0 evita "-0"
  return ticks;
}
