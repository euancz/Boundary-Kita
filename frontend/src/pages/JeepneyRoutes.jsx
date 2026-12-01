import ConfirmationModal from "../components/ConfirmationModal";
import RecordActions from "../components/RecordActions";
import { useState } from "react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import RouteEndpointMap from "../components/RouteEndpointMap";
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
      <div className="toolbar toolbar-end">
        <button className="btn btn-navy" disabled={action.busy} onClick={() => setEditing({})}>+ Add Route</button>
      </div>
      <RecordsFeedback action={action} resources={[routes, units]} />
      {editing && (
        <RouteForm key={editing.id || "new"} route={editing} busy={action.busy}
          onSave={save} onCancel={() => setEditing(null)} />
      )}
      {routes.data?.length === 0 && <p className="empty-state">No routes registered.</p>}
      {routes.data?.map((route) => (
        <article className="record-card management-record" key={route.id}>
          <div>
            <strong>{route.name}</strong>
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
      ))}
      {units.data?.length > 0 && routes.data?.length > 0 && (
        <form className="storyboard-form assignment-form" onSubmit={assign}>
          <h3>Assign route to a jeepney</h3>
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
      {selected && (
        <ConfirmationModal title={`Remove ${selected.name}?`} confirmLabel="Remove route" destructive
          onCancel={() => setSelected(null)} onConfirm={() => remove(selected)}>
          This will remove the route from the fleet.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}

function RouteForm({ route, busy, onSave, onCancel }) {
  const [points, setPoints] = useState({
    start: route.start_latitude != null ? [route.start_latitude, route.start_longitude] : null,
    end: route.end_latitude != null ? [route.end_latitude, route.end_longitude] : null,
  });
  const [pointError, setPointError] = useState("");

  function submit(event) {
    event.preventDefault();
    const { start, end } = points;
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
        <Field label="Route name"><input name="name" defaultValue={route.name} maxLength={120} required /></Field>
        <div className="form-grid">
          <Field label="Fare (PHP)"><input name="fare" type="number" min="0" max="999999.99" step="0.01" defaultValue={route.fare} required /></Field>
          <Field label="Distance (km)"><input name="distance" type="number" min="0.01" max="999999.99" step="0.01" defaultValue={route.distance} required /></Field>
        </div>
      </section>
      <RouteEndpointMap points={points} onChange={(selection) => {
        setPoints(selection);
        setPointError("");
      }} />
      {pointError && <p className="operation-error" role="alert">{pointError}</p>}
      <div className="form-actions">
        <button className="btn btn-navy" disabled={busy}>Save route</button>
        <button className="btn btn-gray" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
