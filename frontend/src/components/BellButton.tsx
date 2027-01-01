import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { useLoad } from "../lib/api";

export default function BellButton() {
  const navigate = useNavigate();
  const { data, reload } = useLoad<{ count: number }>("/notifications/unread-count");
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && reload(), 30_000);
    return () => clearInterval(id);
  }, [reload]);
  const n = data?.count ?? 0;
  return (
    <button className="r-glass" aria-label={n ? `Notifiche, ${n} da leggere` : "Notifiche"} onClick={() => navigate("/notifications")}>
      <Bell />
      {n > 0 && <em>{n > 99 ? "99+" : n}</em>}
    </button>
  );
}
