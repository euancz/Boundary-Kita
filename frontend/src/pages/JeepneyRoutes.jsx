import PaginatedList from "../components/PaginatedList";
import ConfirmationModal from "../components/ConfirmationModal";
import RecordActions from "../components/RecordActions";
import { useEffect, useState } from "react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import RouteEndpointMap from "../components/RouteEndpointMap";
import { directedRoute, terminalNames, terminalPoint } from "../components/routeDirections";
import { Field, JeepneySelect } from "../components/FleetOptions";
import { api, pesos } from "../api";
import { useAction, useResource } from "../hooks";

export default function JeepneyRoutes() {
  const routes = useResource("routes/");
  const units = useResource("jeepneys/");
  const action = useAction();
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);

  function save(body) {
    action.run(async () => {
      await api(editing.id ? "routes/" + editing.id + "/" : "routes/", {
        method: editing.id ? "PATCH" : "POST", body,
      });
      setEditing(null);
      routes.reload();
      units.reload();
    }, "Route saved.");
  }

  function assign(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    action.run(async () => {
      await api("jeepneys/" + body.get("jeepney") + "/", {
        method: "PATCH", body: { route: Number(body.get("route")) },
      });
      form.reset();
      units.reload();
    }, "Route assigned.");
  }

  function remove(route) {
    setSelected(null);
    action.run(async () => {
      await api("routes/" + route.id + "/", { method: "DELETE" });
      setEditing(null);
      routes.reload();
    }, "Route removed.");
  }

  return (
    <PageLayout title="Jeepney Routes">
      <RecordsFeedback resources={[routes, units]} />
      {units.data?.length > 0 && routes.data?.length > 0 && (
        <form className="storyboard-form assignment-form" onSubmit={assign}>
          <h2>Assign route to a jeepney</h2>
          <JeepneySelect units={units.data} required />
          <Field label="Route">
            <select name="route" defaultValue="" required>
              <option value="">Select a route</option>
              {routes.data.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
            </select>
          </Field>
          <button className="btn btn-navy" disabled={action.busy}>Assign route</button>
        </form>
      )}
      <div className="section-header list-heading">
        <h2>Saved routes</h2>
        <button className="btn btn-navy" disabled={action.busy} onClick={() => setEditing({})}>+ Add Route</button>
      </div>
      {editing && (
        <RouteForm key={editing.id || "new"} route={editing} routes={routes.data} busy={action.busy}
          onSave={save} onCancel={() => setEditing(null)} />
      )}
      {routes.data?.length === 0 && <p className="empty-state">No routes registered.</p>}
      <PaginatedList items={routes.data || []} label="Routes">{route => (
        <article className="record-card management-record" key={route.id}>
          <div>
            <strong>{route.name}</strong>
            <small>Return: {directedRoute(route, true).name}</small>
            <small>Fare {pesos(route.fare)} · {Number(route.distance)} km</small>
            <small>{units.data?.filter((unit) => unit.route === route.id)
              .map((unit) => "Unit " + unit.unit_no).join(", ") || "No assigned jeepneys"}</small>
          </div>
          <div className="record-actions">
            <RecordActions label={route.name}>
              <button className="btn btn-gray" disabled={action.busy} onClick={() => setEditing(route)}>Edit</button>
              <button className="btn btn-red" disabled={action.busy} onClick={() => setSelected(route)}>Remove</button>
            </RecordActions>
          </div>
        </article>
      )}</PaginatedList>
      {selected && (
        <ConfirmationModal title={`Remove ${selected.name}?`} confirmLabel="Remove route" destructive confirmationText={selected.name}
          onCancel={() => setSelected(null)} onConfirm={() => remove(selected)}>
          This will remove the route from the fleet.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}

function RouteForm({ route, routes, busy, onSave, onCancel }) {
  const [name, setName] = useState(route.name || "");
  const [lookup, setLookup] = useState("");
  const [lookupStatus, setLookupStatus] = useState("");
  const [resolvedName, setResolvedName] = useState(route.start_latitude != null ? route.name : "");
  const [distance, setDistance] = useState(route.distance || "");
  const fare = String(distance) === String(route.distance) && route.fare != null ? Number(route.fare)
    : 14 + Math.max(0, Number(distance) - 4) * 2;
  const [points, setPoints] = useState({
    start: route.start_latitude != null ? [route.start_latitude, route.start_longitude] : null,
    end: route.end_latitude != null ? [route.end_latitude, route.end_longitude] : null,
  });
  const [pointError, setPointError] = useState("");

  useEffect(() => {
    const stops = terminalNames(lookup);
    if (!stops.length) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    Promise.all(stops.map(stop => terminalPoint(stop, routes || [], signal))).then(([start, end]) => {
      if (controller.signal.aborted) return;
      setPoints({ start, end });
      setLookupStatus("Check the suggested terminal pins before saving.");
    }).catch(() => {
      if (!controller.signal.aborted) setLookupStatus("Could not locate both terminals. Choose the pins on the map.");
    });
    return () => controller.abort();
  }, [lookup, routes]);

  function submit(event) {
    event.preventDefault();
    const { start, end } = points;
    if (terminalNames(name).length && (!start || !end)) {
      setPointError("Locate both terminals before saving.");
      return;
    }
    if (Boolean(start) !== Boolean(end)) {
      setPointError("Choose both the start and end points.");
      return;
    }
    if (start && start[0] === end[0] && start[1] === end[1]) {
      setPointError("Choose different start and end points.");
      return;
    }
    const body = Object.fromEntries(new FormData(event.currentTarget));
    onSave({ ...body, start_latitude: start?.[0] ?? null, start_longitude: start?.[1] ?? null,
      end_latitude: end?.[0] ?? null, end_longitude: end?.[1] ?? null });
  }

  return (
    <form className="storyboard-form grouped-form" onSubmit={submit}>
      <section className="form-section" aria-labelledby="route-details-heading">
        <h2 id="route-details-heading">{route.id ? "Edit Route" : "Add Route"}</h2>
        <Field label="Route name"><input name="name" value={name} placeholder="Xevera to Astro" maxLength={120} required
          onChange={event => { setName(event.target.value); setResolvedName(""); setLookup(""); setLookupStatus(""); }}
          onBlur={() => {
            if (name !== resolvedName && terminalNames(name).length === 2) {
              setResolvedName(name);
              setPoints({ start: null, end: null });
              setLookupStatus("Finding terminal pins…");
              setLookup(name);
            }
          }} /></Field>
        <div className="form-grid">
          <Field label="Distance (km)"><input placeholder="e.g. 8.5" name="distance" type="number" min="0.01" max="499996.99" step="0.01" value={distance} onChange={event => setDistance(event.target.value)} required /></Field>
          <Field label="Passenger fare (PHP)"><input name="fare" value={fare.toFixed(2)} readOnly /></Field>
        </div>
      </section>
      {lookupStatus && <p role="status">{lookupStatus}</p>}
      <RouteEndpointMap points={points} onChange={(selection) => {
        setLookup("");
        setLookupStatus("");
        setPoints(selection);
        setPointError("");
      }} />
      {pointError && <p className="operation-error" role="alert">{pointError}</p>}
      <div className="form-actions">
        <button className="btn btn-navy" disabled={busy || lookupStatus === "Finding terminal pins…" ||
          (terminalNames(name).length === 2 && (!points.start || !points.end))}>Save route</button>
        <button className="btn btn-gray" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
