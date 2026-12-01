import { useState } from "react";
import { Link } from "react-router-dom";
import Brand from "../components/Brand";
import ThemeToggle from "../components/ThemeToggle";
import DriverForm from "../components/DriverForm";
import { Field, JeepneySelect } from "../components/FleetOptions";
import RecordsFeedback from "../components/RecordsFeedback";
import { api, pesos, todayInManila } from "../api";
import { useAction, useResource } from "../hooks";

export default function DriverPortal({ onRegister, signOut }) {
  const portal = useResource(onRegister ? null : "driver/portal/");
  const action = useAction();
  const [showRequest, setShowRequest] = useState(false);
  const data = portal.data;

  function borrow(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    action.run(async () => {
      await api("driver/portal/", { method: "POST", body });
      setShowRequest(false);
      portal.reload();
    }, "Request sent to your operator.");
  }

  return <main className="driver-workspace">
    <header className="login-brand"><Brand /><div className="topbar-tools"><ThemeToggle />
      {onRegister ? <Link className="btn btn-gray" to="/">Sign in</Link> :
        <button className="btn btn-gray" disabled={action.busy} onClick={() => action.run(signOut)}>Log out</button>}
    </div></header>
    <h1>{onRegister ? "Driver registration" : "Driver portal"}</h1>
    {onRegister ? <DriverForm onRegister={onRegister} /> : <>
      <RecordsFeedback resources={[portal]} action={action} />
      {data && <>
        <section className="operations-panel driver-section">
          <h2>Remaining boundary balance</h2>
          <p className="driver-balance">{pesos(data.balance)}</p>
          {data.unpaid.length === 0 ? <p className="page-note">No unpaid boundary records.</p> :
            data.unpaid.map(record => <div className="driver-line" key={record.id}>
              <span>Unit {record.jeepney__unit_no} · {record.date}</span><strong>{pesos(record.amount)}</strong>
            </div>)}
        </section>
        <section className="operations-panel driver-section">
          <div className="section-header"><h2>My borrow requests</h2>
            {!showRequest && data.units.length > 0 && <button className="btn btn-navy" onClick={() => setShowRequest(true)}>Request a jeepney</button>}
          </div>
          {data.units.length === 0 && <p className="page-note">No active jeepneys are available to request.</p>}
          {showRequest && <form className="form-section" onSubmit={borrow}>
            <JeepneySelect units={data.units} required />
            <Field label="Borrow date"><input type="date" name="date" min={todayInManila()} defaultValue={todayInManila()} required /></Field>
            <Field label="Reason"><textarea name="reason" maxLength={500} required /></Field>
            <div className="form-actions"><button className="btn btn-navy" disabled={action.busy}>Send request</button>
              <button className="btn btn-gray" type="button" disabled={action.busy} onClick={() => setShowRequest(false)}>Cancel</button></div>
          </form>}
          {data.requests.length === 0 && <p className="page-note">No borrow requests yet.</p>}
          {data.requests.map(request => <div className="driver-line" key={request.id}>
            <div><strong>Unit {request.unit_no}</strong><p>{request.date} · {request.reason}</p></div>
            <span className="status-label status-neutral unit-status">{request.status}</span>
          </div>)}
        </section>
      </>}
    </>}
  </main>;
}
