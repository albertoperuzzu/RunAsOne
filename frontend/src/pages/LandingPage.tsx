import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { RunnerScene } from "../design/Runners";
import { groundColor } from "../design/scene";
import { useAuth } from "../context/AuthContext";
import { isoDay, lightFor } from "../lib/format";

const SQUAD = [1, 2, 3, 4, 5];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  // Il cielo è quello di adesso
  const [light] = useState(() => { const d = new Date(); return lightFor(isoDay(d), `${d.getHours()}:${d.getMinutes()}`); });
  // Sessione ancora valida (cookie di refresh): niente login, si va diretti alla Home
  if (isAuthenticated) return <Navigate to="/home" replace />;
  return (
    <div className="r-gate" style={{ background: groundColor(light) }}>
      <RunnerScene lights={[light]} ids={SQUAD} />
      <main className="r-wrap">
        <h1>Run<br />As<br />One</h1>
        <p className="font-semibold text-lg mt-4 max-w-[230px]">Trova l'ora, trova la squadra, corri.</p>
        <div className="acts">
          <Link className="r-btn white wide" to="/register">Inizia</Link>
          <Link className="r-btn wide !bg-white/15 border border-white/50" to="/login">Ho già un account</Link>
          <div className="links"><a href="/privacy.html">Privacy</a><a href="/terms.html">Termini</a></div>
        </div>
      </main>
    </div>
  );
}
