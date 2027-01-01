import type { Light } from "../design/scene";
import type { Activity } from "./types";

const it = "it-IT";
export const km = (v: number, digits = 1) => v.toLocaleString(it, { minimumFractionDigits: 0, maximumFractionDigits: digits });
export const metres = (v: number) => `${Math.round(v).toLocaleString(it)} m`;
export const hour = (h: string) => h.slice(0, 5).replace(/^0/, "");

export function clock(seconds: number): string {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** Data di calendario, senza spostamenti di fuso. */
export const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
export const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const daysFromToday = (d: Date) => Math.round((addDays(d, 0).getTime() - addDays(new Date(), 0).getTime()) / 86400000);
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Oggi", "Domani", "Sabato", "Sabato 9", "Sabato 9 febbraio": solo quanto basta a capirsi. */
export function dayName(d: Date): string {
  const n = daysFromToday(d);
  if (n === 0) return "Oggi";
  if (n === 1) return "Domani";
  if (n === -1) return "Ieri";
  const week = capital(d.toLocaleDateString(it, { weekday: "long" }));
  if (n > 1 && n < 7) return week;
  if (n >= 7 && n < 20) return `${week} ${d.getDate()}`;
  return `${week} ${d.toLocaleDateString(it, { day: "numeric", month: "long" })}`;
}
export const shortDate = (d: Date) => d.toLocaleDateString(it, { day: "numeric", month: "short" });

export function timeAgo(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "adesso";
  if (min < 60) return `${min} min fa`;
  if (min < 1440) return `${Math.floor(min / 60)} h fa`;
  return dayName(new Date(iso));
}

export const movingTime = (a: Activity) => a.duration ?? (a.distance && a.avg_speed ? a.distance / a.avg_speed : null);

/** Luce della scena per data e ora, con alba e tramonto calcolati per il Nord Italia. */
export function lightFor(date: string, time: string): Light {
  const d = day(date), [h, m] = time.split(":").map(Number);
  const yearDay = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000;
  const tilt = -0.4093 * Math.cos((2 * Math.PI * (yearDay + 10)) / 365);
  const half = (Math.acos(-Math.tan((45.4 * Math.PI) / 180) * Math.tan(tilt)) * 12) / Math.PI;
  const lastSunday = (month: number) => { const e = new Date(d.getFullYear(), month + 1, 0); return new Date(d.getFullYear(), month, e.getDate() - e.getDay()); };
  const noon = d >= lastSunday(2) && d < lastSunday(9) ? 13.4 : 12.4; // ora legale
  const t = h + m / 60;
  if (t > noon - half - 0.6 && t < noon - half + 0.9) return "alba";
  if (t > noon + half - 1 && t < noon + half + 0.5) return "tramonto";
  return t >= noon - half && t <= noon + half ? "mattina" : "notte";
}

/** La luce di adesso. */
export const lightNow = () => {
  const d = new Date();
  return lightFor(isoDay(d), `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`);
};
