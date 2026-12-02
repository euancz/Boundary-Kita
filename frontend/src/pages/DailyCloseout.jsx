import { useState } from "react";
import PageLayout from "../components/PageLayout";
import PaginatedList from "../components/PaginatedList";
import RecordsFeedback from "../components/RecordsFeedback";
import { Field } from "../components/FleetOptions";
import { pesos, todayInManila } from "../api";
import { useResource } from "../hooks";

export default function DailyCloseout() {
  const [day, setDay] = useState(todayInManila);
  const result = useResource("boundaries/closeout/?date=" + day);
  const rows = result.data?.date === day ? result.data.rows : null;
  const due = rows?.reduce((sum, row) => sum + Math.round(row.due * 100), 0) / 100;
  const paid = rows?.reduce((sum, row) => sum + Math.round(row.collected * 100), 0) / 100;

  function exportCsv() {
    const lines = [["Unit", "Driver", "Booking date", "Shift status", "Returned (Manila)", "Due (PHP)", "Collected (PHP)", "Remaining (PHP)"]];
    for (const row of rows) {
      lines.push([row.unit, row.driver, row.booking, row.state,
        row.returned ? new Date(row.returned).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) : "",
        Number(row.due).toFixed(2), Number(row.collected).toFixed(2), (row.due - row.collected).toFixed(2)]);
    }
    lines.push(["Total", "", "", "", "", due.toFixed(2), paid.toFixed(2), (due - paid).toFixed(2)]);
    function csvCell(value) {
      const text = String(value);
      const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    }
    const csv = lines.map(line => line.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `closeout-${day}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <PageLayout title="Daily closeout">
    <div className="toolbar"><Field label="Closeout date"><input type="date" value={day} max={todayInManila()}
      onChange={event => { if (event.target.value) setDay(event.target.value); }} /></Field>
      <button className="btn btn-gray" onClick={exportCsv} disabled={!rows || !!result.error}>Export CSV</button>
    </div>
    <RecordsFeedback resources={[result]} />
    {!rows && result.data && !result.error && <p role="status">Loading closeout...</p>}
    {rows && <>
      <div className="driver-metrics">
        <div className="overview-card featured-metric"><span>Remaining boundary</span><strong>{pesos(due - paid)}</strong></div>
        <div className="overview-card"><span>Collected against bookings</span><strong>{pesos(paid)}</strong></div>
        <div className="overview-card"><span>Still on road</span><strong>{rows.filter(row => row.state === "On road").length}</strong></div>
      </div>
      <div className="section-header"><h2>Shift reconciliation</h2><span>Total due {pesos(due)}</span></div>
      {!rows.length && <p className="empty-state">No shifts or boundaries for this date.</p>}
      <PaginatedList key={day} label="Closeout records" items={rows}>{row => <article className="record-card management-record" key={row.unit + row.booking}>
        <div><strong>Unit {row.unit} &middot; {row.driver}</strong><small>Booking {row.booking}</small>
          <small>{row.state}{row.returned && " at " + new Date(row.returned).toLocaleTimeString("en-PH", {timeZone:"Asia/Manila",hour:"numeric",minute:"2-digit"})}</small></div>
        <div><strong>{pesos(row.due - row.collected)} remaining</strong><small>Due {pesos(row.due)} &middot; Collected {pesos(row.collected)}</small></div>
      </article>}</PaginatedList>
    </>}
  </PageLayout>;
}
