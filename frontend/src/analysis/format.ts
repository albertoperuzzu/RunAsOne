import type { Category } from "./types";

export const DASH = "n.d.";

const number = (digits: number) =>
  new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const formatters = [number(0), number(1), number(2)];

export const formatNumber = (v: number | null | undefined, digits: 0 | 1 | 2 = 0) =>
  v == null ? DASH : formatters[digits].format(v);

export const formatKm = (metres: number | null | undefined, digits: 0 | 1 | 2 = 1) =>
  metres == null ? DASH : `${formatNumber(metres / 1000, digits)} km`;

/** 3725 -> "1:02:05", 245 -> "4:05" */
export function formatDuration(seconds: number | null | undefined) {
  if (seconds == null) return DASH;
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const formatHours = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
};

export const effortName = (m: number) =>
  m === 42195 ? "Maratona" : m > 21000 ? "Mezza maratona" : m < 1000 ? `${m} metri` : `${m / 1000} km`;

/** In bici si ragiona in km/h, a piedi in min/km. */
export const usesSpeed = (category: Category) => category === "ride";

/** Valore da mettere sull'asse: s/km oppure km/h. */
export const rateFromSpeed = (mps: number | null | undefined, speed: boolean) =>
  mps == null || mps <= 0 ? null : speed ? mps * 3.6 : 1000 / mps;

export const formatRate = (value: number | null | undefined, speed: boolean) =>
  value == null ? DASH : speed ? `${formatNumber(value, 1)} km/h` : `${formatDuration(value)} /km`;

const day = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short" });
const dayYear = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });
const monthYear = new Intl.DateTimeFormat("it-IT", { month: "short", year: "2-digit" });
const full = new Intl.DateTimeFormat("it-IT", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
});

export const formatDay = (d: Date) => day.format(d);
export const formatDayYear = (d: Date) => dayYear.format(d);
export const formatMonth = (d: Date) => monthYear.format(d);
export const formatFullDate = (iso: string) => full.format(new Date(iso));
