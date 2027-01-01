import { useNavigate } from "react-router-dom";
import { CheckCheck } from "lucide-react";
import { BackButton, Empty, Failure, Loading, Screen, SmallScene } from "../design/ui";
import { fileUrl, useApi, useLoad } from "../lib/api";
import { timeAgo } from "../lib/format";
import { useSquad } from "../lib/me";

type Notice = { id: number; team_id: number; team_image_url: string | null; post_id: number | null; message: string; is_read: boolean; created_at: string };

export default function NotificationsPage() {
  const navigate = useNavigate();
  const api = useApi();
  const squad = useSquad();
  const list = useLoad<Notice[]>("/notifications/");
  const unread = list.data?.some((n) => !n.is_read);

  const open = (n: Notice) => {
    if (!n.is_read) {
      api(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined);
      list.setData(list.data!.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    }
    navigate(`/teams/${n.team_id}`);
  };
  const readAll = async () => {
    list.setData(list.data!.map((x) => ({ ...x, is_read: true })));
    await api("/notifications/read-all", { method: "POST" }).catch(() => list.reload());
  };

  return (
    <Screen
      height="300px"
      art={<SmallScene light="notte" ids={squad} />}
      bar={<><BackButton to="/home" />{unread && <button className="r-glass" aria-label="Segna tutte come lette" onClick={readAll}><CheckCheck /></button>}</>}
      head={<div className="r-head"><h1 className="r-title">Notifiche</h1></div>}
    >
      {list.error && !list.data ? <Failure text={list.error} retry={list.reload} /> : !list.data ? <Loading /> : list.data.length === 0 ? <Empty title="Tutto tranquillo" text="Quando la squadra scrive o crea un'uscita, lo vedi qui." /> : (
        <div className="r-group">
          {list.data.map((n) => (
            <button key={n.id} onClick={() => open(n)}>
              {n.team_image_url ? <img src={fileUrl(n.team_image_url)} alt="" className="r-face" style={{ "--s": "46px" } as React.CSSProperties} /> : <i className="r-face" />}
              <span className={n.is_read ? "" : "font-semibold"}>{n.message}<small className="font-normal">{timeAgo(n.created_at)}</small></span>
              {!n.is_read && <i className="w-2.5 h-2.5 rounded-full shrink-0 bg-primary" role="img" aria-label="Da leggere" />}
            </button>
          ))}
        </div>
      )}
    </Screen>
  );
}
