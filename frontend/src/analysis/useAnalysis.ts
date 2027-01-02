import { useCallback, useEffect, useRef, useState } from "react";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

/** GET autenticata su /analysis. Il rinnovo del token non rifà la richiesta. */
export function useAnalysis<T>(path: string) {
  const { token } = useAuth();
  const tokenRef = useRef(token);
  useEffect(() => { tokenRef.current = token; }, [token]);

  const [state, setState] = useState<{ path: string; data?: T; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/analysis${path}`, {
          headers: { Authorization: `Bearer ${tokenRef.current}` },
          signal: controller.signal,
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(typeof body.detail === "string" ? body.detail : "Errore nel caricamento dei dati.");
        }
        setState({ path, data: await res.json() });
      } catch (e) {
        if (controller.signal.aborted) return;
        const error = e instanceof Error ? e.message : "Errore nel caricamento dei dati.";
        setState((s) => (s?.path === path && s.data ? s : { path, error })); // un aggiornamento fallito non toglie i dati
      }
    })();
    return () => controller.abort();
  }, [path, attempt]);

  const retry = useCallback(() => { setState(null); setAttempt((n) => n + 1); }, []);
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  const current = state?.path === path ? state : null;
  return { data: current?.data, error: current?.error, loading: !current, retry, refresh };
}
