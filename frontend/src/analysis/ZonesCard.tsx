import { useState } from "react";
import { zoneRanges, zoneTotals, ZONE_COLORS, ZONES, type Bucket } from "./aggregate";
import { ChartCard, Pills, StackedChart } from "./charts";
import { formatDay, formatDayYear, formatDuration, formatHours, formatMonth, formatNumber } from "./format";
import type { ActivitySummary, Threshold, ZoneKind } from "./types";
import { Bar, Tile } from "./ui";
import { useAnalysis } from "./useAnalysis";

const KINDS: { id: ZoneKind; label: string }[] = [{ id: "heart", label: "Cuore" }, { id: "pace", label: "Passo" }];

export default function ZonesCard({ list, buckets, monthly }: { list: ActivitySummary[]; buckets: Bucket[]; monthly: boolean }) {
  const { data: threshold } = useAnalysis<Threshold>("/threshold");
  const [wanted, setWanted] = useState<ZoneKind>("heart");
  const available = KINDS.filter((k) => list.some((a) => a.zones?.[k.id]));
  if (!available.length) return (
    <Tile title="Tempo nelle zone"><p className="an-mut">Servono la tua soglia, che trovi più sotto, e almeno un'uscita con i dati di dettaglio.</p></Tile>
  );
  const kind = available.some((k) => k.id === wanted) ? wanted : available[0].id;
  const colors = ZONE_COLORS[kind];
  const total = zoneTotals(list, kind), sum = total.reduce((a, b) => a + b, 0) || 1, most = Math.max(...total) || 1;
  const ranges = threshold?.zones[kind] ? zoneRanges(threshold.zones[kind], kind) : null;
  const columns = buckets.map((b) => ({
    label: monthly ? formatMonth(b.start) : formatDay(b.start),
    name: monthly ? formatMonth(b.start) : `Settimana del ${formatDayYear(b.start)}`,
    values: zoneTotals(b.items, kind),
  }));
  const without = list.filter((a) => !a.zones?.[kind]).length;
  return (
    <ChartCard
      title="Tempo nelle zone" subtitle={`Zone calcolate sulla tua soglia. Facile, zone 1 e 2: ${formatNumber(((total[0] + total[1]) / sum) * 100)}% del tempo`}
      action={available.length > 1 && <Pills className="soft" label="Zone di" options={available} value={kind} onChange={setWanted} />}
      table={{
        headers: [monthly ? "Mese" : "Settimana", ...ZONES],
        rows: columns.map((c) => [c.name, ...c.values.map(formatDuration)]),
      }}
    >
      <div className="an-split-tile">
        <div key={kind} className="an-rows-list in">
          {ZONES.map((name, i) => (
            <div key={name} className="an-row zone">
              <span><strong><i className="an-key dot" style={{ background: colors[i] }} />{name}</strong><em className="an-mut">{ranges?.[i]}</em></span>
              <span>{total[i] > 0 && <Bar share={total[i] / most} color={colors[i]} delay={i * 0.08} />}</span>
              <span>{formatHours(total[i])}</span>
              <b className="an-num">{formatNumber((total[i] / sum) * 100)}%</b>
            </div>
          ))}
        </div>
        <StackedChart
          key={`${kind}${columns.length}`} label={`Ore in ogni zona, ${monthly ? "mese per mese" : "settimana per settimana"}`}
          data={columns.map((c) => ({ label: c.label, values: c.values.map((s) => s / 3600) }))} colors={colors}
          formatY={(v) => `${formatNumber(v, v % 1 ? 1 : 0)} h`}
          tooltip={(i) => (
            <>
              <b>{columns[i].name}</b>
              {ZONES.map((name, z) => columns[i].values[z] > 0 && (
                <div key={name}><i className="an-key dot" style={{ background: colors[z] }} />{name} {formatHours(columns[i].values[z])}</div>
              )).reverse()}
              {!columns[i].values.some(Boolean) && <div className="an-mut">Nessun dato</div>}
            </>
          )}
        />
      </div>
      {without > 0 && <p className="an-mut an-foot">{without === 1 ? "Un'uscita non è contata" : `${without} uscite non sono contate`}: {kind === "heart" ? "manca il battito o il dettaglio" : "manca il dettaglio"}.</p>}
    </ChartCard>
  );
}
