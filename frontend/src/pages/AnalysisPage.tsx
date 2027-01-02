import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChartColumn } from "lucide-react";
import { lightAt } from "../analysis/motion";
import RunList from "../analysis/RunList";
import RunView from "../analysis/RunView";
import SquadScene from "../analysis/SquadScene";
import TrendView from "../analysis/TrendView";
import type { ActivitySummary } from "../analysis/types";
import { useAnalysis } from "../analysis/useAnalysis";
import { useReturn } from "../lib/api";
import "../design/tokens.css";
import "../analysis/analysis.css";

/** Cruscotto: a sinistra tutte le uscite, a destra i riquadri dell'andamento o della corsa scelta. */
export default function AnalysisPage() {
  const { id } = useParams();
  const { data, error, loading, retry, refresh } = useAnalysis<ActivitySummary[]>("/activities");
  useReturn(refresh);
  const light = useMemo(() => lightAt(new Date()), []);

  if (!data?.length) {
    return (
      <div className="an">
        <div className="an-hero an-empty" data-light={light}>
          <SquadScene light={light} count={1} />
          <div className="an-scrim" />
          <div role="status">
            <h1 className="an-num">
              {loading ? "Un attimo" : error ? "Qualcosa è andato storto" : "Qui manca solo la prima corsa"}
            </h1>
            <p>{loading ? "Sto raccogliendo le tue corse." : error ?? "Importa le tue attività e le ritrovi qui, analizzate."}</p>
            {error && <button className="an-glass" onClick={retry}>Riprova</button>}
            {!loading && !error && <Link className="an-glass" to="/activities">Importa le attività</Link>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="an an-dash">
      <aside className="an-side">
        <nav aria-label="Navigazione">
          <Link className="an-logo" to="/home" aria-label="RunAsOne, torna all'app"><ArrowLeft />Run<i>As</i>One</Link>
          <Link className="an-home" to="/analysis" aria-current={id ? undefined : "page"}><ChartColumn />Andamento</Link>
        </nav>
        <RunList activities={data} selected={id ? Number(id) : null} />
      </aside>
      <main className="an-board">
        {id ? <RunView key={id} id={Number(id)} activities={data} /> : <TrendView activities={data} onThreshold={refresh} />}
      </main>
    </div>
  );
}
