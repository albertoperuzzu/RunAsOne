import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import Navbar from "../components/Navbar";
import TeamForm from "../components/TeamForm";
import { Crew } from "../design/Runners";
import { Empty, Failure, Loading, Logo, Screen, SmallScene } from "../design/ui";
import { fileUrl } from "../lib/api";
import { teamGradient, useSquad, useTeams } from "../lib/me";

export default function TeamsPage() {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const teams = useTeams();
  const squad = useSquad();
  const [creating, setCreating] = useState(query.get("nuova") === "1");
  return (
    <>
      <Screen
        height="300px"
        art={<SmallScene light="tramonto" ids={squad} />}
        bar={<><Logo /><button className="r-glass" aria-label="Nuova squadra" onClick={() => setCreating(true)}><Plus /></button></>}
        head={<div className="r-head"><h1 className="r-title">Squadre</h1></div>}
      >
        {teams.error && !teams.data ? <Failure text={teams.error} retry={teams.reload} /> : !teams.data ? <Loading /> : teams.data.length === 0 ? (
          <Empty title="Corri in compagnia" text="Crea una squadra e invita i tuoi compagni, oppure aspetta un invito: lo trovi in Home."><button className="r-btn small" onClick={() => setCreating(true)}>Crea squadra</button></Empty>
        ) : (
          <div className="r-list gap-3">
            {teams.data.map((t, i) => (
              <Link key={t.id} to={`/teams/${t.id}`} className="r-team r-press" style={{ "--grad": teamGradient(t.id), "--veil": t.image_url ? 0.78 : 1, "--i": i, minHeight: 180 } as React.CSSProperties}>
                {t.image_url && <img src={fileUrl(t.image_url)} alt="" />}
                <div><b className="block !text-[46px]">{t.name}</b><p className="font-medium mt-1">{t.members.length === 1 ? "Solo tu, per ora" : `${t.members.length} persone`}{t.is_admin ? ", la gestisci tu" : ""}</p></div>
                <Crew ids={t.members.map((m) => m.id)} />
              </Link>
            ))}
          </div>
        )}
      </Screen>
      <Navbar />
      {creating && <TeamForm onClose={() => setCreating(false)} onSaved={(id) => { teams.reload(); navigate(`/teams/${id}`); }} />}
    </>
  );
}
