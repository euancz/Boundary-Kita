import RecordActions from "../components/RecordActions";
import PaginatedList from "../components/PaginatedList";
import ConfirmationModal from "../components/ConfirmationModal";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { DriverSelect, Field, JeepneySelect } from "../components/FleetOptions";
import { api, pesos, todayInManila } from "../api";
import { useAction, useResource } from "../hooks";

export default function BoundaryRecords() {
  const records = useResource("boundaries/");
  const drivers = useResource("drivers/");
  const units = useResource("jeepneys/");
  const action = useAction();
  const [entry, setEntry] = useState(null);
  const [selected, setSelected] = useState(null);
  const [filters, setFilters] = useSearchParams();
  const status = filters.get("status");
  const [day, setDay] = useState(todayInManila);
  const [unit, setUnit] = useState("");
  const [adding, setAdding] = useState(false);
  const unitOptions = new Map((units.data || []).map((item) => [item.id, item.unit_no]));
  for (const record of records.data || []) unitOptions.set(record.jeepney, record.unit_no);
  const filtered = (records.data || []).filter((record) =>
    (!day || record.date === day) && (!unit || String(record.jeepney) === unit)
    && (status !== "paid" || record.paid_at) && (status !== "unpaid" || !record.paid_at)
  );
  const totals = filtered.reduce((sum, record) => {
    const collected = Math.round(record.collected * 100);
    sum.paid += collected;
    sum.unpaid += Math.round(record.amount * 100) - collected;
    return sum;
  }, { paid: 0, unpaid: 0 });

  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { ...Object.fromEntries(form), paid: form.has("paid") };
    action.run(async () => {
      await api("boundaries/", { method: "POST", body });
      setDay(body.date);
      setUnit(body.jeepney);
      setFilters({});
      setAdding(false);
      records.reload();
    }, "Boundary record saved.");
  }

  function pay({ record, body }) {
    setSelected(null);
    action.run(async () => {
      await api("boundaries/" + record.id + "/pay/", { method: "POST", body });
      setEntry(null);
      records.reload();
    }, "Payment recorded.");
  }

  return (
    <PageLayout title="Boundary Records">
      {records.data && (
        <div className="collection-summary">
          <div><span>Remaining boundary</span><strong>{pesos(totals.unpaid / 100)}</strong></div>
          <div><span>Collected</span><strong>{pesos(totals.paid / 100)}</strong></div>
        </div>
      )}
      <div className="toolbar">
        <Field label="Boundary date">
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </Field>
        <button type="button" className="btn btn-gray" onClick={() => setDay("")}>All dates</button>
        <Field label="Jeepney filter">
          <select value={unit} onChange={(event) => setUnit(event.target.value)}>
            <option value="">All units</option>
            {[...unitOptions].map(([id, unitNo]) => <option key={id} value={id}>Unit {unitNo}</option>)}
          </select>
        </Field>
        <Field label="Payment status">
          <select value={status === "paid" || status === "unpaid" ? status : ""}
            onChange={(event) => setFilters(event.target.value ? { status: event.target.value } : {})}>
            <option value="">All statuses</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
          </select>
        </Field>
        <button className="btn btn-navy" onClick={() => setAdding(true)}
          disabled={action.busy || !drivers.data?.length || !units.data?.length}>+ Add Boundary</button>
      </div>
      <RecordsFeedback resources={[records, drivers, units]} />
      {(drivers.data?.length === 0 || units.data?.length === 0) && (
        <p className="page-note">Register a driver and a jeepney to add a boundary.</p>
      )}
      {entry && <form key={entry.token} className="storyboard-form management-form" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const amount = (entry.correction ? "-" : "") + form.get("amount");
        setSelected({ record: entry.record, body: { amount, token: entry.token, reason: form.get("reason") || "" } });
      }}>
        <h2>{entry.correction ? "Correct collection" : "Record payment"} &middot; Unit {entry.record.unit_no}</h2>
        <Field label="Amount (PHP)"><input autoFocus placeholder="e.g. 250.00" type="number" step=".01" min=".01" required name="amount"
          max={entry.correction ? entry.record.collected : (entry.record.amount - entry.record.collected).toFixed(2)}
          defaultValue={entry.correction ? "" : (entry.record.amount - entry.record.collected).toFixed(2)} /></Field>
        {entry.correction && <Field label="Reason for reducing the collection"><input placeholder="e.g. A receipt was counted twice" name="reason" required maxLength={250} /></Field>}
        <div className="form-actions"><button className="btn btn-navy" disabled={action.busy}>Review</button>
          <button className="btn btn-gray" type="button" onClick={() => setEntry(null)}>Cancel</button></div>
      </form>}
      {adding && (
        <form className="storyboard-form management-form" onSubmit={save}>
          <h3>Add Boundary</h3>
          <JeepneySelect units={units.data} defaultValue={unit} required />
          <DriverSelect drivers={drivers.data} />
          <Field label="Boundary date"><input name="date" type="date" defaultValue={day || todayInManila()} required /></Field>
          <Field label="Amount (PHP)"><input placeholder="e.g. 500.00" name="amount" type="number" min="0.01" max="99999999.99" step="0.01" required /></Field>
          <label className="check-field"><input name="paid" type="checkbox" /> Payment received</label>
          <div className="form-actions">
            <button className="btn btn-navy" disabled={action.busy}>Save boundary</button>
            <button className="btn btn-gray" type="button" onClick={() => setAdding(false)} disabled={action.busy}>Cancel</button>
          </div>
        </form>
      )}
      {records.data && filtered.length === 0 && <p className="empty-state">No boundary records match these filters.</p>}
      <PaginatedList key={JSON.stringify([day, unit, status])} items={filtered || []} label="Boundary records">{record => (
        <article className="record-card management-record" key={record.id}>
          <div>
            <strong>Unit {record.unit_no} Â· {record.driver_name}</strong>
            <small>{record.date} Â· {pesos(record.amount)}</small>
            <small>Collected {pesos(record.collected)} &middot; Remaining {pesos(record.amount - record.collected)}</small>
            {record.payments.length > 0 && <details><summary>Payment history</summary>
              {record.payments.map(payment => <p key={payment.id}>{pesos(payment.amount)} &middot; {new Date(payment.recorded_at).toLocaleString("en-PH", {timeZone:"Asia/Manila"})} {payment.reason}</p>)}
            </details>}
          </div>
          <div className="record-actions">
            <span className={"status-label " + (record.paid_at ? "status-paid" : "status-unpaid")}>
              {record.paid_at ? "Paid" : Number(record.collected) ? "Partially paid" : "Unpaid"}
            </span>
            {!record.paid_at && <button className="btn btn-navy" disabled={action.busy}
              onClick={() => setEntry({ record, token: crypto.randomUUID() })}>Record payment</button>}
            {Number(record.collected) > 0 && <RecordActions label={`boundary for ${record.unit_no}`}>
              {Number(record.collected) > 0 && <button className="btn btn-gray" disabled={action.busy}
                onClick={() => setEntry({ record, correction: true, token: crypto.randomUUID() })}>Correct collection</button>}
            </RecordActions>}
          </div>
        </article>
      )}</PaginatedList>
      {selected && (
        <ConfirmationModal title={entry?.correction ? "Reduce this collection?" : "Record payment?"} confirmLabel="Confirm"
          onCancel={() => setSelected(null)} onConfirm={() => pay(selected)}>
          Unit {selected.record.unit_no} &middot; {pesos(selected.record.amount - selected.record.collected)} outstanding
          {entry?.correction ? " plus " : " minus "}{pesos(Math.abs(selected.body.amount))} {entry?.correction ? "correction" : "payment"}
          {" = "}<strong>{pesos((Math.round(selected.record.amount * 100) - Math.round(selected.record.collected * 100)
            - Math.round(Number(selected.body.amount) * 100)) / 100)} remaining</strong>.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}
