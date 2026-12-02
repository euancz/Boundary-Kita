import ConfirmationModal from "../components/ConfirmationModal";
import PaginatedList from "../components/PaginatedList";
import RecordActions from "../components/RecordActions";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { DriverSelect, Field, JeepneySelect } from "../components/FleetOptions";
import { api, todayInManila } from "../api";
import { useAction, useResource } from "../hooks";

const statusLabels = { pending: "Pending", approved: "Approved", declined: "Declined", reserved: "Reserved", "on road": "On road", overdue: "Overdue", returned: "Returned", missed: "Missed", stale: "Stale GPS" };
const statusClasses = { pending: "status-unpaid", approved: "status-paid", declined: "status-neutral" };

export default function BorrowRequests() {

  const drivers = useResource("drivers/");
  const units = useResource("jeepneys/");
  const action = useAction();
  const [filters, setFilters] = useSearchParams();
  const status = filters.get("status") ?? "pending";
  const statusFilter = Object.hasOwn(statusLabels, status) ? status : "";
  const requests = useResource("requests/");
  const [decision, setDecision] = useState(null);
  const [adding, setAdding] = useState(false);
  const visibleRequests = requests.data?.filter((request) => !statusFilter || (statusFilter === "stale" && request.stale_gps) || request.status === statusFilter || request.shift_state === statusFilter);

  visibleRequests?.sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));

  function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    action.run(async () => {
      await api("requests/", { method: "POST", body });
      if (statusFilter && statusFilter !== "pending") setFilters({ status: "pending" });
      setAdding(false);
      requests.reload();
    }, "Borrow request saved.");
  }

  function decide(request, status) {
    action.run(async () => {
      try {
        await api("requests/" + request.id + "/decision/", { method: "POST", body: { status } });
      } finally {
        requests.reload();
      }
    }, status === "approved" ? "Request approved." : "Request declined.");
  }

  return (
    <PageLayout title="Borrow Requests">
      <div className="toolbar">
        <Field label="Request status">
          <select value={statusFilter} onChange={(event) => setFilters({ status: event.target.value || "all" })}>
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </Field>
        <button className="btn btn-navy" onClick={() => setAdding(true)}
          disabled={action.busy || !drivers.data?.length || !units.data?.length}>+ New Request</button>
      </div>
      <RecordsFeedback resources={[requests, drivers, units]} />
      {(drivers.data?.length === 0 || units.data?.length === 0) && (
        <p className="page-note">Register a driver and a jeepney to add a request.</p>
      )}
      {adding && (
        <form className="storyboard-form management-form" onSubmit={save}>
          <h3>New Borrow Request</h3>
          <DriverSelect drivers={drivers.data} />
          <JeepneySelect units={units.data} required />
          <Field label="Requested date"><input name="date" type="date" defaultValue={todayInManila()} required /></Field>
          <Field label="Reason"><textarea placeholder="e.g. Morning shift on the Xevera to Astro route" name="reason" rows={3} maxLength={500} required /></Field>
          <div className="form-actions">
            <button className="btn btn-navy" disabled={action.busy}>Save request</button>
            <button className="btn btn-gray" type="button" onClick={() => setAdding(false)} disabled={action.busy}>Cancel</button>
          </div>
        </form>
      )}
      {visibleRequests?.length === 0 && (
        <p className="empty-state">{statusFilter === "pending" ? "All caught up. No requests are waiting for a decision." : statusFilter ? "No requests match this status." : "No borrow requests yet."}</p>
      )}
      <PaginatedList key={statusFilter} items={visibleRequests || []} label="Borrow requests">{request => (
        <article className="record-card management-record" key={request.id}>
          <div>
            <strong>{request.driver_name}</strong>
            <small>Unit {request.unit_no} · {request.date}</small>
            <small>{request.reason}</small>
            {request.stale_gps && <Link className="panel-link" to={`/tracking?unit=${request.jeepney}`}>View last known position</Link>}
          </div>
          <div className="record-actions">
            <span className={"status-label " + statusClasses[request.status]}>{statusLabels[request.shift_state]}</span>
            {request.status === "pending" && (
              <RecordActions label={`request from ${request.driver_name} for unit ${request.unit_no} on ${request.date}`}>
                <button className="btn btn-gray" disabled={action.busy}
                  onClick={() => setDecision({ request, status: "approved" })}>Approve</button>
                <button className="btn btn-red" disabled={action.busy}
                  onClick={() => setDecision({ request, status: "declined" })}>Decline</button>
              </RecordActions>
            )}
          </div>
        </article>
      )}</PaginatedList>
      {decision && <ConfirmationModal title={decision.status === "approved" ? "Approve this booking?" : "Decline this booking?"}
        confirmLabel={decision.status === "approved" ? "Approve" : "Decline"} destructive={decision.status === "declined"}
        onCancel={() => setDecision(null)} onConfirm={() => { setDecision(null); decide(decision.request, decision.status); }}>
        {decision.request.driver_name} requested unit {decision.request.unit_no} for {decision.request.date}.
        {decision.status === "approved" && " Approval applies the unit's daily boundary."}
      </ConfirmationModal>}
    </PageLayout>
  );
}
