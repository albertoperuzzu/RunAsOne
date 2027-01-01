export type Category = "run" | "trail" | "hike" | "ride" | "other";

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
};
