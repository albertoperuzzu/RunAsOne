export type Photo = { id: number; photo_url: string; user_id: number };

export type Activity = {
  id: number;
  name: string;
  distance: number | null; // metri
  elevation?: number | null;
  avg_speed?: number | null; // m/s
  duration?: number | null; // secondi, se la fonte lo fornisce
  activity_type?: string | null;
  source?: string | null; // "apple_health" dall'app per iPhone
  date: string;
  summary_polyline?: string | null;
};

export type TeamSummary = {
  id: number;
  name: string;
  image_url: string | null;
  is_admin: boolean;
  members: { id: number; email: string }[];
};

export type Member = { id: number; name: string; profile_img_url: string; role: string };
export type Team = { id: number; name: string; image_url: string | null; is_admin: boolean; members: Member[] };

export type TeamEvent = {
  id: number;
  creator_id: number;
  name: string;
  date: string;
  hour: string;
  description: string;
  start_place: string;
  end_place?: string | null;
  event_type?: string | null;
  distance_km?: number | null;
  event_img_url?: string | null;
  path_id?: number | null;
  photos?: Photo[];
};

export type CalendarEvent = Omit<TeamEvent, "creator_id" | "path_id" | "photos"> & { team_id: number; team_name: string };

/** Voce personale del calendario: gara o promemoria per il pettorale. */
export type CalendarItem = {
  id: number;
  kind: "race" | "bib";
  date: string;
  title: string | null;
  notes: string | null;
  place: string | null;
  hour: string | null;
  url: string | null;
  distance_km: number | null;
  elevation_m: number | null;
};

export type Post = {
  id: number;
  title: string;
  description: string;
  photo_url: string | null;
  event_id: number | null;
  created_at: string;
  user: { id: number; name: string; profile_img_url: string };
  event?: { id: number; name: string } | null;
  photos?: Photo[];
};

export type PathData = {
  id: number;
  name: string;
  photo_url: string | null;
  summary_polyline: string | null;
  distance: number | null; // metri
  elevation_gain: number | null;
  gpx_url?: string | null;
  created_at: string;
  user?: { id: number; name: string; profile_img_url: string };
};

export type Invite = { id: number; team_id: number; team: { name: string } };

export type UserInfo = { id: number; name: string; email: string; profile_img_url: string; paths_count: number; teams_count: number };
