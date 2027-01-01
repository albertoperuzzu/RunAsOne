import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap } from "react-leaflet";

export type LatLng = [number, number];

function Fit({ route }: { route: LatLng[] }) {
  const map = useMap();
  useEffect(() => { map.fitBounds(route, { padding: [20, 20], animate: false }); }, [map, route]);
  return null;
}

/** Percorso con marcatore sincronizzato ai grafici e tratto evidenziato. */
export default function RouteMap({ route, marker, highlight }: {
  route: LatLng[];
  marker: LatLng | null;
  highlight: LatLng[] | null;
}) {
  const ring = { color: "#fff", weight: 2, fillOpacity: 1 };
  return (
    <MapContainer className="an-map" center={route[0]} zoom={13} zoomAnimation={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Fit route={route} />
      <Polyline positions={route} pathOptions={{ color: "#ff4b2b", weight: 5 }} />
      {highlight && highlight.length > 1 && (
        <Polyline positions={highlight} pathOptions={{ color: "#101014", weight: 8 }} />
      )}
      <CircleMarker center={route[0]} radius={6} pathOptions={{ ...ring, fillColor: "#2f8287" }} />
      <CircleMarker center={route[route.length - 1]} radius={6} pathOptions={{ ...ring, fillColor: "#101014" }} />
      {marker && <CircleMarker center={marker} radius={8} pathOptions={{ ...ring, fillColor: "#ff4b2b" }} />}
    </MapContainer>
  );
}
