import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap } from "react-leaflet";

export type LatLng = [number, number];

function Fit({ route }: { route: LatLng[] }) {
  const map = useMap();
  useEffect(() => { map.fitBounds(route, { padding: [20, 20] }); }, [map, route]);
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
    <MapContainer className="an-map" center={route[0]} zoom={13}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Fit route={route} />
      <Polyline positions={route} pathOptions={{ color: "#7b2fbe", weight: 4 }} />
      {highlight && highlight.length > 1 && (
        <Polyline positions={highlight} pathOptions={{ color: "#e8175d", weight: 7 }} />
      )}
      <CircleMarker center={route[0]} radius={6} pathOptions={{ ...ring, fillColor: "#0a7a3b" }} />
      <CircleMarker center={route[route.length - 1]} radius={6} pathOptions={{ ...ring, fillColor: "#1d1338" }} />
      {marker && <CircleMarker center={marker} radius={8} pathOptions={{ ...ring, fillColor: "#e8175d" }} />}
    </MapContainer>
  );
}
