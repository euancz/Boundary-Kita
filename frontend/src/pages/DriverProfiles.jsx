import DocumentPreview from "../components/DocumentPreview";
import PaginatedList from "../components/PaginatedList";
import ConfirmationModal from "../components/ConfirmationModal";
import RecordActions from "../components/RecordActions";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Search } from "lucide-react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { api, todayInManila } from "../api";
import { useAction, useResource } from "../hooks";

function DriverAvatar({ driver }) {
  const [failed, setFailed] = useState(false);
  const initials = driver.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return <div className="avatar driver-avatar">
    {driver.photo_url && !failed
      ? <img src={driver.photo_url} alt="" onError={() => setFailed(true)} />
      : <span title={failed ? "Profile photo could not load" : "No profile photo"}>{initials}</span>}
  </div>;
}

function DriverSummary({ driver, days }) {
  const missing = [
    !driver.license_photo_url && "license photo",
    !driver.national_id_photo_url && "national ID photo",
  ].filter(Boolean);

  return <div className="driver-summary">
    <strong>{driver.name}</strong>
    <small>{driver.unit_no ? `Assigned to unit ${driver.unit_no}` : "No assigned jeepney"}</small>
    {days <= 30 && <small className="status-label status-unpaid">{days < 0 ? "License expired" :
      days === 0 ? "License expires today" : `License expires in ${days} day${days === 1 ? "" : "s"}`}</small>}
    {missing.length > 0 && <span className="status-label status-unpaid">Missing {missing.join(" and ")}</span>}
    <details>
      <summary><ChevronRight size={16} aria-hidden="true" />Driver details</summary>
      <dl>
        <dt>License</dt><dd>{driver.license}</dd>
        <dt>Expires</dt><dd>{driver.license_expiry}</dd>
        <dt>Contact</dt><dd>{driver.contact}</dd>
        <dt>Address</dt><dd>{driver.address}</dd>
      </dl>
      {(driver.license_photo_url || driver.national_id_photo_url) && <div className="driver-document-links">
          {driver.license_photo_url && <DocumentPreview src={driver.license_photo_url} title={`Driver’s license - ${driver.name}`}>Driver’s license</DocumentPreview>}
          {driver.national_id_photo_url && <DocumentPreview src={driver.national_id_photo_url} title={`National ID - ${driver.name}`}>National ID</DocumentPreview>}
      </div>}
    </details>
  </div>;
}

export default function DriverProfiles() {
  const [search, setSearch] = useState("");
  const [expiry, setExpiry] = useState("");
  const today = Date.parse(todayInManila());
  const drivers = useResource("drivers/");
  const action = useAction();
  const [selected, setSelected] = useState(null);
  const query = search.trim().toLowerCase();
  function daysLeft(driver) {
    return (Date.parse(driver.license_expiry) - today) / 86400000;
  }
  const filtered = (drivers.data || []).filter((driver) =>
    (!expiry || (expiry === "expired" ? daysLeft(driver) < 0 : daysLeft(driver) >= 0 && daysLeft(driver) <= 30)) &&
    [driver.name, driver.license, driver.unit_no].some((value) => value?.toLowerCase().includes(query))
  );

  function archive(driver) {
    setSelected(null);
    action.run(async () => {
      await api("drivers/" + driver.id + "/", { method: "DELETE" });
      drivers.reload();
    }, "Driver archived.");
  }

  return (
    <PageLayout title="Driver Profiles">
      <div className="toolbar driver-list-toolbar">
        <div className="driver-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" placeholder="Search drivers" aria-label="Search drivers" list="driver-suggestions"
            autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />
          <datalist id="driver-suggestions">
            {query && [...new Set(filtered.flatMap(driver => [driver.name, driver.license, driver.unit_no])
              .filter(value => value?.toLowerCase().includes(query)))].slice(0, 5)
              .map(value => <option key={value} value={value} />)}
          </datalist>
        </div>
        <label className="form-field">License expiry
          <select value={expiry} onChange={event => setExpiry(event.target.value)}>
            <option value="">All licenses</option><option value="soon">Expiring within 30 days</option>
            <option value="expired">Expired</option>
          </select>
        </label>
        <Link to="/drivers/add" className="btn btn-navy">+ Add Driver</Link>
      </div>
      <RecordsFeedback resources={[drivers]} />
      {drivers.data && filtered.length === 0 && <p className="empty-state">{query || expiry ? "No matching drivers." : "No drivers registered."}</p>}
      <PaginatedList key={JSON.stringify([query, expiry])} items={filtered || []} label="Drivers">{driver => (
        <article className="record-card management-record" key={driver.id}>
          <DriverAvatar key={driver.photo_url || "no-photo"} driver={driver} />
          <DriverSummary driver={driver} days={daysLeft(driver)} />
          <div className="record-actions">
            <RecordActions label={driver.name}>
              <Link className="btn btn-gray" to={"/drivers/" + driver.id + "/edit"}>Edit</Link>
              <button className="btn btn-red" disabled={action.busy} onClick={() => setSelected(driver)}>Archive</button>
            </RecordActions>
          </div>
        </article>
      )}</PaginatedList>
      {selected && (
        <ConfirmationModal title={`Archive ${selected.name}?`} confirmLabel="Archive driver" destructive confirmationText={selected.name}
          onCancel={() => setSelected(null)} onConfirm={() => archive(selected)}>
          Existing records for this driver will be kept.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}
