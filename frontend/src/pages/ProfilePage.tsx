import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Camera, ChevronRight, LogOut } from "lucide-react";
import { Face } from "../design/Runners";
import { useFeedback } from "../design/Feedback";
import { BackButton, Failure, Field, FileField, Loading, Modal, Screen, SmallScene } from "../design/ui";
import { useAuth } from "../context/AuthContext";
import { useUser } from "../context/UserContext";
import { messageOf, realPhoto, useApi } from "../lib/api";
import { useMe } from "../lib/me";
import type { UserInfo } from "../lib/types";

type FieldName = "image" | "name" | "email" | "pwd";

export default function ProfilePage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { garmin_connected } = useUser();
  const { ask } = useFeedback();
  const me = useMe();
  const [edit, setEdit] = useState<FieldName | null>(null);
  const u = me.data;
  const leave = async () => {
    if (!(await ask({ title: "Esci dall'app?", action: "Esci" }))) return;
    logout();
    navigate("/");
  };
  const row = (label: string, value: string, field: FieldName) => <button onClick={() => setEdit(field)}><span>{value}<small>{label}</small></span><ChevronRight size={18} /></button>;

  return (
    <>
      <Screen
        height="330px"
        art={<SmallScene light="mattina" ids={u ? [u.id] : []} />}
        bar={<BackButton to="/home" />}
        head={u && (
          <div className="r-head flex items-center gap-4">
            <button className="relative shrink-0 rounded-full" aria-label="Cambia foto" onClick={() => setEdit("image")}><Face id={u.id} photo={u.profile_img_url} size={92} /><span className="absolute -right-1 -bottom-1 w-9 h-9 rounded-full bg-white text-black grid place-items-center"><Camera size={18} /></span></button>
            <h1 className="r-title min-w-0">{u.name}</h1>
          </div>
        )}
      >
        {me.error && !u ? <Failure text={me.error} retry={me.reload} /> : !u ? <Loading /> : (
          <>
            <section><div className="r-stats"><div><b>{u.teams_count}</b><span>{u.teams_count === 1 ? "squadra" : "squadre"}</span></div><div><b>{u.paths_count}</b><span>{u.paths_count === 1 ? "percorso" : "percorsi"}</span></div></div></section>
            <section className="r-group">{row("Nome", u.name, "name")}{row("Email", u.email, "email")}{row("Password", "••••••••", "pwd")}</section>
            <section className="r-group">
              <Link to="/garmin-connect"><span>Garmin<small>{garmin_connected ? "Collegato" : "Non collegato"}</small></span><ChevronRight size={18} /></Link>
            </section>
            <section className="r-group">
              <a href="/privacy.html"><span>Privacy</span><ChevronRight size={18} /></a>
              <a href="/terms.html"><span>Termini</span><ChevronRight size={18} /></a>
            </section>
            <section><button className="r-btn danger wide" onClick={leave}><LogOut />Esci</button></section>
          </>
        )}
      </Screen>
      {edit && u && <EditField field={edit} user={u} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); me.reload(); }} />}
    </>
  );
}

function EditField({ field, user, onClose, onSaved }: { field: FieldName; user: UserInfo; onClose: () => void; onSaved: () => void }) {
  const api = useApi();
  const { say } = useFeedback();
  const { nickname, profile_img_url, garmin_connected, setUserData } = useUser();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const get = (k: string) => String(new FormData(e.currentTarget).get(k) ?? "").trim();
    const put = (path: string, json: unknown) => api(`/handle_profile/${path}`, { method: "PUT", json });
    const values = { name: get("name"), email: get("email"), old: get("old"), new: get("new") };
    setError(null);
    if (field === "image" && !file) return setError("Scegli una foto.");
    setBusy(true);
    try {
      if (field === "name") { await put("update_name", { name: values.name }); setUserData(values.name, profile_img_url, garmin_connected); }
      if (field === "email") await put("update_email", { email: values.email });
      if (field === "pwd") await put("update_password", { old_password: values.old, new_password: values.new });
      if (field === "image") {
        const body = new FormData();
        body.append("file", file!);
        const { filename } = await api<{ filename: string }>("/handle_profile/upload_image", { method: "POST", body });
        await put("update_image", { profile_img_url: filename });
        setUserData(nickname ?? "", filename, garmin_connected);
      }
      say("Salvato");
      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const FORMS: Record<FieldName, [string, ReactNode]> = {
    name: ["Il tuo nome", <Field label="Nome"><input name="name" required maxLength={40} autoComplete="nickname" defaultValue={user.name} /></Field>],
    email: ["La tua email", <Field label="Email"><input name="email" type="email" required autoComplete="email" defaultValue={user.email} /></Field>],
    pwd: ["Password", <><Field label="Password attuale"><input name="old" type="password" required autoComplete="current-password" /></Field><Field label="Password nuova"><input name="new" type="password" required autoComplete="new-password" /></Field></>],
    image: ["La tua foto", <FileField round label="Scegli una foto" hint="Prende il posto del personaggio" accept="image/*" file={file} onPick={setFile} current={realPhoto(user.profile_img_url)} />],
  };
  return (
    <Modal title={FORMS[field][0]} onClose={onClose}>
      <form className="r-form" onSubmit={save}>
        {FORMS[field][1]}
        {error && <p className="r-err" role="alert">{error}</p>}
        <button className="r-btn wide" disabled={busy}>{busy ? "Salvo" : "Salva"}</button>
      </form>
    </Modal>
  );
}
