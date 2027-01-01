import { Check } from "lucide-react";
import { Face } from "../design/Runners";
import type { Member } from "../lib/types";

/** Chi avvisare dell'uscita: di partenza tutta la squadra, poi si toglie o si aggiunge chi si vuole. */
export default function InvitePicker({ members, left, onChange }: { members: Member[]; left: number[]; onChange: (left: number[]) => void }) {
  const invited = members.length - left.length;
  return (
    <fieldset className="r-invite">
      <legend>Invita la squadra</legend>
      <div className="r-row">
        <span role="status">{invited === members.length ? "Tutti invitati" : invited ? `${invited} su ${members.length}` : "Nessun invito"}</span>
        <button type="button" onClick={() => onChange(left.length ? [] : members.map((m) => m.id))}>{left.length ? "Invita tutti" : "Togli tutti"}</button>
      </div>
      <div className="r-chips">
        {members.map((m) => {
          const on = !left.includes(m.id);
          return (
            <button key={m.id} type="button" aria-pressed={on} onClick={() => onChange(on ? [...left, m.id] : left.filter((id) => id !== m.id))}>
              <Face id={m.id} photo={m.profile_img_url} size={28} />{m.name}{on && <Check size={16} />}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
