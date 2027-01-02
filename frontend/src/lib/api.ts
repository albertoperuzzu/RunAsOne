import { useCallback, useEffect, useRef, useState } from "react";
import API_BASE_URL from "../config";
import { useAuth } from "../context/AuthContext";

// Ultima risposta per percorso: passando da una sezione all'altra si vede subito
// quella, mentre arriva la nuova. Vale per un solo utente e si svuota al logout.
const cache = new Map<string, unknown>();
export const clearApiCache = () => cache.clear();

type Options = { method?: string; json?: unknown; body?: BodyInit };

export function useApi() {
  const { token } = useAuth();
  const ref = useRef(token);
  useEffect(() => {
    ref.current = token;
  }, [token]);

  return useCallback(async <T>(path: string, { method = "GET", json, body }: Options = {}): Promise<T> => {
    const headers: Record<string, string> = { Authorization: `Bearer ${ref.current}` };
    if (json !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}${path}`, { method, headers, credentials: "include", body: json !== undefined ? JSON.stringify(json) : body });
    } catch {
      throw new Error("Connessione assente. Riprova.");
    }
    const data = res.status === 204 ? undefined : await res.json().catch(() => undefined);
    if (!res.ok) throw new Error(typeof data?.detail === "string" ? data.detail : "Qualcosa non ha funzionato. Riprova.");
    return data as T;
  }, []);
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Qualcosa non ha funzionato. Riprova.");

/** Chiama `fn` quando si torna sulla pagina: intanto l'iPhone può aver inviato una corsa. */
export function useReturn(fn: () => void) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible") latest.current(); };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
}

/** Legge un percorso dell'API. `null` come percorso: non leggere ancora. */
export function useLoad<T>(path: string | null) {
  const api = useApi();
  const [state, setState] = useState<{ path: string | null; data?: T; error: string | null }>({ path, data: path ? (cache.get(path) as T) : undefined, error: null });
  const latest = useRef(path);

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api<T>(path);
      cache.set(path, data);
      if (latest.current === path) setState({ path, data, error: null });
    } catch (e) {
      if (latest.current === path) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: messageOf(e) }));
    }
  }, [api, path]);

  useEffect(() => {
    latest.current = path;
    reload();
  }, [path, reload]);

  const setData = useCallback(
    (next: T) => {
      if (!path) return;
      cache.set(path, next);
      setState({ path, data: next, error: null });
    },
    [path],
  );

  const current = state.path === path ? state : { data: path ? (cache.get(path) as T) : undefined, error: null };
  return { data: current.data, error: current.error, loading: current.data === undefined && !current.error, reload, setData };
}

/** Indirizzo di un file caricato: Cloudinary, /uploads o file statico dell'app. */
export function fileUrl(url: string): string {
  if (url.startsWith("http")) return url;
  if (url.startsWith("/uploads/")) return `${API_BASE_URL}${url}`;
  if (url.startsWith("/")) return url;
  return `${API_BASE_URL}/uploads/${url}`;
}

/** Foto profilo vera, oppure null se l'utente ha ancora quella di default. */
export const realPhoto = (url?: string | null) => (url && !url.includes("default_user_img") ? fileUrl(url) : null);
