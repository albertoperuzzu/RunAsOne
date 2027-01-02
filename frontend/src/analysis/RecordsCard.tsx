import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { bestEffort, effortHistory, RECORD_DISTANCES } from "./aggregate";
import { ChartCard, LineChart } from "./charts";
import { effortName, formatDayYear, formatDuration, formatNumber, formatRate } from "./format";
import type { ActivitySummary } from "./types";
import { COLORS } from "./ui";

/** list: uscite del periodo. before: periodo precedente, null se non confrontabile. all: tutto lo storico. */
export default function RecordsCard({ list, before, all, timeTicks }: {
  list: ActivitySummary[]; before: ActivitySummary[] | null; all: ActivitySummary[];
  timeTicks: (range: { start: Date; end: Date }) => { value: number; label: string }[];
}) {
  const navigate = useNavigate();
  const [hover, setHover] = useState<number | null>(null);
  const rows = RECORD_DISTANCES.flatMap((metres) => {
    const now = bestEffort(list, metres);
    return now ? [{ metres, now, ever: bestEffort(all, metres)!, then: before && bestEffort(before, metres) }] : [];
  });
  const [chosen, setChosen] = useState(5000);
  if (!rows.length) return null;
  const metres = rows.some((r) => r.metres === chosen) ? chosen : rows[rows.length - 1].metres;
  const points = effortHistory(all, list, metres);
  const waiting = list.filter((a) => !a.efforts).length;
  const dates = points.map((p) => new Date(p.a.date));

  const versus = ({ now, ever, then }: (typeof rows)[number]) => {
    if (now.seconds <= ever.seconds) return "Il tuo migliore di sempre";
    if (!then) return `Di sempre: ${formatDuration(ever.seconds)}`;
    const gap = Math.round(then.seconds - now.seconds);
    return gap === 0 ? "Come il periodo prima" : `${formatDuration(Math.abs(gap))} ${gap > 0 ? "in meno" : "in più"} del periodo prima`;
  };
  return (
    <ChartCard
      title="I tuoi record" subtitle="Il tratto più veloce su ogni distanza, anche dentro una corsa più lunga. Scegline una per vedere come cambia"
      table={{
        headers: ["Distanza", "Tempo", "Passo", "Data", "Uscita", "Di sempre"],
        rows: rows.map((r) => [
          effortName(r.metres), formatDuration(r.now.seconds), formatRate((r.now.seconds / r.metres) * 1000, false),
          formatDayYear(new Date(r.now.a.date)), r.now.a.name, formatDuration(r.ever.seconds),
        ]),
      }}
    >
      <div className="an-split-tile">
        <div className="an-best" role="group" aria-label="Distanza da vedere nel grafico">
          {rows.map((r) => (
            <button key={r.metres} aria-pressed={r.metres === metres} onClick={() => { setChosen(r.metres); setHover(null); }}>
              <span><strong>{effortName(r.metres)}</strong><em className="an-mut">{versus(r)}</em></span>
              <span><b className="an-num">{formatDuration(r.now.seconds)}</b><em className="an-mut">{formatRate((r.now.seconds / r.metres) * 1000, false)}</em></span>
            </button>
          ))}
        </div>
        <div>
          <h4 className="an-sub first">{effortName(metres)}, corsa per corsa</h4>
          <div className="an-legend">
            <span><i className="an-key dot" style={{ background: "#b4b4c0" }} />Il tratto migliore di ogni uscita</span>
            <span><i className="an-key" style={{ background: COLORS.pace }} />Record fino a quel giorno</span>
          </div>
          <LineChart
            key={metres} label={`Tempo migliore su ${effortName(metres)}, corsa per corsa`}
            xs={dates.map((d) => d.getTime())} xTicks={dates.length > 1 ? timeTicks({ start: dates[0], end: dates[dates.length - 1] }) : []}
            dots={{ ys: points.map((p) => p.seconds), color: "#b4b4c0" }} lines={[{ ys: points.map((p) => p.record), color: COLORS.pace }]}
            formatY={formatDuration} invert time height={300} hover={hover} onHover={setHover}
            onSelect={(i) => navigate(`/analysis/${points[i].a.id}`)}
            tooltip={(i) => (
              <>
                <b className="an-num">{formatDuration(points[i].seconds)}</b>
                <div>{points[i].a.name}, {formatNumber(points[i].a.distance_m / 1000, 1)} km</div>
                <div className="an-mut">{formatDayYear(dates[i])}</div>
                <div className="an-mut">Record: {formatDuration(points[i].record)}</div>
              </>
            )}
          />
          <p className="an-mut">Più in alto, più veloce. Clicca un punto per aprire la corsa.</p>
        </div>
      </div>
      {waiting > 0 && <p className="an-mut an-foot">{waiting === 1 ? "Un'uscita non è contata" : `${waiting} uscite non sono contate`}: mancano i dati di dettaglio. Li scarichi da Corse, con "Importa tutto lo storico Garmin".</p>}
    </ChartCard>
  );
}
