import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import Navbar from "../components/Navbar";
import PathCard from "../components/PathCard";
import PathSheet from "../components/PathSheet";
import { RouteView } from "../design/Route";
import { useFeedback } from "../design/Feedback";
import { Empty, Failure, Field, FileField, Loading, Logo, Modal, Screen, SmallScene } from "../design/ui";
import { messageOf, useApi, useLoad } from "../lib/api";
import { km, metres } from "../lib/format";
import { useSquad } from "../lib/me";
import type { PathData } from "../lib/types";

export default function PathsPage() {
  const list = useLoad<PathData[]>("/paths/");
  const squad = useSquad();
  const [open, setOpen] = useState<PathData | null>(null);
  const [adding, setAdding] = useState(false);
  const paths = [...(list.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const hero = paths.find((p) => p.summary_polyline);
  const total = paths.reduce((s, p) => s + (p.distance ?? 0), 0) / 1000, climb = paths.reduce((s, p) => s + (p.elevation_gain ?? 0), 0);

  return (
    <>
      <Screen
        height="330px"
        art={hero ? <div className="r-hero-art" style={{ background: "radial-gradient(120% 120% at 70% 0,var(--sea),var(--deep) 75%)", padding: "104px 0 40px" }}><RouteView encoded={hero.summary_polyline!} /></div> : <SmallScene light="alba" ids={squad} />}
        bar={<><Logo /><button className="r-glass" aria-label="Carica percorso" onClick={() => setAdding(true)}><Plus /></button></>}
        head={<div className="r-head !pointer-events-none"><h1 className="r-title">Percorsi</h1></div>}
      >
        {list.error && !list.data ? <Failure text={list.error} retry={list.reload} /> : !list.data ? <Loading /> : paths.length === 0 ? (
          <Empty title="La tua prima traccia" text="Carica un file GPX: diventa un percorso in 3D da usare nelle uscite."><button className="r-btn small" onClick={() => setAdding(true)}>Carica GPX</button></Empty>
        ) : (
          <>
            <section><div className="r-stats"><div><b>{paths.length}</b><span>{paths.length === 1 ? "percorso" : "percorsi"}</span></div><div><b>{km(total, 0)} km</b><span>in tutto</span></div><div><b>{metres(climb)}</b><span>salita</span></div></div></section>
            <section className="r-list">{paths.map((p, i) => <PathCard key={p.id} path={p} i={i} onOpen={() => setOpen(p)} />)}</section>
          </>
        )}
      </Screen>
      <Navbar />
      {open && <PathSheet path={open} onClose={() => setOpen(null)} onDeleted={() => { setOpen(null); list.setData(paths.filter((p) => p.id !== open.id)); }} />}
      {adding && <PathForm onClose={() => setAdding(false)} onSaved={(p) => { setAdding(false); list.setData([p, ...paths]); setOpen(p); }} />}
    </>
  );
}

function PathForm({ onClose, onSaved }: { onClose: () => void; onSaved: (p: PathData) => void }) {
  const api = useApi();
  const { say } = useFeedback();
  const [name, setName] = useState("");
  const [gpx, setGpx] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!gpx || !name.trim()) return setError("Servono un nome e un file GPX.");
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.append("name", name.trim());
    body.append("gpx_file", gpx);
    if (photo) body.append("photo", photo);
    try {
      const p = await api<PathData>("/paths/upload", { method: "POST", body });
      say("Percorso caricato");
      onSaved(p);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Nuovo percorso" onClose={onClose}>
      <form className="r-form" onSubmit={save}>
        <FileField label="File GPX" hint="Da Garmin, Komoot, Strava" accept=".gpx" file={gpx} onPick={(f) => { setGpx(f); if (f && !name) setName(f.name.replace(/\.gpx$/i, "").replace(/[_-]+/g, " ")); }} />
        <Field label="Nome"><input maxLength={60} placeholder="Anello dei Navigli" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <FileField label="Foto (facoltativa)" hint="Una foto del percorso" accept="image/*" file={photo} onPick={setPhoto} />
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Carico" : "Carica percorso"}</button>
      </form>
    </Modal>
  );
}
