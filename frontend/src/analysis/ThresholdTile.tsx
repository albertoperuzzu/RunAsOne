import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { messageOf, useApi } from "../lib/api";
import { formatDay, formatDuration, formatNumber } from "./format";
import type { Threshold } from "./types";
import { Tile } from "./ui";
import { useAnalysis } from "./useAnalysis";

/** "4:10" -> 250. undefined se non è un passo leggibile. */
function parsePace(text: string) {
  const m = /^(\d{1,2})[:.,'](\d{2})$/.exec(text.trim());
  return m && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

// Sotto questa differenza è la normale variabilità tra una corsa e l'altra
const FASTER_BY = 3;

export default function ThresholdTile({ onSaved }: { onSaved: () => void }) {
  const { data, error, retry, refresh } = useAnalysis<Threshold>("/threshold");
  if (!data) return (
    <Tile title="La tua soglia">
      <p className="an-mut" role="status">{error ?? "Un attimo"}</p>
      {error && <button className="an-more" onClick={retry}>Riprova</button>}
    </Tile>
  );
  // La chiave azzera i campi quando arrivano valori nuovi
  return <Editor key={JSON.stringify(data)} data={data} onSaved={() => { refresh(); onSaved(); }} />;
}

function Editor({ data, onSaved }: { data: Threshold; onSaved: () => void }) {
  const api = useApi();
  const { proposal } = data;
  const chosenPace = data.pace_s_km && !data.pace_s_km_estimated ? data.pace_s_km : null;
  const chosenHr = data.hr && !data.hr_estimated ? data.hr : null;
  const [pace, setPace] = useState(chosenPace ? formatDuration(chosenPace) : "");
  const [hr, setHr] = useState(chosenHr ? String(chosenHr) : "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (pace_s_km: number | null, beats: number | null) => {
    setBusy(true);
    setProblem(null);
    try {
      await api("/analysis/threshold", { method: "PUT", json: { pace_s_km, hr: beats } });
      onSaved();
    } catch (e) {
      setProblem(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const seconds = pace.trim() ? parsePace(pace) : null;
    const beats = hr.trim() ? Number(hr) : null;
    if (seconds === undefined || (seconds && (seconds < 150 || seconds > 720))) return setProblem("Scrivi il passo come 4:30, tra 2:30 e 12:00.");
    if (beats != null && !(beats >= 100 && beats <= 220)) return setProblem("Il battito di soglia va da 100 a 220.");
    save(seconds, beats);
  };

  const improved = chosenPace && proposal && chosenPace - proposal.pace_s_km >= FASTER_BY;
  const estimated = data.pace_s_km_estimated || data.hr_estimated;
  return (
    <Tile title="La tua soglia" subtitle="Lo sforzo che riesci a tenere per circa un'ora. Serve a calcolare il punteggio di ogni corsa">
      <form className="an-threshold" onSubmit={submit}>
        <label className="an-field">Passo al km
          <input inputMode="numeric" placeholder={data.pace_s_km ? formatDuration(data.pace_s_km) : "4:30"} value={pace} onChange={(e) => setPace(e.target.value)} />
        </label>
        <label className="an-field">Battito
          <input inputMode="numeric" placeholder={data.hr ? formatNumber(data.hr) : "165"} value={hr} onChange={(e) => setHr(e.target.value)} />
        </label>
        <button className="an-more" disabled={busy}>Salva</button>
      </form>
      {problem && <p className="an-problem" role="alert">{problem}</p>}
      {improved && (
        <div className="an-better" role="status">
          <p><b>Sembri migliorato.</b> In <Link to={`/analysis/${proposal.activity_id}`}>{proposal.name}</Link> del {formatDay(new Date(proposal.date))} hai
            tenuto {formatDuration(proposal.pace_s_km)} per 30 minuti, più veloce della tua soglia.</p>
          <button className="an-more" disabled={busy} onClick={() => save(proposal.pace_s_km, chosenHr)}>Usa {formatDuration(proposal.pace_s_km)}</button>
        </div>
      )}
      <p className="an-mut an-foot">
        {estimated && proposal ? (
          <>Dove il campo è vuoto uso la stima in grigio, presa dai tuoi 30 minuti più veloci degli ultimi 90 giorni: <Link to={`/analysis/${proposal.activity_id}`}>{proposal.name}</Link>,{" "}
            {formatDay(new Date(proposal.date))}. Se non hai mai corso al massimo, il tuo vero passo di soglia è più veloce. </>
        ) : !proposal && (estimated || !data.pace_s_km || !data.hr) ? "Per stimarla mi serve una corsa di almeno 30 minuti con i dettagli, negli ultimi 90 giorni. " : null}
        Per misurarla: 30 minuti da solo, al massimo. Il passo medio è la soglia, il battito è la media degli ultimi 20 minuti.
      </p>
    </Tile>
  );
}
