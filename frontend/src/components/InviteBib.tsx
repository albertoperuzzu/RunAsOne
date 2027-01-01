import { useState } from "react";
import { useFeedback } from "../design/Feedback";
import { messageOf, useApi } from "../lib/api";
import type { Invite } from "../lib/types";

/** Invito a una squadra: un pettorale appuntato che dondola. */
export default function InviteBib({ invite, name, onDone }: { invite: Invite; name: string; onDone: (joined: boolean) => void }) {
  const api = useApi();
  const { say } = useFeedback();
  const [state, setState] = useState<"" | "busy" | "go">("");
  const answer = async (yes: boolean) => {
    setState("busy");
    try {
      await api(`/handle_invites/invites/${invite.id}/${yes ? "accept" : "reject"}`, { method: yes ? "POST" : "DELETE" });
      setState("go");
      if (yes) say(`Sei in ${invite.team.name}`);
      setTimeout(() => onDone(yes), 480);
    } catch (e) {
      say(messageOf(e));
      setState("");
    }
  };
  return (
    <div className={`r-bib ${state}`}>
      <i /><i /><i /><i />
      <p>{name ? `${name}, ti vogliono in squadra` : "Ti vogliono in squadra"}</p>
      <b>{invite.team.name}</b>
      <div>
        <button className="r-btn small" disabled={state !== ""} onClick={() => answer(true)}>Ci sto</button>
        <button className="r-btn soft small" disabled={state !== ""} onClick={() => answer(false)}>No, grazie</button>
      </div>
    </div>
  );
}
