export function terminalNames(name = "") {
  const stops = name.trim().split(/\s+(?:to|↔|–|-|→)\s+/i);
  return stops.length === 2 && stops.every(Boolean) ? stops : [];
}

export function directedRoute(route, reverse) {
  if (!route || !reverse) return route;
  const [start, end] = terminalNames(route.name);
  return {
    ...route, name: start ? `${end} to ${start}` : `${route.name} (return)`,
    start_latitude: route.end_latitude, start_longitude: route.end_longitude,
    end_latitude: route.start_latitude, end_longitude: route.start_longitude,
  };
}

// Reuse the operator's saved pins before looking up a new terminal by name.
export async function terminalPoint(name, routes, signal) {
  for (const route of routes) {
    const index = terminalNames(route.name).findIndex(stop => stop.toLowerCase() === name.toLowerCase());
    if (index < 0) continue;
    const prefix = index === 0 ? "start" : "end";
    if (route[prefix + "_latitude"] != null) return [route[prefix + "_latitude"], route[prefix + "_longitude"]];
  }
  const query = new URLSearchParams({ q: name, lat: "15.18", lon: "120.59", bbox: "120.25,14.7,121.05,15.45", limit: "1" });
  const response = await fetch("https://photon.komoot.io/api/?" + query, { signal });
  if (!response.ok) throw new Error("Terminal lookup unavailable.");
  const coordinates = (await response.json()).features?.[0]?.geometry?.coordinates;
  if (!coordinates?.every(Number.isFinite) || coordinates.length !== 2) throw new Error("Terminal not found.");
  return [coordinates[1].toFixed(6), coordinates[0].toFixed(6)];
}
