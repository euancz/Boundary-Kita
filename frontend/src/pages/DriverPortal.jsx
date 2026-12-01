import { directedRoute } from "../components/routeDirections";
import ConfirmationModal from "../components/ConfirmationModal";
import PaginatedList from "../components/PaginatedList";
import { useState } from "react";
import { Link } from "react-router-dom";
import Brand from "../components/Brand";
import ThemeToggle from "../components/ThemeToggle";
import DriverForm from "../components/DriverForm";
import PageLayout from "../components/PageLayout";
import { Field } from "../components/FleetOptions";
import RecordsFeedback from "../components/RecordsFeedback";
import { api, pesos, todayInManila } from "../api";
import { useAction, useResource } from "../hooks";

export default function DriverPortal({ onRegister, view = "dashboard" }) {
  const [day, setDay] = useState(todayInManila);
  const portal = useResource(onRegister ? null : view === "borrow" ? "driver/portal/?date=" + day : "driver/portal/");
  const action = useAction();
  const [selected, setSelected] = useState(null);
  const data = portal.data;
  const current = data?.active_shift;
  const [shift, setShift] = useState(null);

  function updateShift() {
    const { request, operation } = shift;
    setShift(null);
    action.run(async () => {
      try {
        await api(`driver/shifts/${request.id}/`, { method: "POST", body: { action: operation } });
      } finally {
        portal.reload();
      }
    }, operation === "start" ? "Jeepney checked out." : "Jeepney returned.");
  }

  function borrow(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    action.run(async () => {
      await api("driver/portal/", { method: "POST", body });
      setSelected(null);
      portal.reload();
    }, "Request sent to your operator.");
  }

  if (onRegister) return <main className="driver-workspace">
    <header className="login-brand"><Brand /><div className="topbar-tools"><ThemeToggle />
      <Link className="btn btn-gray" to="/">Sign in</Link>
    </div></header>
    <h1>Driver registration</h1>
    <DriverForm onRegister={onRegister} />
  </main>;

  const title = view === "borrow" ? "Available jeepneys" : view === "balance" ? "Boundary balance" : "Driver dashboard";
  return <PageLayout title={title}>
      <RecordsFeedback resources={[portal]} action={action} />
      {data && <>
        {view === "dashboard" && current && <section className="operations-panel shift-panel">
          <div className="section-header"><h2>Current shift</h2><span className="status-label status-neutral">{current.shift_state}</span></div>
          <strong className="shift-unit">Unit {current.unit_no}</strong>
          <p>{current.route ? directedRoute({ name: current.route }, current.leg === "return").name : "No assigned route"}
            {current.route && !current.leg && " (direction unconfirmed)"}</p>
          <p>Daily boundary <strong>{pesos(current.boundary)}</strong></p>
          <div className="form-actions"><Link className="btn btn-navy" to={`/driver/map?unit=${current.jeepney}`}>Open map</Link>
            <button className="btn btn-gray" disabled={action.busy} onClick={() => setShift({ request: current, operation: "return" })}>Return jeepney</button></div>
        </section>}
        {view === "dashboard" && <section aria-label="Driver overview">
          <div className="section-header"><h2>Daily summary</h2><Link className="panel-link" to="/driver/map">Open GPS map →</Link></div>
          <div className="driver-metrics">
            <Link className="overview-card featured-metric" to="/driver/boundaries"><span>Remaining balance</span><strong>{pesos(data.balance)}</strong></Link>
            <Link className="overview-card" to="/driver/jeepneys"><span>Available today</span><strong>{data.units.length}</strong></Link>
            <Link className="overview-card" to="/driver/jeepneys"><span>Pending requests</span><strong>{data.requests.filter(item => item.status === "pending").length}</strong></Link>
          </div>
        </section>}
        {view === "balance" && <section className="operations-panel driver-section">
          <h2>Remaining boundary balance</h2>
          <p className="driver-balance">{pesos(data.balance)}</p>
          {data.unpaid.length === 0 ? <p className="page-note">No unpaid boundary records.</p> :
            <PaginatedList items={data.unpaid} label="Unpaid boundaries">{record => <div className="driver-line" key={record.id}>
              <span>Unit {record.jeepney__unit_no} · {record.date}</span><strong>{pesos(record.amount - record.collected)}</strong>
            </div>}</PaginatedList>}
        </section>}
        {view === "balance" && <section className="operations-panel driver-section">
          <h2>Payment history</h2>
          {!data.payments.length && <p className="page-note">No payments recorded yet.</p>}
          <PaginatedList items={data.payments} label="Payment history">{record => <div className="driver-line" key={record.id}>
            <div><strong>Unit {record.jeepney__unit_no}</strong><p>Booking date {record.date}</p>
              {record.reason && <p>{record.reason}</p>}
              <p>{Number(record.amount) < 0 ? "Correction" : "Payment"} {new Date(record.paid_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}</p></div>
            <strong>{pesos(record.amount)}</strong>
          </div>}</PaginatedList>
        </section>}
        {view === "borrow" && <section className="operations-panel driver-section">
          <Field label="Borrow date"><input type="date" value={day} min={todayInManila()}
            onChange={event => { if (event.target.value) { setDay(event.target.value); setSelected(null); } }} /></Field>
          {data.date !== day ? <p role="status">Checking availability?</p> : <>
            {data.units.length === 0 && <p className="page-note">No jeepneys available for this date.</p>}
            <PaginatedList key={day} items={data.units} label="Available jeepneys">{unit => <div className="driver-line" key={unit.id}>
              <div><strong>Unit {unit.unit_no}</strong><p>{unit.plate_no}</p>
                <p>Daily boundary: {unit.daily_boundary == null ? "Not set" : pesos(unit.daily_boundary)}</p></div>
              <button className="btn btn-gray" disabled={action.busy} onClick={() => setSelected(unit)}>Request</button>
            </div>}</PaginatedList>
            {selected && <form key={selected.id} className="form-section" onSubmit={borrow}>
              <h2>Request unit {selected.unit_no}</h2>
              <input name="jeepney" type="hidden" value={selected.id} /><input name="date" type="hidden" value={day} />
              <Field label="Reason"><textarea name="reason" maxLength={500} required /></Field>
              <div className="form-actions"><button className="btn btn-navy" disabled={action.busy}>Send request</button>
                <button className="btn btn-gray" type="button" disabled={action.busy} onClick={() => setSelected(null)}>Cancel</button></div>
            </form>}
          </>}
        </section>}
        {view !== "balance" && <section className="operations-panel driver-section">
          <h2>My borrow requests</h2>
          {data.requests.length === 0 && <p className="page-note">No borrow requests yet.</p>}
          <PaginatedList items={data.requests} label="My borrow requests">{request => <div className="driver-line" key={request.id}>
            <div><strong>Unit {request.unit_no}</strong><p>{request.date} · {request.reason}</p></div>
            <span className="status-label status-neutral unit-status">{request.shift_state}</span>
            {request.shift_state === "reserved" && request.date === todayInManila() &&
              <button className="btn btn-navy" disabled={action.busy} onClick={() => setShift({ request, operation: "start" })}>Check out</button>}
            {(view !== "dashboard" || current?.id !== request.id) && ["on road", "overdue"].includes(request.shift_state) &&
              <button className="btn btn-gray" disabled={action.busy} onClick={() => setShift({ request, operation: "return" })}>Return jeepney</button>}
          </div>}</PaginatedList>
        </section>}
      </>}
      {shift && <ConfirmationModal title={shift.operation === "start" ? "Check out jeepney?" : "Return jeepney?"}
        confirmLabel={shift.operation === "start" ? "Check out" : "Return jeepney"} onCancel={() => setShift(null)} onConfirm={updateShift}>
        {shift.operation === "start" ? "Start" : "End"} your shift with unit {shift.request.unit_no}.
      </ConfirmationModal>}
  </PageLayout>;
}
