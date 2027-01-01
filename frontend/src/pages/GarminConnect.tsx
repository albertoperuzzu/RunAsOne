import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { BackButton, Field, Screen, SmallScene } from "../design/ui";
import { useUser } from "../context/UserContext";
import { messageOf, useApi } from "../lib/api";
import { useSquad } from "../lib/me";

export default function GarminConnect() {
  const api = useApi();
  const navigate = useNavigate();
  const squad = useSquad();
  const { setUserData, nickname, profile_img_url } = useUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = needCode
        ? await api<{ mfa_required?: boolean }>("/garmin/connect/mfa", { method: "POST", json: { code: code.trim() } })
        : await api<{ mfa_required?: boolean }>("/garmin/connect", { method: "POST", json: { email, password } });
      if (!needCode && r?.mfa_required) return setNeedCode(true);
      setUserData(nickname ?? "", profile_img_url, true);
      navigate("/activities", { replace: true });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen height="300px" art={<SmallScene light="alba" ids={squad.slice(0, 1)} />} bar={<BackButton to="/activities" />} head={<div className="r-head"><h1 className="r-title">Garmin</h1></div>}>
      <form className="r-form" onSubmit={connect}>
        <p>{needCode ? "Garmin ti ha mandato un codice, per email o nell'app. Scrivilo qui." : "Entra con il tuo account Garmin Connect. La password serve solo per il collegamento e non viene salvata."}</p>
        {needCode ? (
          <Field label="Codice"><input key="code" required inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        ) : (
          <>
            <Field label="Email Garmin"><input key="email" type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Password Garmin"><input type="password" required autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </>
        )}
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Collego" : needCode ? "Conferma" : "Collega"}</button>
      </form>
    </Screen>
  );
}
