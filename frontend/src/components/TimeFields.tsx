import { Field } from "../design/ui";

const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => two(i));
const QUARTERS = ["00", "15", "30", "45"];

/** Ora e minuti a passi di 15. Un orario già salvato fuori passo resta tra le scelte. */
export default function TimeFields({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [h = "", m = ""] = value.split(":");
  const minutes = m && !QUARTERS.includes(m) ? [...QUARTERS, m].sort() : QUARTERS;
  return (
    <div className="r-two">
      <Field label="Ora">
        <select required value={h} onChange={(e) => onChange(`${e.target.value}:${m || "00"}`)}>
          <option value="" disabled>Scegli</option>
          {HOURS.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Field>
      <Field label="Minuti">
        <select value={m || "00"} disabled={!h} onChange={(e) => onChange(`${h}:${e.target.value}`)}>
          {minutes.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Field>
    </div>
  );
}
