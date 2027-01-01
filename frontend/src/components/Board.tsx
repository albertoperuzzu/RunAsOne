import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Pencil, PenLine } from "lucide-react";
import { Face } from "../design/Runners";
import { useFeedback } from "../design/Feedback";
import { Empty, Failure, Field, FileField, Loading, Modal } from "../design/ui";
import { fileUrl, messageOf, useApi, useLoad } from "../lib/api";
import { timeAgo } from "../lib/format";
import type { Post, TeamEvent } from "../lib/types";
import Photos from "./Photos";

// Il backend manda gli orari dei post in UTC ma senza dirlo
const utc = (iso: string) => (/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);

export default function Board({ teamId, isAdmin, me, events }: { teamId: number; isAdmin: boolean; me?: number; events: TeamEvent[] }) {
  const posts = useLoad<Post[]>(`/db/teams/${teamId}/posts`);
  const [form, setForm] = useState<Post | "new" | null>(null);
  if (posts.error && !posts.data) return <Failure text={posts.error} retry={posts.reload} />;
  if (!posts.data) return <Loading />;
  return (
    <>
      <button className="r-btn wide mb-4" onClick={() => setForm("new")}><PenLine />Scrivi alla squadra</button>
      {posts.data.length === 0 && <Empty title="Silenzio, per ora" text="Foto, cambi di orario, complimenti: scrivi il primo messaggio." />}
      <ul className="r-list gap-4">
        {posts.data.map((p, i) => {
          const canEdit = p.user.id === me || isAdmin;
          return (
            <li key={p.id} className="r-post" style={{ "--i": i } as React.CSSProperties}>
              {p.photo_url && <img src={fileUrl(p.photo_url)} alt="" className="w-full max-h-80 object-cover" />}
              <div>
                <div className="flex items-center gap-3">
                  <Face id={p.user.id} photo={p.user.profile_img_url} size={44} />
                  <span className="flex-1 min-w-0"><b className="font-semibold block">{p.user.name}</b><small className="r-mut">{timeAgo(utc(p.created_at))}</small></span>
                  {canEdit && <button className="r-x" aria-label={`Modifica ${p.title}`} onClick={() => setForm(p)}><Pencil size={18} /></button>}
                </div>
                <h3>{p.title}</h3>
                <p className="whitespace-pre-line">{p.description}</p>
                {p.event && <Link to={`/teams/${teamId}/events/${p.event.id}`} className="r-chip mt-3"><CalendarDays /><span className="truncate">{p.event.name}</span></Link>}
                {((p.photos?.length ?? 0) > 0 || canEdit) && <div className="mt-3"><Photos photos={p.photos ?? []} base={`/db/teams/${teamId}/posts/${p.id}/photos`} canEdit={canEdit} onChange={posts.reload} /></div>}
              </div>
            </li>
          );
        })}
      </ul>
      {form && <PostForm teamId={teamId} post={form === "new" ? undefined : form} events={events} onClose={() => setForm(null)} onSaved={() => { setForm(null); posts.reload(); }} />}
    </>
  );
}

function PostForm({ teamId, post, events, onClose, onSaved }: { teamId: number; post?: Post; events: TeamEvent[]; onClose: () => void; onSaved: () => void }) {
  const api = useApi();
  const { ask, say } = useFeedback();
  const [title, setTitle] = useState(post?.title ?? "");
  const [text, setText] = useState(post?.description ?? "");
  const [event, setEvent] = useState(post?.event_id ? String(post.event_id) : "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/db/teams/${teamId}/posts${post ? `/${post.id}` : ""}`;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !text.trim()) return setError("Servono titolo e messaggio.");
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.append("title", title.trim());
    body.append("description", text.trim());
    if (event) body.append("event_id", event);
    if (photo) body.append("photo", photo);
    try {
      await api(url, { method: post ? "PUT" : "POST", body });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await ask({ title: "Elimini il messaggio?", action: "Elimina" }))) return;
    try {
      await api(url, { method: "DELETE" });
      onSaved();
    } catch (err) {
      say(messageOf(err));
    }
  };
  return (
    <Modal title={post ? "Modifica" : "Alla squadra"} onClose={onClose}>
      <form className="r-form" onSubmit={save}>
        <Field label="Titolo"><input maxLength={80} placeholder="Che mattinata" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Messaggio"><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {(events.length > 0 || event) && <Field label="Uscita collegata (facoltativa)"><select value={event} onChange={(e) => setEvent(e.target.value)}><option value="">Nessuna</option>{events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>}
        <FileField label="Foto (facoltativa)" hint="Si vede in cima al messaggio" accept="image/*" file={photo} onPick={setPhoto} current={post?.photo_url ? fileUrl(post.photo_url) : null} />
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Invio" : post ? "Salva" : "Pubblica"}</button>
        {post && <button type="button" className="r-btn danger wide" onClick={remove}>Elimina messaggio</button>}
      </form>
    </Modal>
  );
}
