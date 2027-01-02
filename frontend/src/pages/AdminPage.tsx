import { useState } from "react";
import { Face } from "../design/Runners";
import { Empty, Failure, Loading, Logo, Screen, Segments, SmallScene } from "../design/ui";
import { fileUrl, useLoad } from "../lib/api";
import { day } from "../lib/format";
import NotFoundPage from "./NotFoundPage";

type AdminUser = {
  id: number; name: string; email: string; profile_img_url: string | null;
  garmin: boolean; strava: boolean; ultrahuman: boolean; apple: boolean;
  activities: number; last_activity: string | null; last_seen: string | null;
  teams: { id: number; name: string; role: string }[];
};
type AdminTeam = {
  id: number; name: string; image_url: string | null;
  members: { id: number; name: string; email: string; role: string }[];
  events: number; posts: number; pending_invites: number;
};
type Overview = { users: AdminUser[]; teams: AdminTeam[] };
type Section = "users" | "teams";

const SOURCES = [["garmin", "Garmin"], ["strava", "Strava"], ["ultrahuman", "Ultrahuman"], ["apple", "Apple Salute"]] as const;
const fullDate = (iso: string) => day(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });
const dateTime = (iso: string) => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function UserCard({ user: u }: { user: AdminUser }) {
  const linked = SOURCES.filter(([key]) => u[key]);
  return (
    <article className="r-card">
      <div className="flex items-center gap-3">
        <Face id={u.id} photo={u.profile_img_url} size={46} />
        <div className="min-w-0"><h2 className="break-words">{u.name}</h2><p className="r-mut break-all">{u.email}</p></div>
      </div>
      <div className="r-chips mt-3">{linked.length ? linked.map(([key, label]) => <span key={key} className="r-chip">{label}</span>) : <span className="r-mut">Nessun servizio collegato</span>}</div>
      <p className="mt-3 break-words">{u.teams.length ? u.teams.map((t) => t.name + (t.role === "admin" ? " (admin)" : "")).join(", ") : "Nessuna squadra"}</p>
      <p className="r-mut mt-1">{u.activities} attività{u.last_activity && `, ultima ${fullDate(u.last_activity)}`}</p>
      <p className="r-mut">Ultimo accesso: {u.last_seen ? dateTime(u.last_seen) : "non ancora registrato"}</p>
    </article>
  );
}

function TeamCard({ team: t }: { team: AdminTeam }) {
  return (
    <article className="r-card">
      <div className="flex items-center gap-3">
        {t.image_url && <img src={fileUrl(t.image_url)} alt="" className="w-[46px] h-[46px] rounded-full object-cover shrink-0" />}
        <div className="min-w-0"><h2 className="break-words">{t.name}</h2><p className="r-mut">Membri: {t.members.length} · Uscite: {t.events} · Post: {t.posts} · Inviti in attesa: {t.pending_invites}</p></div>
      </div>
      <ul className="mt-3 grid gap-2">
        {t.members.map((m) => <li key={m.id} className="break-words">{m.name}{m.role === "admin" && " (admin)"}<span className="r-mut block break-all">{m.email}</span></li>)}
      </ul>
    </article>
  );
}

/** Non è collegata da nessuna parte dell'app. Il permesso lo decide il backend: agli altri risponde 404. */
export default function AdminPage() {
  const { data, error, reload } = useLoad<Overview>("/admin/overview");
  const [section, setSection] = useState<Section>("users");
  const [query, setQuery] = useState("");

  if (!data) {
    if (error === "Not Found") return <NotFoundPage />;
    return <div className="p-5">{error ? <Failure text={error} retry={reload} /> : <Loading rows={4} />}</div>;
  }

  const q = query.trim().toLowerCase();
  const has = (...texts: string[]) => texts.some((s) => s.toLowerCase().includes(q));
  const users = data.users.filter((u) => has(u.name, u.email, ...u.teams.map((t) => t.name)));
  const teams = data.teams.filter((t) => has(t.name, ...t.members.flatMap((m) => [m.name, m.email])));
  const shown = section === "users" ? users : teams;
  return (
    <Screen height="220px" art={<SmallScene light="notte" ids={[]} />} bar={<Logo />} head={<div className="r-head"><h1 className="r-title">Admin</h1></div>}>
      <Segments<Section> value={section} onChange={setSection} options={[["users", `Utenti (${data.users.length})`], ["teams", `Squadre (${data.teams.length})`]]} />
      <label className="r-field my-4"><span>Cerca</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, email o squadra" /></label>
      {shown.length === 0 ? <Empty title="Nessun risultato" text={q ? "Prova con un altro nome o un'altra email." : "Non c'è ancora niente da mostrare."} /> : (
        <div className="r-list">{section === "users" ? users.map((u) => <UserCard key={u.id} user={u} />) : teams.map((t) => <TeamCard key={t.id} team={t} />)}</div>
      )}
    </Screen>
  );
}
