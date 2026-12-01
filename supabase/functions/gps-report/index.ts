import postgres from "npm:postgres@3.4.7";
import { timingSafeEqual } from "node:crypto";

const db = postgres(Deno.env.get("SUPABASE_DB_URL")!, {
  max: 1, prepare: false, idle_timeout: 20, connect_timeout: 5,
  ssl: "require",
});

const encoder = new TextEncoder();
const token = encoder.encode(Deno.env.get("TRACKER_API_TOKEN") ?? "");
const reply = (body: unknown, status: number) => Response.json(body, { status });

function coordinate(value: unknown, min: number, max: number) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= min && result <= max ? result : null;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const supplied = encoder.encode(request.headers.get("X-Tracker-Token") ?? "");
  if (!token.length || supplied.length !== token.length || !timingSafeEqual(supplied, token)) {
    return reply({ error: "Unauthorized tracker" }, 401);
  }
  const report = await request.json().catch(() => null);
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return reply({ error: "Expected a JSON object" }, 400);
  }
  const id = report.jeepney_id;
  const validId = (typeof id === "string" || Number.isSafeInteger(id)) &&
    /^[1-9]\d{0,18}$/.test(String(id)) && BigInt(id) <= 9223372036854775807n;
  const latitude = coordinate(report.latitude, -90, 90);
  const longitude = coordinate(report.longitude, -180, 180);
  const speed = coordinate(report.speed === undefined ? 0 : report.speed, 0, 500);
  if (!validId || latitude === null || longitude === null || speed === null) {
    return reply({ error: "Invalid GPS data" }, 400);
  }
  try {
    const [saved] = await db`
      WITH unit AS (
        SELECT id, unit_no FROM boundary_kita.tracking_jeepney
        WHERE id = ${String(id)} AND NOT archived FOR SHARE
      ), report AS (
        INSERT INTO boundary_kita.tracking_gpslog (jeepney_id, latitude, longitude, speed, recorded_at)
        SELECT id, ${latitude}, ${longitude}, ${speed}, now() FROM unit
        RETURNING id
      )
      SELECT report.id AS gps_id, unit.unit_no AS jeepney FROM report CROSS JOIN unit
    `;
    if (!saved) return reply({ error: "Jeepney not found" }, 404);
    return reply({ message: "GPS location saved successfully", ...saved, latitude, longitude, speed }, 201);
  } catch {
    return reply({ error: "GPS database temporarily unavailable" }, 503);
  }
});
