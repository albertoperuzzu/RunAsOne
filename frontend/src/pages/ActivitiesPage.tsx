import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, RefreshCw } from "lucide-react";
import Navbar from "../components/Navbar";
import StravaSection from "../components/StravaSection";
import UltrahumanSection from "../components/UltrahumanSection";
import { RouteGlyph } from "../design/Route";
import { useFeedback } from "../design/Feedback";
import { CountUp, Empty, Failure, Loading, Logo, Screen, SmallScene } from "../design/ui";
import { useUser } from "../context/UserContext";
import { messageOf, useApi, useLoad, useReturn } from "../lib/api";
import { capital, clock, day, dayName, km, movingTime } from "../lib/format";
import { useSquad } from "../lib/me";
import type { Activity } from "../lib/types";

const monthOf = (iso: string) => capital(day(iso).toLocaleDateString("it-IT", { month: "long", year: "numeric" }));
const STEP = 30;

export default function ActivitiesPage() {
  const api = useApi();
  const { say } = useFeedback();
  const { garmin_connected } = useUser();
  const list = useLoad<Activity[]>("/db/getDBActivities");
  useReturn(list.reload);
  const fromWatch = list.data?.filter((a) => a.source === "apple_health").length ?? 0;
  const squad = useSquad();
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [shown, setShown] = useState(STEP);

  const months = useMemo(() => {
    const map = new Map<string, Activity[]>();
    for (const a of [...(list.data ?? [])].sort((a, b) => b.date.localeCompare(a.date))) map.set(monthOf(a.date), [...(map.get(monthOf(a.date)) ?? []), a]);
    return [...map];
  }, [list.data]);

  const sync = async () => {
    setSyncing(true);
    try {
      await api("/garmin_api/syncActivities");
      await list.reload();
      say("Corse aggiornate");
      // Battito e serie delle corse nuove: in sottofondo, se non riesce si scaricano all'apertura
      api("/garmin_api/importDetails", { method: "POST" }).catch(() => {});
    } catch (e) {
      say(messageOf(e));
    } finally {
      setSyncing(false);
    }
  };

  // Storico a blocchi: il backend elabora circa 20 attività per richiesta
  const importAll = async () => {
    let start = 0, imported = 0, detailed = 0, skip = 0;
    setStatus("Cerco le tue corse su Garmin");
    try {
      for (;;) {
        const r = await api<{ imported: number; next_start: number; done: boolean; oldest_date?: string }>(`/garmin_api/importHistory?start=${start}`, { method: "POST" });
        imported += r.imported;
        start = r.next_start;
        if (r.done) break;
        setStatus(`${imported} corse importate${r.oldest_date ? `, fino a ${monthOf(String(r.oldest_date)).toLowerCase()}` : ""}`);
      }
      // Poi il dettaglio di ogni corsa. Se si interrompe, la volta dopo riparte da quelle che mancano
      setStatus("Scarico battito e dettagli");
      for (;;) {
        const r = await api<{ saved: number; next_skip: number; remaining: number; done: boolean }>(`/garmin_api/importDetails?skip=${skip}`, { method: "POST" });
        detailed += r.saved;
        skip = r.next_skip;
        if (r.done) break;
        setStatus(`Battito e dettagli: ${r.remaining === 1 ? "manca 1 corsa" : `mancano ${r.remaining} corse`}`);
      }
      say(`Storico completo: ${imported} corse nuove, ${detailed} con nuovi dettagli`);
    } catch (e) {
      const before = [imported && `${imported} corse importate`, detailed && `${detailed} con i dettagli`].filter(Boolean).join(", ");
      say(`${messageOf(e)}${before ? ` Prima dell'errore: ${before}.` : ""}`);
    } finally {
      setStatus(null);
      await list.reload();
    }
  };

  let count = 0;
  return (
    <>
      <Screen
        height="300px"
        art={<SmallScene light="alba" ids={squad.slice(0, 1)} />}
        bar={<><Logo />{garmin_connected && <button className="r-glass" aria-label="Aggiorna da Garmin" disabled={syncing} onClick={sync}><RefreshCw className={syncing ? "r-spin" : ""} /></button>}</>}
        head={<div className="r-head"><h1 className="r-title">Corse</h1></div>}
      >
        {list.error && !list.data ? <Failure text={list.error} retry={list.reload} /> : !list.data ? <Loading /> : (
          <>
            {months.length === 0 && (
              <Empty title="Pronti a partire" text={garmin_connected ? "Garmin è collegato. Importa le corse già fatte." : "Con Apple Watch serve l'app RunAsOne per iPhone, ora in prova: accedi con questo account e le corse arrivano da sole, anche quelle passate. Con Garmin collega l'account."}>
                {garmin_connected ? <button className="r-btn small" disabled={!!status} onClick={importAll}>{status ? "Importo" : "Importa le corse"}</button> : <Link className="r-btn small" to="/garmin-connect">Collega Garmin</Link>}
              </Empty>
            )}
            {months.length > 0 && (
              <div className="r-group mb-6">
                <Link to="/analysis"><span>Analisi<small>Andamento, cuore, potenza e percorso. Da computer rende di più</small></span><ChevronRight size={18} /></Link>
              </div>
            )}
            {months.map(([month, runs], m) => {
              if (count >= shown) return null;
              const total = runs.reduce((s, a) => s + (a.distance ?? 0), 0) / 1000, visible = runs.slice(0, shown - count);
              count += visible.length;
              return (
                <section key={month}>
                  {m === 0 ? <><div className="r-row"><h2>{month}</h2><span>{runs.length} {runs.length === 1 ? "corsa" : "corse"}</span></div><p className="r-big"><b><CountUp value={total} format={(v) => km(Number(v.toFixed(1)))} /></b><small>km</small></p></> : <div className="r-row mb-3"><h2>{month}</h2><span>{km(total)} km</span></div>}
                  <div className="r-list">
                    {visible.map((a, i) => {
                      const t = movingTime(a);
                      return (
                        <Link key={a.id} to={`/activities/${a.id}`} className="r-last light" style={{ "--i": i } as React.CSSProperties}>
                          <RouteGlyph encoded={a.summary_polyline} seed={a.id} />
                          <span><small>{dayName(day(a.date))}</small><b>{a.name}</b><em>{[`${km((a.distance ?? 0) / 1000)} km`, t && clock(t), t && a.distance && `${clock(t / (a.distance / 1000))} al km`].filter(Boolean).join(", ")}</em></span>
                          <ChevronRight size={20} />
                        </Link>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {(list.data.length > shown) && <button className="r-btn soft wide mt-5" onClick={() => setShown((n) => n + STEP)}>Mostra altre corse</button>}
            {months.length > 0 && (
              <section className="r-group">
                {fromWatch > 0 && <div><span>Apple Watch<small>{fromWatch} {fromWatch === 1 ? "corsa arrivata" : "corse arrivate"} dall'app per iPhone</small></span></div>}
                {garmin_connected && <button disabled={!!status} onClick={importAll}><span>Importa tutto lo storico Garmin<small role="status">{status ?? "Completa anche battito e dettagli delle corse già importate"}</small></span><ChevronRight size={18} /></button>}
                <Link to="/garmin-connect"><span>{garmin_connected ? "Ricollega Garmin" : "Collega Garmin"}</span><ChevronRight size={18} /></Link>
              </section>
            )}
            {months.length === 0 && status && <p className="r-note mt-3" role="status">{status}</p>}
            <UltrahumanSection />
            <StravaSection />
          </>
        )}
      </Screen>
      <Navbar />
    </>
  );
}
