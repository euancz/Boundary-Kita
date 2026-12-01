
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  CircleMarker, Polyline, Tooltip,
  useMap,
} from "react-leaflet";
import { useSearchParams } from "react-router-dom";
import L from "leaflet";
import RouteFrame from "../components/RouteFrame";
import { directedRoute } from "../components/routeDirections";
import jeepneyMarker from "../assets/jeepney-icon.svg";
import { locateOnRoute, useTripRoute } from "../components/useTripRoute";

import {
  MapPinned,
  Clock3,
  LocateFixed,
  RefreshCw,
  Navigation,
  Wifi,
  WifiOff,
} from "lucide-react";

import PageLayout from "../components/PageLayout";
import { Field } from "../components/FleetOptions";
import RecordsFeedback from "../components/RecordsFeedback";
import LoadingSkeleton from "../components/LoadingSkeleton";
import { api } from "../api";
import { useResource } from "../hooks";

import "leaflet/dist/leaflet.css";

const DEFAULT_POSITION = [15.179, 120.589];

const jeepneyIcon = L.icon({
  className: "trip-vehicle-marker",
  iconUrl: jeepneyMarker,
  iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -18],
});

function MapController({ position, centerRequest, hasRoute, unit }) {
  const map = useMap();
  const lastCenterRequest = useRef(null);
  const latitude = position?.[0];
  const longitude = position?.[1];
  const frame = useRef("");

  useEffect(() => {
    const key = [unit, hasRoute, latitude != null].join(":");
    if (latitude != null && centerRequest && lastCenterRequest.current !== centerRequest) {
      map.setView([latitude, longitude], 16);
    } else if (!hasRoute && latitude != null && frame.current !== key) {
      map.setView([latitude, longitude], 16);
    }
    frame.current = key;
    lastCenterRequest.current = centerRequest;
  }, [centerRequest, latitude, longitude, map, hasRoute, unit]);

  return null;
}

export default function LiveTracking({ driverView = false }) {
  const units = useResource(driverView ? null : "jeepneys/");
  const routes = useResource(driverView ? null : "routes/");
  const catalog = useResource(driverView ? "driver/map/" : null);
  const options = driverView ? catalog.data?.units : units.data;
  const [params] = useSearchParams();
  const [chosen, setChosen] = useState(params.get("unit") || "");
  const unitId = chosen || (driverView ? String((options?.find(unit => unit.trackable) || options?.[0])?.id ?? "") : "");
  const selected = options?.find(unit => String(unit.id) === unitId);
  const preview = driverView && !selected?.trackable;
  return (
    <PageLayout title="Live GPS Map" description="Track a jeepney along its assigned route">
      <RecordsFeedback resources={driverView ? [catalog] : [units, routes]} layout="details" />
      {options?.length > 0 && (
        <div className="toolbar">
          <Field label="Jeepney">
            <select value={unitId} onChange={(event) => setChosen(event.target.value)}>
              {!driverView && <option value="">Latest fleet report</option>}
              {options.map((unit) => <option key={unit.id} value={unit.id}>Unit {unit.unit_no}</option>)}
            </select>
          </Field>
        </div>
      )}
      {(!driverView || catalog.data) && <TrackingPanel key={unitId} unitId={unitId} units={options}
        routes={driverView ? catalog.data.routes : routes.data} preview={preview}
        endpoint={driverView ? "driver/location/" : "tracking/latest/"} />}
    </PageLayout>
  );
}

function TrackingPanel({ unitId, units, routes, preview, endpoint }) {
  const [location, setLocation] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastChecked, setLastChecked] = useState(null);
  const [centerRequest, setCenterRequest] = useState(0);
  const [routeRequest, setRouteRequest] = useState(0);
  const [revision, setRevision] = useState(0);
  const lastTerminal = useRef(null);
  const directionForReport = useEffectEvent((report, position) => {
    const vehicle = units?.find(item => item.unit_no === report.jeepney);
    const service = routes?.find(item => item.id === vehicle?.route);
    if (!service || service.start_latitude == null || service.end_latitude == null) return false;
    const key = vehicle.id + ":" + service.id;
    if (lastTerminal.current?.key !== key) lastTerminal.current = { key, terminal: null, returning: false };
    const state = lastTerminal.current;
    const point = L.latLng(position);
    const start = point.distanceTo([service.start_latitude, service.start_longitude]);
    const end = point.distanceTo([service.end_latitude, service.end_longitude]);
    if (Math.min(start, end) <= 75) {
      state.terminal = end < start ? "end" : "start";
    } else if (Math.min(start, end) >= 150 && state.terminal) {
      state.returning = state.terminal === "end";
      state.terminal = null;
    }
    return state.returning;
  });

  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    const path = endpoint + (unitId ? "?jeepney_id=" + encodeURIComponent(unitId) : "");
    let nextCheck;

    async function fetchLocation() {
      try {
        const data = await api(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (data.latitude == null || data.longitude == null) {
          setLocation(null);
        } else {
          const latitude = Number(data.latitude);
          const longitude = Number(data.longitude);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
              Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
            throw new Error("Invalid GPS coordinates received.");
          }
          setLocation({ ...data, latitude, longitude, returning: data.leg ? data.leg === "return" : directionForReport(data, [latitude, longitude]) });
        }
        setError("");
      } catch (failure) {
        if (!controller.signal.aborted) {
          if ([401, 403].includes(failure.status)) setLocation(null);
          setError(failure.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLastChecked(new Date());
          setLoading(false);
          nextCheck = setTimeout(fetchLocation, 5000);
        }
      }
    }

    fetchLocation();
    return () => {
      controller.abort();
      clearTimeout(nextCheck);
    };
  }, [unitId, revision, preview, endpoint]);

  const position = location
    ? [Number(location.latitude), Number(location.longitude)]
    : null;
  const unit = units?.find(item => unitId ? String(item.id) === unitId : item.unit_no === location?.jeepney);
  const assigned = routes?.find(item => item.id === unit?.route);
  const [returnLeg, setReturnLeg] = useState(null);
  const legKey = unit?.id + ":" + assigned?.id;
  const direction = returnLeg?.key === legKey ? returnLeg.value : "auto";
  const route = directedRoute(assigned, direction === "return" || (direction === "auto" && location?.returning));
  const trip = useTripRoute(route);
  const match = locateOnRoute(position, trip);
  const destination = route?.end_latitude != null ? [Number(route.end_latitude), Number(route.end_longitude)] : null;
  const direct = position && destination ? L.latLng(position).distanceTo(destination) : null;
  const distance = match?.metres ?? direct;
  const distanceLabel = distance == null ? "Distance unavailable"
    : distance < 1000 ? Math.round(distance) + " m" : (distance / 1000).toFixed(1) + " km";

  const reportTime = location?.recorded_at
    ? new Date(location.recorded_at)
    : null;

  const reportAge = reportTime && lastChecked
    ? lastChecked.getTime() - reportTime.getTime()
    : null;

  const isRecent =
    reportAge !== null &&
    reportAge >= 0 &&
    reportAge <= 600000;
  const minutes = Math.max(0, Math.floor(reportAge / 60000));
  const freshness = minutes < 1 ? "Updated just now" : minutes < 60 ? `Updated ${minutes} min ago`
    : minutes < 1440 ? `Updated ${Math.floor(minutes / 60)} hr ago` : `Updated ${Math.floor(minutes / 1440)} days ago`;

  const status = !location
    ? (loading ? "Checking for GPS reports…" : "No GPS reports yet")
    : isRecent
      ? freshness
      : `Stale GPS - ${freshness}`;

  return (
    <div className="gps-workspace">
        <aside className="gps-details">
          {assigned && <Field label="Route direction">
            <select value={direction}
              onChange={event => setReturnLeg({ key: legKey, value: event.target.value })}>
              <option value="auto">Automatic · {location?.returning ? "return" : "outbound"}</option>
              <option value="outbound">{assigned.name} · outbound</option>
              <option value="return">{directedRoute(assigned, true).name}</option>
            </select>
          </Field>}
          <div className="gps-vehicle">
            <div className="gps-vehicle-icon">
              <img src={jeepneyMarker} alt="" width="32" height="32" />
            </div>
            <div>
              <small>{preview ? "Route preview" : "Tracked jeepney"}</small>
              <h3>{unit?.unit_no || location?.jeepney || (preview ? "No jeepney available" : "Awaiting GPS")}</h3>
            </div>
          </div>

          {preview ? <p className="page-note">{route?.name || "No mapped route available."} Live GPS is available for your assigned jeepney or a borrow approved for today.</p> : <>
          <div className="gps-status">
            {isRecent ? (
              <Wifi size={17} />
            ) : (
              <WifiOff size={17} />
            )}
            <span>{status}</span>
          </div>

          {!lastChecked ? <LoadingSkeleton layout="details" label="Loading GPS report" /> : <section className="trip-distance">
            <small>{route?.name || (unit && !unit.route ? "No assigned route" : "Route to destination")}</small>
            <strong>{distanceLabel}</strong>
            <span>{match ? "Estimated road distance to destination" : distance != null ? "Straight-line distance to destination" :
              destination ? "Waiting for a GPS position" : route ? "Add endpoint pins in Jeepney Routes" : "Select a jeepney with a mapped route"}</span>
            {position && trip?.points && !match && <span>Jeepney is outside the estimated route.</span>}
            {trip?.error && <span>Street route unavailable.</span>}
          </section>}

          <div className="gps-detail-card">
            <div className="gps-detail-icon">
              <MapPinned size={21} />
            </div>
            <div>
              <small>Latitude, Longitude</small>
              <strong>
                {position
                  ? `${position[0].toFixed(6)}, ${position[1].toFixed(6)}`
                  : "Unavailable"}
              </strong>
            </div>
          </div>

          <div className="gps-detail-card">
            <div className="gps-detail-icon">
              <Clock3 size={21} />
            </div>
            <div>
              <small>Last GPS Report</small>
              <strong>
                {reportTime && !isNaN(reportTime.getTime())
                  ? reportTime.toLocaleString()
                  : "Unavailable"}
              </strong>
            </div>
          </div>

          <button
            className="gps-center-btn"
            onClick={() => setCenterRequest((n) => n + 1)}
            disabled={!position}
          >
            <LocateFixed size={18} />
            Center on Jeepney
          </button>

          <div className="gps-footer-info">
            <Navigation size={16} />
            <span>
              {lastChecked
                ? `Last API check: ${lastChecked.toLocaleTimeString()}`
                : "Waiting for GPS API"}
            </span>
          </div>

          </>}
          {error && (
            <p className="gps-error" role="alert">
              {error}
            </p>
          )}
        </aside>

        <div className="gps-map-panel">
          <div className="gps-map-toolbar">
            <span>
              <MapPinned size={16} aria-hidden="true" />
              {route?.name || "Vehicle location"}
            </span>
            {destination && <button type="button" className="gps-refresh" onClick={() => setRouteRequest(n => n + 1)}>
              Fit route
            </button>}
            {!preview && <button
              className="gps-refresh"
              onClick={() => {
                setLoading(true);
                setRevision((current) => current + 1);
              }}
              disabled={loading}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {loading ? "Refreshing…" : "Refresh"}
            </button>}
          </div>

          <MapContainer
            center={DEFAULT_POSITION}
            zoom={14}
            className="gps-leaflet-map"
          >
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {trip?.points && <Polyline positions={trip.points} pathOptions={{ color: match ? "#66788b" : "#147860", weight: 5 }} />}
            {match && <Polyline positions={[match.point, ...trip.points.slice(match.index)]} pathOptions={{ color: "#00815e", weight: 6 }} />}
            {destination && <>
              <CircleMarker center={[route.start_latitude, route.start_longitude]} radius={6} pathOptions={{ color: "#fff", fillColor: "#526176", fillOpacity: 1 }}>
                <Tooltip>Start</Tooltip>
              </CircleMarker>
              <CircleMarker center={destination} radius={8} pathOptions={{ color: "#fff", fillColor: "#17354e", fillOpacity: 1 }}>
                <Tooltip permanent direction="top" offset={[0,-8]}>Destination</Tooltip>
              </CircleMarker>
            </>}
            {position && (
              <Marker position={position} icon={jeepneyIcon} opacity={isRecent ? 1 : 0.5} alt={`Jeepney ${location.jeepney}`}>
                <Tooltip permanent direction="bottom">{status}</Tooltip>
                <Popup>
                  <strong>{location.jeepney}</strong>
                  <p>Latitude: {position[0].toFixed(6)}</p>
                  <p>Longitude: {position[1].toFixed(6)}</p>
                  <p>
                    Reported:{" "}
                    {reportTime?.toLocaleString() || "Unknown"}
                  </p>
                </Popup>
              </Marker>
            )}

            <RouteFrame start={[route?.start_latitude, route?.start_longitude]} end={destination}
              points={trip?.points} routeId={route?.id} request={routeRequest} />
            <MapController
              unit={unit?.id} hasRoute={Boolean(destination)}
              position={position}
              centerRequest={centerRequest}
            />
          </MapContainer>
        </div>
    </div>
  );
}
