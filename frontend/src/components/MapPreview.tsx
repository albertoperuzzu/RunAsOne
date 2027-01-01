import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Polyline, useMap } from "react-leaflet";
import polyline from "@mapbox/polyline";

type Point = [number, number];

function FitBounds({ positions }: { positions: Point[] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length > 1) map.fitBounds(positions, { padding: [22, 22] });
  }, [map, positions]);
  return null;
}

export default function MapPreview({ encodedPolyline }: { encodedPolyline: string }) {
  const positions = useMemo(() => polyline.decode(encodedPolyline) as Point[], [encodedPolyline]);
  if (!positions.length) return null;
  return (
    <MapContainer
      center={positions[Math.floor(positions.length / 2)]}
      zoom={12}
      scrollWheelZoom={false}
      dragging={false}
      zoomControl={false}
      doubleClickZoom={false}
      touchZoom={false}
      keyboard={false}
      style={{ height: 220, width: "100%", borderRadius: 24, pointerEvents: "none" }}
    >
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Polyline positions={positions} pathOptions={{ color: "#ffffff", weight: 9 }} />
      <Polyline positions={positions} pathOptions={{ color: "#ff4b2b", weight: 5 }} />
      <FitBounds positions={positions} />
    </MapContainer>
  );
}
