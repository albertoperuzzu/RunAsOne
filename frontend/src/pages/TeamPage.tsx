import { useMemo, useState, type FormEvent } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Pencil, Plus } from "lucide-react";
import Board from "../components/Board";
import EventForm from "../components/EventForm";
import EventTicket from "../components/EventTicket";
import PathCard from "../components/PathCard";
import PathSheet from "../components/PathSheet";
import TeamForm from "../components/TeamForm";
import { Face } from "../design/Runners";
import { useFeedback } from "../design/Feedback";
import { BackButton, Empty, Failure, Field, Loading, Screen, Segments, SmallScene } from "../design/ui";
import { fileUrl, messageOf, useApi, useLoad } from "../lib/api";
import { lightFor } from "../lib/format";
import { useMe, useTeams } from "../lib/me";
import type { Member, PathData, Team, TeamEvent } from "../lib/types";

type Tab = "bacheca" | "uscite" | "percorsi" | "persone";
const TABS: [Tab, string][] = [["bacheca", "Bacheca"], ["uscite", "Uscite"], ["percorsi", "Percorsi"], ["persone", "Persone"]];

export default function TeamPage() {
  const { id } = useParams();
  const [query, setQuery] = useSearchParams();
  const tab = TABS.find(([t]) => t === query.get("vista"))?.[0] ?? "bacheca";
  const me = useMe().data;
  const teams = useTeams();
  const team = useLoad<Team>(`/db/teams/${id}`);
  const next = useLoad<TeamEvent[]>(`/db/teams/${id}/events`);
  const past = useLoad<TeamEvent[]>(`/db/teams/${id}/past_events`);
  const paths = useLoad<PathData[]>(`/paths/team/${id}`);
  const [form, setForm] = useState<"team" | "event" | null>(null);
  const [path, setPath] = useState<PathData | null>(null);

  const t = team.data;
  const ids = useMemo(() => t?.members.map((m) => m.id) ?? [], [t]);
  const byDate = (list: TeamEvent[] | undefined, way: 1 | -1) => [...(list ?? [])].sort((a, b) => way * (a.date + a.hour).localeCompare(b.date + b.hour));
  const upcoming = byDate(next.data, 1), done = byDate(past.data, -1);

  return (
    <>
      <Screen
        height="320px"
        art={<SmallScene light={upcoming[0] ? lightFor(upcoming[0].date, upcoming[0].hour) : "mattina"} ids={ids} />}
        bar={<><BackButton to="/teams" />{t?.is_admin && <button className="r-glass" aria-label="Modifica squadra" onClick={() => setForm("team")}><Pencil /></button>}{t?.image_url && <img src={fileUrl(t.image_url)} alt="" className="r-face border border-white/70" style={{ "--s": "46px" } as React.CSSProperties} />}</>}
        head={t && <div className="r-head"><h1 className="r-title">{t.name}</h1></div>}
      >
        {team.error && !t ? <Failure text={team.error} retry={team.reload} /> : !t ? <Loading /> : (
          <>
            <Segments value={tab} options={TABS} onChange={(v) => setQuery({ vista: v }, { replace: true })} />
            <div className="r-stack">
              {tab === "bacheca" && <Board teamId={t.id} isAdmin={t.is_admin} me={me?.id} events={[...upcoming, ...done]} />}
              {tab === "uscite" && (next.error ? <Failure text={next.error} retry={next.reload} /> : !next.data ? <Loading /> : (
                <>
                  {upcoming.length ? <div className="r-list">{upcoming.map((e, i) => <EventTicket key={e.id} event={e} teamId={t.id} i={i} />)}</div> : <Empty title="Strada libera" text="Nessuna uscita in programma." />}
                  <button className="r-btn wide mt-4" onClick={() => setForm("event")}><Plus />Nuova uscita</button>
                  {done.length > 0 && <><h2 className="mt-8 mb-3">Già corse</h2><div className="r-list">{done.map((e, i) => <EventTicket key={e.id} event={e} teamId={t.id} past i={i} />)}</div></>}
                </>
              ))}
              {tab === "percorsi" && (paths.error ? <Failure text={paths.error} retry={paths.reload} /> : !paths.data ? <Loading /> : paths.data.length === 0 ? <Empty title="Ancora nessuna traccia" text="I percorsi caricati dai compagni compaiono qui." /> : (
                <div className="r-list">{paths.data.map((p, i) => <PathCard key={p.id} path={p} i={i} onOpen={() => setPath(p)} />)}</div>
              ))}
              {tab === "persone" && <People team={t} onChange={() => { team.reload(); teams.reload(); }} />}
            </div>
          </>
        )}
      </Screen>
      {form === "team" && t && <TeamForm team={t} onClose={() => setForm(null)} onSaved={() => { setForm(null); team.reload(); teams.reload(); }} />}
      {form === "event" && t && teams.data && <EventForm teams={teams.data} teamId={t.id} onClose={() => setForm(null)} onSaved={() => { setForm(null); next.reload(); past.reload(); }} />}
      {path && <PathSheet path={path} onClose={() => setPath(null)} />}
    </>
  );
}

function People({ team, onChange }: { team: Team; onChange: () => void }) {
  const api = useApi();
  const { ask, say } = useFeedback();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/handle_invites/teams/${team.id}/invite`, { method: "POST", body: new URLSearchParams({ email: email.trim() }) });
      say("Invito inviato");
      setEmail("");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (m: Member) => {
    if (!(await ask({ title: `Togli ${m.name}?`, text: "Potrai invitare di nuovo questa persona.", action: "Togli dalla squadra" }))) return;
    try {
      await api(`/handle_invites/${team.id}/remove_member/${m.id}`, { method: "DELETE" });
      onChange();
    } catch (err) {
      say(messageOf(err));
    }
  };

  return (
    <div className="grid gap-6">
      <div className="r-group">
        {team.members.map((m) => (
          <div key={m.id}>
            <Face id={m.id} photo={m.profile_img_url} size={48} />
            <span><b className="font-semibold">{m.name}</b>{m.role === "admin" && <small>Gestisce la squadra</small>}</span>
            {team.is_admin && m.role !== "admin" && <button className="r-chip" onClick={() => remove(m)}>Togli</button>}
          </div>
        ))}
      </div>
      {team.is_admin && (
        <form className="r-form" onSubmit={invite}>
          <h2>Invita qualcuno</h2>
          <Field label="Email con cui è iscritto a RunAsOne"><input type="email" required autoComplete="off" placeholder="nome@esempio.it" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {error && <p className="r-err" role="alert">{error}</p>}
          <button className="r-btn wide" disabled={busy}>{busy ? "Invio" : "Manda l'invito"}</button>
        </form>
      )}
    </div>
  );
}
