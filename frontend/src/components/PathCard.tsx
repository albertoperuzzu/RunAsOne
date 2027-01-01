import { ChevronRight } from "lucide-react";
import { RouteGlyph } from "../design/Route";
import { km, metres } from "../lib/format";
import type { PathData } from "../lib/types";

export const pathMeta = (p: PathData) => [p.distance != null && `${km(p.distance / 1000)} km`, p.elevation_gain != null && `${metres(p.elevation_gain)} di salita`].filter(Boolean).join(", ");

export default function PathCard({ path, onOpen, i = 0 }: { path: PathData; onOpen: () => void; i?: number }) {
  return (
    <button className="r-last light" onClick={onOpen} style={{ "--i": i } as React.CSSProperties}>
      <RouteGlyph encoded={path.summary_polyline} seed={path.id} />
      <span>
        <b>{path.name}</b>
        <em>{pathMeta(path)}</em>
        {path.user && <small>di {path.user.name}</small>}
      </span>
      <ChevronRight size={20} />
    </button>
  );
}
