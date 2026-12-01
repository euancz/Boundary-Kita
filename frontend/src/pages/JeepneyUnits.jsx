import PaginatedList from "../components/PaginatedList";
import ConfirmationModal from "../components/ConfirmationModal";
import RecordActions from "../components/RecordActions";
import { useState } from "react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { Field } from "../components/FleetOptions";
import { api, pesos, todayInManila } from "../api";
import { useAction, useResource } from "../hooks";

const statuses = ["active", "inactive", "maintenance"];

export default function JeepneyUnits() {
  const units = useResource("jeepneys/");
  const routes = useResource("routes/");
  const bookings = useResource("requests/");
  const [hold, setHold] = useState(null);
  const action = useAction();
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);

  function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.route = body.route ? Number(body.route) : null;
    action.run(async () => {
      await api(editing.id ? "jeepneys/" + editing.id + "/" : "jeepneys/", {
        method: editing.id ? "PATCH" : "POST", body,
      });
      setEditing(null);
      units.reload();
    }, "Jeepney saved.");
  }

  function impacted(unit) {
    return (bookings.data || []).filter(item => item.jeepney === unit.id && item.status === "approved" && !item.returned_at &&
      (item.date >= todayInManila() || item.started_at));
  }

  function toggleHold() {
    const unit = hold;
    setHold(null);
    action.run(async () => {
      await api(`jeepneys/${unit.id}/`, {method: "PATCH", body: {status: unit.status === "maintenance" ? "active" : "maintenance"}});
      units.reload();
      bookings.reload();
    }, "Unit status updated.");
  }

  function archive(unit) {
    setSelected(null);
    action.run(async () => {
      await api("jeepneys/" + unit.id + "/", { method: "DELETE" });
      setEditing(null);
      units.reload();
    }, "Jeepney archived.");
  }

  return (
    <PageLayout title="Jeepney Units" primaryAction={<button className="btn btn-navy" onClick={() => setEditing({})}>+ Add Jeepney</button>}>
      <RecordsFeedback resources={[units, routes, bookings]} />
      {editing && routes.data && (
        <form className="storyboard-form management-form" key={editing.id || "new"} onSubmit={save}>
          <h3>{editing.id ? "Edit Jeepney" : "Add Jeepney"}</h3>
          <Field label="Unit number"><input placeholder="e.g. JEEP-001" name="unit_no" defaultValue={editing.unit_no} maxLength={50} required /></Field>
          <Field label="Plate number"><input placeholder="e.g. ABC 1234" name="plate_no" defaultValue={editing.plate_no} maxLength={50} required /></Field>
          <Field label="Daily boundary (PHP)"><input placeholder="e.g. 500.00" name="daily_boundary" type="number" min="0" max="99999999.99"
            step="0.01" defaultValue={editing.daily_boundary ?? ""} required /></Field>
          <Field label="Status">
            <select name="status" defaultValue={editing.status || "active"}>
              {editing.status && !statuses.includes(editing.status) && (
                <option value={editing.status}>{editing.status}</option>
              )}
              {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </Field>
          <Field label="Route">
            <select name="route" defaultValue={editing.route || ""}>
              <option value="">Unassigned</option>
              {routes.data.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
            </select>
          </Field>
          <div className="form-actions">
            <button className="btn btn-navy" disabled={action.busy}>Save jeepney</button>
            <button className="btn btn-gray" type="button" onClick={() => setEditing(null)} disabled={action.busy}>Cancel</button>
          </div>
        </form>
      )}
      {units.data?.length === 0 && <p className="empty-state">No jeepneys registered.</p>}
      <PaginatedList items={units.data || []} label="Jeepney units">{unit => (
        <article className="record-card management-record" key={unit.id}>
          <div>
            <strong>Unit {unit.unit_no}</strong>
            <small>{unit.route_name || "No assigned route"}</small>
            {unit.status === "maintenance" && impacted(unit).map(item =>
              <small key={item.id}>Affected booking &middot; {item.driver_name} &middot; {item.date}</small>)}
            <small>Plate {unit.plate_no} &middot; Tracker #{unit.id}</small>
            <small>Daily boundary: {unit.daily_boundary == null ? "Not set" : pesos(unit.daily_boundary)}</small>
          </div>
          <div className="record-actions">
            <span className={"status-label unit-status " + (
              unit.status === "active" ? "status-paid" : unit.status === "maintenance" ? "status-unpaid" : "status-neutral"
            )}>{unit.status}</span>
            <RecordActions label={unit.unit_no}>
              <button className="btn btn-gray" disabled={action.busy} onClick={() => setEditing(unit)}>Edit</button>
              {["active", "maintenance"].includes(unit.status) && <button className="btn btn-gray" disabled={action.busy || !bookings.data}
                onClick={() => setHold(unit)}>{unit.status === "maintenance" ? "Release maintenance hold" : "Place maintenance hold"}</button>}
              <button className="btn btn-red" disabled={action.busy} onClick={() => setSelected(unit)}>Archive</button>
            </RecordActions>
          </div>
        </article>
      )}</PaginatedList>
      {hold && <ConfirmationModal title={hold.status === "maintenance" ? "Release maintenance hold?" : "Place maintenance hold?"}
        confirmLabel="Confirm" onCancel={() => setHold(null)} onConfirm={toggleHold}>
        {hold.status === "maintenance" ? `Unit ${hold.unit_no} will be available for new bookings.` :
          `Unit ${hold.unit_no} will be unavailable until released. Affected bookings: ${impacted(hold).map(item => item.driver_name + " (" + item.date + ")").join(", ") || "None"}.`}
      </ConfirmationModal>}
      {selected && (
        <ConfirmationModal title={`Archive unit ${selected.unit_no}?`} confirmLabel="Archive unit" destructive confirmationText={selected.unit_no}
          onCancel={() => setSelected(null)} onConfirm={() => archive(selected)}>
          Existing records for this jeepney will be kept.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}
