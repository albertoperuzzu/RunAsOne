import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import EventForm from "../components/EventForm";
import PathSheet from "../components/PathSheet";
import Photos from "../components/Photos";
import { RouteView } from "../design/Route";
import { Face, RunnerScene } from "../design/Runners";
import { useFeedback } from "../design/Feedback";
import { BackButton, Empty, Failure, Loading, Screen } from "../design/ui";
import { fileUrl, messageOf, useApi, useLoad } from "../lib/api";
import { day, dayName, hour, km, lightFor, metres } from "../lib/format";
import { useMe, useTeams } from "../lib/me";
import { sportOf } from "../lib/sport";
import type { PathData, Team, TeamEvent } from "../lib/types";

export default function EventPage() {
  const { id, eventId } = useParams();
  const navigate = useNavigate();
  const api = useApi();
  const { ask, say } = useFeedback();
  const me = useMe().data;
  const teams = useTeams().data;
  const team = useLoad<Team>(`/db/teams/${id}`);
  const next = useLoad<TeamEvent[]>(`/db/teams/${id}/events`);
  const past = useLoad<TeamEvent[]>(`/db/teams/${id}/past_events`);
  const paths = useLoad<PathData[]>(`/paths/team/${id}`).data;
  const [editing, setEditing] = useState(false);
  const [openPath, setOpenPath] = useState(false);

  const find = (list?: TeamEvent[]) => list?.find((e) => e.id === Number(eventId));
  const event = find(next.data) ?? find(past.data);
  const over = !!event && !find(next.data);
  const path = event?.path_id ? paths?.find((p) => p.id === event.path_id) : undefined;
  const light = event ? lightFor(event.date, event.hour) : "mattina";
  const ids = useMemo(() => team.data?.members.map((m) => m.id) ?? [], [team.data]);
  const reload = async () => { await Promise.all([next.reload(), past.reload()]); };
  const error = next.error ?? past.error;

  const remove = async () => {
    if (!event || !(await ask({ title: "Elimini l'uscita?", text: "La squadra non la vedrà più.", action: "Elimina" }))) return;
    try {
      await api(`/db/teams/${id}/events/${event.id}`, { method: "DELETE" });
      say("Uscita eliminata");
      navigate(`/teams/${id}?vista=uscite`, { replace: true });
    } catch (e) {
      say(messageOf(e));
    }
  };

  const mine = !!event && event.creator_id === me?.id;
  const stats: [string, string][] = event ? ([
    event.distance_km ? [`${km(event.distance_km)} km`, "distanza"] : path?.distance ? [`${km(path.distance / 1000)} km`, "distanza"] : null,
    path?.elevation_gain != null ? [metres(path.elevation_gain), "salita"] : null,
    [hour(event.hour), event.start_place],
  ].filter(Boolean) as [string, string][]) : [];

  return (
    <>
      <Screen
        height="max(396px, calc(57svh + 34px))"
        art={<RunnerScene lights={[light]} ids={ids} sport={sportOf(event?.event_type)} zoom={innerHeight < 720 ? 1.03 : 1.07} />}
        bar={<><BackButton to={`/teams/${id}`} />{mine && !over && <><button className="r-glass" aria-label="Modifica" onClick={() => setEditing(true)}><Pencil /></button><button className="r-glass" aria-label="Elimina" onClick={remove}><Trash2 /></button></>}</>}
        head={event && <div className="r-head"><span className="r-when">{dayName(day(event.date))}, ore {hour(event.hour)}</span><h1 className="r-title xl mt-1.5">{event.name}</h1><p>{team.data?.name}{over ? ", già fatta" : ""}</p></div>}
      >
        {error ? <Failure text={error} retry={reload} /> : !event ? (next.data && past.data ? <Empty title="Non c'è più" text="Questa uscita è stata eliminata." /> : <Loading />) : (
          <>
            <section><div className="r-stats">{stats.map(([a, b]) => <div key={b}><b>{a}</b><span>{b}</span></div>)}</div></section>
            {path?.summary_polyline && <section className="r-route"><RouteView encoded={path.summary_polyline} /><span>{path.name}</span></section>}
            {path && <button className="r-btn soft wide mt-3" onClick={() => setOpenPath(true)}>Mappa e GPX</button>}
            <section>
              <p className="whitespace-pre-line">{event.description}</p>
              {event.end_place && <p className="r-mut mt-2">Arrivo: {event.end_place}</p>}
              {event.event_type && <p className="r-mut mt-1">Tipo: {event.event_type}</p>}
            </section>
            {event.event_img_url && <section><img src={fileUrl(event.event_img_url)} alt="" className="w-full max-h-80 object-cover rounded-[28px]" /></section>}
            {team.data && <section><h2 className="mb-3">La squadra</h2><div className="r-faces">{team.data.members.map((m, i) => <div key={m.id} style={{ "--i": i } as React.CSSProperties}><Face id={m.id} photo={m.profile_img_url} size={58} />{m.name}</div>)}</div></section>}
            {((event.photos?.length ?? 0) > 0 || mine || team.data?.is_admin) && <section><h2 className="mb-3">Foto</h2><Photos photos={event.photos ?? []} base={`/db/teams/${id}/events/${event.id}/photos`} canEdit={mine || !!team.data?.is_admin} onChange={reload} /></section>}
          </>
        )}
      </Screen>
      {event && !over && <a className="r-btn r-float" href={`https://maps.apple.com/?q=${encodeURIComponent(event.start_place)}`} target="_blank" rel="noopener noreferrer">Portami al ritrovo</a>}
      {editing && event && teams && <EventForm teams={teams} teamId={Number(id)} event={event} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      {openPath && path && <PathSheet path={path} onClose={() => setOpenPath(false)} />}
    </>
  );
}
