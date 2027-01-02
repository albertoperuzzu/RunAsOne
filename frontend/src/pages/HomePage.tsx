import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Watch } from "lucide-react";
import BellButton from "../components/BellButton";
import InviteBib from "../components/InviteBib";
import Navbar from "../components/Navbar";
import { RouteGlyph } from "../design/Route";
import { Crew, Face, RunnerScene } from "../design/Runners";
import type { Light, Scene } from "../design/scene";
import { CountUp, Logo, Screen } from "../design/ui";
import { useUser } from "../context/UserContext";
import { useLoad, useReturn } from "../lib/api";
import { addDays, capital, clock, day, dayName, hour, isoDay, km, lightFor, monday, movingTime, shortDate } from "../lib/format";
import { lastLabel, lastSport } from "../lib/sport";
import { teamGradient, useMe, useTeams } from "../lib/me";
import type { Activity, CalendarEvent, Invite, TeamSummary } from "../lib/types";

const nowLight = (): Light => {
  const d = new Date();
  return lightFor(isoDay(d), `${d.getHours()}:${d.getMinutes()}`);
};

export default function HomePage() {
  const navigate = useNavigate();
  const { garmin_connected, nickname } = useUser();
  const me = useMe().data;
  const teams = useTeams();
  const calendar = useLoad<CalendarEvent[]>("/db/calendar");
  const { data: activities, reload: reloadActivities } = useLoad<Activity[]>("/db/getDBActivities");
  useReturn(reloadActivities);
  const invites = useLoad<Invite[]>("/handle_invites/check_invites");
  const events = useMemo(() => calendar.data?.slice(0, 6) ?? [], [calendar.data]);

  const sport = useMemo(() => lastSport(activities), [activities]);

  const scene = useRef<Scene | null>(null);
  const deck = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const lights = useMemo(() => (events.length ? events.map((e) => lightFor(e.date, e.hour)) : [nowLight()]), [events]);
  const shown = events[Math.min(Math.round(at), events.length - 1)];
  const squad = useMemo(() => squadOf(teams.data, shown?.team_id, me?.id), [teams.data, shown?.team_id, me?.id]);

  const slide = () => {
    const p = deck.current!.scrollLeft / deck.current!.clientWidth;
    scene.current?.setPosition(p);
    setAt(p);
  };
  const drag = useMouseDrag(deck);

  const openSlide = (e: React.MouseEvent, ev: CalendarEvent) => {
    const box = e.currentTarget.closest(".r-hero")!.getBoundingClientRect();
    if (e.clientX && scene.current?.poke(e.clientX - box.left, e.clientY - box.top)) return;
    navigate(`/teams/${ev.team_id}/events/${ev.id}`);
  };

  const noTeams = teams.data?.length === 0;
  return (
    <>
      <Screen
        height="max(412px, calc(59svh + 34px))"
        art={<RunnerScene lights={lights} ids={squad} sport={sport} onReady={(s) => { scene.current = s; }} />}
        bar={<><Logo /><BellButton /><button className="r-glass overflow-hidden" aria-label="Il tuo profilo" onClick={() => navigate("/profile")}>{me && <Face id={me.id} photo={me.profile_img_url} size={44} />}</button></>}
        head={events.length ? (
          <>
            <div className="r-deck" ref={deck} onScroll={slide} tabIndex={0} role="group" aria-label="Prossime uscite" {...drag}>
              {events.map((e) => (
                <button key={e.id} className="r-slide" onClick={(c) => openSlide(c, e)}>
                  <span className="r-when">{dayName(day(e.date))}, ore {hour(e.hour)}</span>
                  <h1 className="r-title xl">{e.name}</h1>
                  <span className="meta">{e.team_name}<br />{[e.start_place, e.distance_km && `${km(e.distance_km)} km`].filter(Boolean).join(", ")}</span>
                </button>
              ))}
            </div>
            {events.length > 1 && <div className="r-dots" aria-hidden="true">{events.map((e, i) => { const k = Math.max(0, 1 - Math.abs(at - i)); return <i key={e.id} style={{ width: 6 + 16 * k, opacity: 0.5 + 0.5 * k }} />; })}</div>}
          </>
        ) : calendar.data && teams.data ? (
          <div className="r-head">
            <span className="r-when">{nickname ? `Ciao ${nickname}` : "Ciao"}</span>
            <h1 className="r-title xl mt-2">{noTeams ? "Manca la squadra" : "Chi propone?"}</h1>
            <button className="r-btn white small mt-4" onClick={() => navigate(noTeams ? "/teams" : "/calendar?nuova=1")}>{noTeams ? "Crea la tua squadra" : "Proponi un'uscita"}</button>
          </div>
        ) : null}
      >
        {invites.data && invites.data.length > 0 && (
          <section className="mb-7">{invites.data.map((i) => <InviteBib key={i.id} invite={i} name={nickname ?? ""} onDone={() => { invites.reload(); teams.reload(); calendar.reload(); }} />)}</section>
        )}

        {activities && (activities.length ? <Week activities={activities} /> : (
          <Link className="r-last" to="/activities">
            <div className="r-glyph grid place-items-center" style={{ background: "linear-gradient(150deg,#ff8a3c,#ff4b2b)" }}><Watch size={32} /></div>
            <span><b>{garmin_connected ? "Importa le tue corse" : "Porta qui le tue corse"}</b><em>Da Apple Watch o da Garmin</em></span>
            <ChevronRight size={20} />
          </Link>
        ))}

        {teams.data && teams.data.length > 0 && (
          <section>
            <h2>Le tue squadre</h2>
            <div className="r-strip">
              {teams.data.map((t) => (
                <Link key={t.id} to={`/teams/${t.id}`} className="r-team r-press" style={{ "--grad": teamGradient(t.id) } as React.CSSProperties}>
                  <b>{t.name}</b><Crew ids={t.members.map((m) => m.id)} />
                </Link>
              ))}
            </div>
          </section>
        )}
      </Screen>
      <Navbar />
    </>
  );
}

function squadOf(teams: TeamSummary[] | undefined, teamId?: number, me?: number) {
  const ids = (teams?.find((t) => t.id === teamId) ?? teams?.[0])?.members.map((m) => m.id) ?? [];
  return ids.length ? [...ids].sort((a, b) => Number(b === me) - Number(a === me)) : me ? [me] : [];
}

/** Con il mouse il carosello si trascina; al tocco ci pensa lo scorrimento nativo. */
function useMouseDrag(ref: React.RefObject<HTMLDivElement | null>) {
  const from = useRef<{ x: number; left: number } | null>(null);
  const moved = useRef(false);
  const end = (e: React.PointerEvent) => {
    const el = ref.current!, start = from.current;
    from.current = null;
    if (!start || !moved.current) return;
    const d = e.clientX - start.x, w = el.clientWidth;
    el.scrollTo({ left: (Math.round(start.left / w) - (Math.abs(d) > 40 ? Math.sign(d) : 0)) * w, behavior: "smooth" });
    setTimeout(() => { el.style.scrollSnapType = ""; }, 500);
  };
  return {
    onPointerDown: (e: React.PointerEvent) => { moved.current = false; if (e.pointerType === "mouse") from.current = { x: e.clientX, left: ref.current!.scrollLeft }; },
    onPointerMove: (e: React.PointerEvent) => {
      if (!from.current || (!moved.current && Math.abs(e.clientX - from.current.x) < 6)) return;
      moved.current = true;
      ref.current!.style.scrollSnapType = "none";
      ref.current!.scrollLeft = from.current.left - (e.clientX - from.current.x);
    },
    onPointerUp: end,
    onPointerLeave: end,
    onClickCapture: (e: React.MouseEvent) => { if (moved.current) { e.stopPropagation(); moved.current = false; } },
  };
}

function Week({ activities }: { activities: Activity[] }) {
  const navigate = useNavigate();
  const [back, setBack] = useState(0); // settimane indietro rispetto a questa
  const start = addDays(monday(new Date()), -7 * back);
  const sorted = useMemo(() => [...activities].sort((a, b) => b.date.localeCompare(a.date)), [activities]);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = isoDay(addDays(start, i)), runs = sorted.filter((a) => a.date.slice(0, 10) === date);
    return { date, runs, km: runs.reduce((s, a) => s + (a.distance ?? 0), 0) / 1000, letter: "LMMGVSD"[i] };
  });
  const total = days.reduce((s, d) => s + d.km, 0), top = Math.max(1, ...days.map((d) => d.km)), today = isoDay(new Date());
  const oldest = isoDay(monday(day(sorted[sorted.length - 1].date)));
  const last = sorted[0], time = last && movingTime(last);
  return (
    <>
      <section>
        <div className="r-week">
          <div><h2>{back === 0 ? "La tua settimana" : back === 1 ? "Settimana scorsa" : `${back} settimane fa`}</h2><span className="r-mut" aria-live="polite">{shortDate(start)} al {shortDate(addDays(start, 6))}{addDays(start, 6).getFullYear() !== new Date().getFullYear() && ` ${addDays(start, 6).getFullYear()}`}</span></div>
          <button aria-label="Settimana precedente" disabled={isoDay(start) <= oldest} onClick={() => setBack(back + 1)}><ChevronLeft size={22} /></button>
          <button aria-label="Settimana successiva" disabled={back === 0} onClick={() => setBack(back - 1)}><ChevronRight size={22} /></button>
        </div>
        <p className="r-big"><b><CountUp value={total} format={(v) => km(Number(v.toFixed(1)))} /></b><small>km</small></p>
        <div className="r-bars">
          {days.map((d, i) => {
            const cls = `${d.km ? "on" : ""} ${d.date === today ? "now" : ""}`, style = { "--h": `${30 + (d.km / top) * 66}px`, "--d": `${0.15 + i * 0.07}s` } as React.CSSProperties;
            const bar = <><u data-v={km(d.km)} />{d.letter}</>;
            return d.km ? <button key={d.date} className={cls} style={style} aria-label={`${capital(dayName(day(d.date)))}, ${km(d.km)} km`} onClick={() => navigate(`/activities/${d.runs[0].id}`)}>{bar}</button> : <div key={d.date} className={cls} style={style}>{bar}</div>;
          })}
        </div>
      </section>
      <Link to={`/activities/${last.id}`} className="r-last mt-5">
        <RouteGlyph encoded={last.summary_polyline} seed={0} />
        <span><small>{lastLabel(last.activity_type)}, {dayName(day(last.date)).toLowerCase()}</small><b>{last.name}</b><em>{km((last.distance ?? 0) / 1000)} km{time ? ` in ${clock(time)}` : ""}</em></span>
        <ChevronRight size={20} />
      </Link>
    </>
  );
}
