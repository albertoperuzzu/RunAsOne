import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { BackButton, Field, Screen, SmallScene } from "../design/ui";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

const SQUAD = [1, 2, 3, 4, 5];

/** Accesso e iscrizione: dopo l'iscrizione si entra subito, senza ridigitare i dati. */
export default function LoginPage({ create = false }: { create?: boolean }) {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (isAuthenticated) return <Navigate to="/home" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (create) {
        const res = await fetch(`${API_BASE_URL}/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), password, name: name.trim() }) });
        if (!res.ok) throw await res.json().catch(() => ({}));
      }
      const res = await fetch(`${API_BASE_URL}/login`, { method: "POST", credentials: "include", body: new URLSearchParams({ username: email.trim(), password }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw data;
      login(data.access_token, { nickname: data.nickname, profile_img_url: data.profile_img_url, garmin_connected: data.garmin_connected });
      navigate("/home", { replace: true });
    } catch (err) {
      const detail = (err as { detail?: unknown }).detail;
      setError(typeof detail === "string" ? detail : "Non riesco a collegarmi. Riprova.");
      setBusy(false);
    }
  };

  return (
    <Screen height="max(290px, 42dvh)" art={<SmallScene light={create ? "alba" : "tramonto"} ids={SQUAD} />} bar={<BackButton to="/" />} head={<div className="r-head"><h1 className="r-title">{create ? "Si parte" : "Bentornati"}</h1></div>}>
      <form className="r-form max-w-[440px] mx-auto" onSubmit={submit}>
        {create && <Field label="Come ti chiamano"><input required maxLength={40} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field label="Email"><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input type="password" required autoComplete={create ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Un attimo" : create ? "Crea account" : "Accedi"}</button>
        <p className="r-note">{create ? "Hai già un account? " : "Prima volta qui? "}<Link className="font-semibold text-black underline underline-offset-4 inline-block py-2" to={create ? "/login" : "/register"} replace>{create ? "Accedi" : "Iscriviti"}</Link></p>
      </form>
    </Screen>
  );
}
