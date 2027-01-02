export type Category = "run" | "trail" | "hike" | "ride" | "other";

/** Punteggio dell'uscita: 100 è un'ora alla soglia. */
export type Load = {
  score: number;
  intensity: number; // 1 = soglia
  method: "pace" | "heart";
  value: number; // passo equivalente in piano (s/km) oppure battito medio
  threshold: number;
  rough: boolean; // calcolato dalla media, senza i dati di dettaglio
};

export type ZoneKind = "heart" | "pace";

export type Threshold = {
  /** Primo valore delle zone dalla 2 alla 5: bpm e s/km. */
  zones: Record<ZoneKind, number[] | null>;
  pace_s_km: number | null;
  hr: number | null;
  pace_s_km_estimated: boolean;
  hr_estimated: boolean;
  proposal: { pace_s_km: number; hr: number | null; activity_id: number; name: string; date: string } | null;
};

export type ActivitySummary = {
  id: number;
  name: string;
  category: Category;
  date: string; // ora locale, senza fuso
  distance_m: number;
  duration_s: number | null;
  elevation_gain_m: number | null;
  avg_speed_mps: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  avg_power: number | null;
  avg_cadence: number | null;
  source: string | null;
  has_streams: boolean;
  load: Load | null;
  /** Secondi nelle 5 zone, null se mancano i dati o la soglia. */
  zones: Record<ZoneKind, number[] | null> | null;
  /** Metri -> secondi del tratto più veloce. null: dettagli mancanti o attività non di corsa. */
  efforts: Record<string, number> | null;
};

export type Series = (number | null)[];

export type Streams = {
  time_s: number[];
  distance_m: number[];
  altitude_m?: Series;
  heart_rate?: Series;
  cadence_spm?: Series;
  speed_mps?: Series;
  power_w?: Series;
  lat?: Series;
  lng?: Series;
};

export type Split = {
  index: number;
  start_m: number;
  distance_m: number;
  duration_s: number;
  pace_s_km: number;
  elevation_gain_m: number | null;
  elevation_loss_m: number | null;
  avg_hr: number | null;
  avg_cadence: number | null;
};

export type BestEffort = {
  distance_m: number;
  duration_s: number;
  pace_s_km: number;
  start_m: number;
};

export type Note = {
  kind: string;
  tone: "good" | "watch" | "info";
  title: string;
  text: string;
  value: string | null;
  span: [number, number] | null;
};

export type Terrain = {
  name: "salita" | "piano" | "discesa";
  distance_m: number;
  speed_mps: number;
  adjusted_mps: number;
  avg_hr: number | null;
  avg_power: number | null;
};

export type Power = {
  avg: number | null;
  max: number;
  first: number | null;
  second: number | null;
  best: { seconds: number; watts: number; start_m: number; end_m: number }[];
};

export type Analysis = {
  steady: boolean;
  notes: Note[];
  improve: { title: string; text: string }[];
  heart: { drift_pct: number | null; first_hr: number | null; second_hr: number | null } | null;
  power: Power | null;
  terrain: Terrain[];
  /** Velocità equivalente in piano, campione per campione. */
  adjusted_mps: number[] | null;
  adjusted_avg_mps: number | null;
};

export type ActivityDetail = {
  activity: ActivitySummary;
  polyline: string | null;
  streams: Streams | null;
  streams_error: string | null;
  splits: Split[];
  best_efforts: BestEffort[];
  analysis: Analysis | null;
  threshold: Threshold;
};
