import type { CalendarItem } from "./types";

export const itemName = (i: CalendarItem) => i.title || (i.kind === "race" ? "Gara" : "Pettorale");
