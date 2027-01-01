import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";
import Stage, { Tag } from "../design/Stage";
import { BackButton, Field, Logo } from "../design/ui";
import { lightNow } from "../lib/format";

const NAME = "runasone-nome";
const savedName = () => { try { return localStorage.getItem(NAME) ?? ""; } catch { return ""; } };
const saveName = (name: string) => { try { localStorage.setItem(NAME, name); } catch { /* memoria del browser non disponibile */ } };

/** Ingresso, accesso e registrazione. */
export default function GatePage() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const [now] = useState(lightNow);
  const [email, setEmail] = useState(""); // resta passando da accesso a registrazione
  const [rush, setRush] = useState(false);
  // Sessione ancora valida (cookie di refresh): niente login, si va diretti alla Home
  if (isAuthenticated) return <Navigate to="/home" replace />;

  const home = pathname === "/", create = pathname === "/register";
  const light = home ? now : create ? "alba" : now === "tramonto" ? "notte" : "tramonto";
  return (
    <Stage light={light} foot={home ? 246 : 104} rush={rush} className={home ? "home" : "tall"}>
      {home ? (
        <>
          <h1 className="brand"><span>Run</span><span>As</span><span>One</span></h1>
          <p className="motto">Trova l'ora, trova la squadra, corri.</p>
          <div className="foot">
            <Link className="r-btn white wide" to="/register">Inizia</Link>
            <Link className="r-btn clear wide" to="/login">Ho già un account</Link>
            <div className="links"><a href="/privacy.html">Privacy</a><a href="/terms.html">Termini</a></div>
          </div>
        </>
      ) : (
        <>
          <div className="r-bar"><BackButton to="/" /><Logo /></div>
          <Form key={pathname} create={create} email={email} setEmail={setEmail} onRush={setRush} />
          <div className="foot">
            <p className="swap">{create ? "Hai già un account? " : "Prima volta qui? "}<Link to={create ? "/login" : "/register"} replace>{create ? "Accedi" : "Iscriviti"}</Link></p>
          </div>
        </>
      )}
    </Stage>
  );
}

type FormProps = { create: boolean; email: string; setEmail: (v: string) => void; onRush: (v: boolean) => void };
type Problem = { text: string; field?: "name" | "email" | "password"; taken?: boolean };

function Form({ create, email, setEmail, onRush }: FormProps) {
  const { login } = useAuth();
  const [known] = useState(savedName);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [state, setState] = useState<"" | "busy" | "no" | "go">("");
  const form = useRef<HTMLFormElement>(null);
  const made = useRef(""); // account già creato: se poi l'accesso fallisce, si riprova solo quello

  useEffect(() => {
    document.title = create ? "Iscriviti · RunAsOne" : "Accedi · RunAsOne";
    return () => { document.title = "RunAsOne"; };
  }, [create]);

  const stop = (p: Problem) => {
    setProblem(p);
    setState("no");
    setTimeout(() => setState((s) => (s === "no" ? "" : s)), 460);
    if (p.field) form.current?.querySelector<HTMLInputElement>(`[name="${p.field}"]`)?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "busy" || state === "go") return;
    const mail = email.trim(), nick = name.trim();
    if (create && !nick) return stop({ text: "Scrivi il tuo nome sul pettorale.", field: "name" });
    if (!/^\S+@\S+\.\S+$/.test(mail)) return stop({ text: "Controlla l'email.", field: "email" });
    if (!password) return stop({ text: create ? "Scegli una password." : "Scrivi la password.", field: "password" });
    setState("busy");
    setProblem(null);
    try {
      if (create && made.current !== mail) {
        const res = await fetch(`${API_BASE_URL}/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: mail, password, name: nick }) });
        if (res.status === 400) return stop({ text: "Questa email ha già un account.", taken: true });
        if (!res.ok) return stop({ text: "Qualcosa non ha funzionato. Riprova." });
        made.current = mail;
      }
      const res = await fetch(`${API_BASE_URL}/login`, { method: "POST", credentials: "include", body: new URLSearchParams({ username: mail, password }) });
      if (res.status === 401) return stop({ text: "Email o password sbagliate.", field: "password" });
      if (!res.ok) return stop({ text: "Qualcosa non ha funzionato. Riprova." });
      const data = await res.json();
      saveName(data.nickname ?? "");
      (document.activeElement as HTMLElement | null)?.blur();
      setState("go");
      onRush(true);
      // Il pettorale vola via, la squadra salta, poi si entra
      setTimeout(() => login(data.access_token, { nickname: data.nickname, profile_img_url: data.profile_img_url, garmin_connected: data.garmin_connected }), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 820);
    } catch {
      stop({ text: "Connessione assente. Riprova." });
    }
  };

  return (
    <Tag state={state === "busy" ? "" : state}>
      <form ref={form} noValidate onSubmit={submit} onChange={() => setProblem(null)}>
        {create ? (
          <>
            <h1 className="sr-only">Iscriviti</h1>
            <label className="who">
              <span>Il tuo nome</span>
              <input className="name" name="name" maxLength={40} placeholder="Nome" autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            <h1>{known ? `Ciao ${known}` : "Bentornati"}</h1>
            <p className="sub">La squadra ti aspetta</p>
          </>
        )}
        <div className="r-form">
          <Field label="Email"><input type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" aria-invalid={problem?.field === "email"} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <div className="r-field">
            <span id="pwd">Password</span>
            <div className="r-pwd">
              <input type={show ? "text" : "password"} name="password" aria-labelledby="pwd" autoComplete={create ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} enterKeyHint="go" aria-invalid={problem?.field === "password"} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" aria-label={show ? "Nascondi password" : "Mostra password"} onClick={() => setShow(!show)}>{show ? <EyeOff size={21} /> : <Eye size={21} />}</button>
            </div>
          </div>
          {problem && <p className="r-err" role="alert">{problem.text} {problem.taken && <Link to="/login" replace>Accedi</Link>}</p>}
          <button className="r-btn wide" disabled={state === "busy"}>{state === "busy" ? "Un attimo" : state === "go" ? "Via!" : create ? "Si parte" : "Accedi"}</button>
        </div>
      </form>
    </Tag>
  );
}
