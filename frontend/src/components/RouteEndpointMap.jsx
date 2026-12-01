import { useState } from "react";
import RouteFrame from "./RouteFrame";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

const defaultCenter = [15.179, 120.589];
const endpoints = [
  { name: "start", label: "Start point", color: "#245c9a" },
  { name: "end", label: "End point", color: "#112b49" },
];

export default function RouteEndpointMap({ points, onChange }) {
  const [active, setActive] = useState(points.start && !points.end ? "end" : "start");
  const bounds = points.start && points.end ? [points.start, points.end] : undefined;

  function selectPoint(latlng) {
    const { lat, lng } = latlng.wrap();
    onChange({ ...points, [active]: [lat.toFixed(6), lng.toFixed(6)] });
    if (active === "start" && !points.end) setActive("end");
  }

  return (
    <section className="form-section" aria-labelledby="route-endpoints-heading">
      <h2 id="route-endpoints-heading">Route endpoints</h2>
      <p className="page-note" aria-live="polite" id="route-map-help">
        Click the map to place the {active} point. With the map focused, use the arrow keys to move and Enter to place it at the center.
      </p>
      <div className="form-grid">
        {endpoints.map(({ name, label }) => (
          <button key={name} type="button" className="route-point" aria-pressed={active === name}
            onClick={() => setActive(name)}>
            <strong>{label}</strong>
            <span>{points[name]?.join(", ") || "Choose on map"}</span>
          </button>
        ))}
      </div>
      <div className="route-map-panel" role="group" aria-labelledby="route-endpoints-heading" aria-describedby="route-map-help">
        <MapContainer
          className="route-map"
          center={bounds ? undefined : points.start || points.end || defaultCenter}
          zoom={14}
          bounds={bounds}
          boundsOptions={{ padding: [44, 44], maxZoom: 16 }}
        >
          <TileLayer attribution="&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors"
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <MapSelection onSelect={selectPoint} />
          <RouteFrame start={points.start} end={points.end} />
          {endpoints.map(({ name, label, color }) => points[name] && (
            <CircleMarker key={name} center={points[name]} radius={8} interactive={false}
              pathOptions={{ color: "#fff", fillColor: color, fillOpacity: 1, weight: 2 }}>
              <Tooltip permanent direction="top" offset={[0, -8]}>{label}</Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
      {(points.start || points.end) && (
        <button className="btn btn-gray route-clear-points" type="button" onClick={() => {
          onChange({ start: null, end: null });
          setActive("start");
        }}>Clear points</button>
      )}
    </section>
  );
}

function MapSelection({ onSelect }) {
  const map = useMapEvents({
    click: ({ latlng }) => onSelect(latlng),
    keydown: ({ originalEvent }) => {
      if (originalEvent.key === "Enter" && originalEvent.target === map.getContainer()) {
        originalEvent.preventDefault();
        onSelect(map.getCenter());
      }
    },
  });
  return null;
}
