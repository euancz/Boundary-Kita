import { useEffect, useState } from "react";
import L from "leaflet";

// Routes store terminal pins. Request the street geometry once per pair of pins.
export function useTripRoute(route) {
  const pins = [route?.start_longitude, route?.start_latitude, route?.end_longitude, route?.end_latitude];
  const key = pins.every(value => value != null && value !== "" && Number.isFinite(Number(value)))
    ? pins.slice(0, 2).join(",") + ";" + pins.slice(2).join(",") : "";
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let active = true;
    async function load() {
      try {
        const response = await fetch("https://router.project-osrm.org/route/v1/driving/" + key +
          "?overview=full&geometries=geojson", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const points = data.routes?.[0]?.geometry?.coordinates.map(([lng, lat]) => [lat, lng]);
        if (!points || points.length < 2) throw new Error();
        const remaining = new Array(points.length).fill(0);
        for (let i = points.length - 2; i >= 0; i--) {
          remaining[i] = remaining[i + 1] + L.latLng(points[i]).distanceTo(points[i + 1]);
        }
        if (active) setResult({ key, points, remaining });
      } catch {
        if (active) setResult({ key, error: true });
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [key]);
  return key && result?.key === key ? result : null;
}

export function locateOnRoute(position, trip) {
  if (!position || !trip?.points) return null;
  const { points, remaining } = trip;
  const scale = Math.cos(position[0] * Math.PI / 180);
  let closest = Infinity;
  let match;
  for (let i = 1; i < points.length; i++) {
    const [lat, lng] = points[i - 1];
    const dy = points[i][0] - lat;
    const dx = (points[i][1] - lng) * scale;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const t = Math.max(0, Math.min(1, ((position[0] - lat) * dy +
      (position[1] - lng) * scale * dx) / lengthSquared));
    const point = [lat + dy * t, lng + (points[i][1] - lng) * t];
    const offset = L.latLng(position).distanceTo(point);
    if (offset < closest) {
      closest = offset;
      match = { index: i, point, metres: remaining[i] + L.latLng(point).distanceTo(points[i]) };
    }
  }
  return closest <= 100 ? match : null;
}
