import { useState } from "react";
import { fitnessForm, type Range } from "./aggregate";
import { ChartCard, LineChart } from "./charts";
import { DASH, formatDayYear, formatNumber } from "./format";
import type { ActivitySummary } from "./types";
import { COLORS, Tile, Trio } from "./ui";

/** Con il segno meno tipografico, e il più davanti ai positivi. */
const signed = (v: number | null) => {
  if (v == null) return DASH;
  const r = Math.round(v);
  return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : "0";
};

/** Fasce della forma: TrainingPeaks, "A coach's guide to ATL, CTL & TSB". Tra −10 e +15 non dà un nome. */
function reading(form: number) {
  if (form < -30) return "Sei molto affaticato: sotto −30 lo sforzo è estremo. Recupera prima di caricare ancora.";
  if (form < -10) return "Ti stai allenando bene: tra −10 e −30 il carico fa crescere la fitness.";
  if (form < 15) return "Sei in equilibrio: il carico recente è vicino a quello a cui sei abituato.";
  if (form <= 25) return "Sei riposato: tra +15 e +25 è il momento giusto per una gara.";
  return "Sei molto riposato: se resti a lungo sopra +25 perdi fitness.";
}

// Oltre, anche per atleti molto allenati, la fitness sta salendo troppo in fretta
const MAX_RAMP = 7;

/** activities: di tutti gli sport, perché la fatica è una sola. */
export default function FitnessCard({ activities, range, xTicks }: {
  activities: ActivitySummary[]; range: Range; xTicks: { value: number; label: string }[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { days, missing, ready } = fitnessForm(activities, range);
  const title = "Fitness, fatica e forma";
  const today = days[days.length - 1];
  if (!today || today.fitness == null) return (
    <Tile title={title} subtitle="Quanto sei allenato, quanto sei stanco e quanto sei pronto">
      <p className="an-mut">
        {ready ? `Servono 42 giorni di storico per un valore affidabile: lo vedrai dal ${formatDayYear(ready)}.`
          : "Serve almeno un'uscita con il punteggio. Imposta la tua soglia qui sotto."}
      </p>
    </Tile>
  );

  // Il grafico parte da quando i valori sono affidabili
  const shown = days.filter((d) => d.fitness != null);
  const xs = shown.map((d) => d.day.getTime());
  const weekAgo = shown[shown.length - 8]?.fitness;
  const ramp = weekAgo == null ? null : today.fitness - weekAgo;
  const ticks = xTicks.filter((t) => t.value >= xs[0]);
  const points = (v: number) => formatNumber(v);
  const tip = (i: number) => (
    <>
      <b>{formatDayYear(shown[i].day)}</b>
      <div><i className="an-key" style={{ background: COLORS.fitness }} />Fitness {formatNumber(shown[i].fitness)}</div>
      <div><i className="an-key" style={{ background: COLORS.fatigue }} />Fatica {formatNumber(shown[i].fatigue)}</div>
      <div><i className="an-key" style={{ background: "currentColor" }} />Forma {signed(shown[i].form)}</div>
      <div className="an-mut">{shown[i].score ? `${formatNumber(shown[i].score)} punti quel giorno` : "Riposo"}</div>
    </>
  );
  return (
    <ChartCard
      title={title} subtitle="Dal punteggio di tutte le tue attività, di ogni sport"
      table={{
        headers: ["Giorno", "Punteggio", "Fitness", "Fatica", "Forma"],
        rows: [...shown].reverse().map((d) => [formatDayYear(d.day), formatNumber(d.score), formatNumber(d.fitness), formatNumber(d.fatigue), signed(d.form)]),
      }}
    >
      <Trio items={[["Fitness", formatNumber(today.fitness)], ["Fatica", formatNumber(today.fatigue)], ["Forma di oggi", signed(today.form)]]} />
      {today.form != null && (
        <p className="an-reading">
          <b>{reading(today.form)}</b>
          {ramp != null && Math.abs(ramp) >= 1 && ` In 7 giorni la fitness è ${ramp > 0 ? "salita" : "scesa"} di ${formatNumber(Math.abs(ramp))} ${Math.round(Math.abs(ramp)) === 1 ? "punto" : "punti"}${ramp > MAX_RAMP ? ": è tanto, rischi di farti male" : ""}.`}
        </p>
      )}
      <div className="an-legend">
        <span><i className="an-key" style={{ background: COLORS.fitness }} />Fitness, media di 42 giorni</span>
        <span><i className="an-key" style={{ background: COLORS.fatigue }} />Fatica, media di 7 giorni</span>
      </div>
      <LineChart
        label="Fitness e fatica giorno per giorno, in punti" xs={xs} xTicks={ticks} formatY={points} zero height={230}
        lines={[{ ys: shown.map((d) => d.fatigue), color: COLORS.fatigue }, { ys: shown.map((d) => d.fitness), color: COLORS.fitness }]}
        hover={hover} onHover={setHover} tooltip={tip}
      />
      <div className="an-legend an-second"><span><i className="an-key" style={{ background: COLORS.form }} />Forma: fitness meno fatica del giorno prima</span></div>
      <LineChart
        label="Forma giorno per giorno, in punti" xs={xs} xTicks={ticks} formatY={signed} base={0} height={170}
        lines={[{ ys: shown.map((d) => d.form), color: COLORS.form }]} hover={hover} onHover={setHover}
      />
      {missing > 0 && (
        <p className="an-mut an-foot">
          {missing === 1 ? "Un'attività non ha" : `${missing} attività non hanno`} punteggio e {missing === 1 ? "vale" : "valgono"} zero: manca il battito o la soglia.
        </p>
      )}
    </ChartCard>
  );
}
