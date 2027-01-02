import type { Sport } from "../design/scene";
import type { Activity } from "./types";

/** Sport con una scena propria, nell'ordine in cui si scelgono. */
export const SPORTS: { id: Sport; label: string; last: string }[] = [
  { id: "run", label: "Corsa", last: "Ultima corsa" },
  { id: "trail", label: "Trail", last: "Ultimo trail" },
  { id: "ride", label: "Bici", last: "Ultimo giro in bici" },
  { id: "mtb", label: "MTB", last: "Ultimo giro in MTB" },
  { id: "hike", label: "Escursionismo", last: "Ultima escursione" },
];

/** Dal tipo delle varie fonti (trail_running, MountainBikeRide, "Bici da corsa") allo sport. Nel dubbio si corre. */
export function sportOf(type?: string | null): Sport {
  const t = (type ?? "").toLowerCase();
  if (/mountain|mtb/.test(t)) return "mtb";
  if (/trail/.test(t)) return "trail";
  if (/hik|walk|escurs|cammin|trek/.test(t)) return "hike";
  if (/bik|cycl|ride|bici|cicl/.test(t)) return "ride";
  return "run";
}

export const lastLabel = (type?: string | null) => SPORTS.find((s) => s.id === sportOf(type))!.last;

// Ultimo sport visto: la scena parte già giusta, senza aspettare le attività
const KEY = "runasone-sport";
export function savedSport(): Sport {
  try {
    const saved = localStorage.getItem(KEY);
    return SPORTS.find((s) => s.id === saved)?.id ?? "run";
  } catch {
    return "run";
  }
}
export function forgetSport() {
  try { localStorage.removeItem(KEY); } catch { /* memoria del browser non disponibile */ }
}

/** Sport dell'attività più recente. */
export function lastSport(activities?: Activity[]): Sport {
  if (!activities) return savedSport();
  const last = activities.reduce<Activity | null>((a, b) => (a && a.date >= b.date ? a : b), null);
  const sport = sportOf(last?.activity_type);
  try { localStorage.setItem(KEY, sport); } catch { /* memoria del browser non disponibile */ }
  return sport;
}
