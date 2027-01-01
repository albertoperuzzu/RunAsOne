import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import API_BASE_URL from "../config";
import Stage, { Tag } from "../design/Stage";
import { Logo } from "../design/ui";

// Il servizio collegato rimanda qui con code, state e scope: li inviamo al backend come utente loggato.
export default function OAuthRedirect({ name, path }: { name: string; path: string }) {
  const [params] = useSearchParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const sent = useRef(false); // il codice vale una volta sola
  const [failure, setFailure] = useState<string | null>(null);

  const code = params.get("code");
  const state = params.get("state");
  const error = !code || !state ? `Collegamento con ${name} annullato.` : failure;

  useEffect(() => {
    if (!code || !state || !token || sent.current) return;
    sent.current = true;
    fetch(`${API_BASE_URL}${path}/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code, state, scope: params.get("scope") ?? "" }),
    })
      .then(async (res) => {
        if (res.ok) {
          navigate("/activities", { replace: true });
          return;
        }
        const data = await res.json().catch(() => ({}));
        setFailure(data.detail || `Errore durante il collegamento con ${name}.`);
      })
      .catch(() => setFailure("Errore di rete o del server."));
  }, [code, state, token, params, navigate, name, path]);

  return (
    <Stage light={error ? "tramonto" : "alba"}>
      <div className="r-bar"><Logo /></div>
      <Tag key={error ? "no" : "ok"}>
        <h1>{error ? "Non collegato" : name}</h1>
        <p className="sub" role="status">{error ?? "Collegamento in corso"}</p>
        {error && <div className="r-form"><Link className="r-btn wide" to="/activities" replace>Torna alle corse</Link></div>}
      </Tag>
    </Stage>
  );
}
