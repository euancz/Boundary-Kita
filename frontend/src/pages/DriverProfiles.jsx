import PaginatedList from "../components/PaginatedList";
import ConfirmationModal from "../components/ConfirmationModal";
import RecordActions from "../components/RecordActions";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Search } from "lucide-react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { api } from "../api";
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

function DriverSummary({ driver }) {
  const missing = [
    !driver.license_photo_url && "license photo",
    !driver.national_id_photo_url && "national ID photo",
  ].filter(Boolean);

  return <div className="driver-summary">
    <strong>{driver.name}</strong>
    <small>{driver.unit_no ? `Assigned to unit ${driver.unit_no}` : "No assigned jeepney"}</small>
    {missing.length > 0 && <span className="status-label status-unpaid">Missing {missing.join(" and ")}</span>}
    <details>
      <summary><ChevronRight size={16} aria-hidden="true" />Driver details</summary>
      <dl>
        <dt>License</dt><dd>{driver.license}</dd>
        <dt>Expires</dt><dd>{driver.license_expiry}</dd>
        <dt>Contact</dt><dd>{driver.contact}</dd>
        <dt>Address</dt><dd>{driver.address}</dd>
      </dl>
    </details>
  </div>;
}

export default function DriverProfiles() {
  const [search, setSearch] = useState("");
  const [invite, setInvite] = useState(null);
  const drivers = useResource("drivers/");
  const action = useAction();
  const [selected, setSelected] = useState(null);
  const query = search.trim().toLowerCase();
  const filtered = (drivers.data || []).filter((driver) =>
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
        <Link to="/drivers/add" className="btn btn-navy">+ Add Driver</Link>
      </div>
      <RecordsFeedback resources={[drivers]} action={action} />
      {invite && <div className="storyboard-form">
        <label htmlFor="driver-invite">Private sign-up link for {invite.name} · expires in 24 hours</label>
        <input id="driver-invite" readOnly value={invite.url} onFocus={event => event.target.select()} />
        <button className="btn btn-gray" onClick={() => setInvite(null)}>Close</button>
      </div>}
      {drivers.data && filtered.length === 0 && <p className="empty-state">{query ? "No matching drivers." : "No drivers registered."}</p>}
      <PaginatedList key={query} items={filtered || []} label="Drivers">{driver => (
        <article className="record-card management-record" key={driver.id}>
          <DriverAvatar key={driver.photo_url || "no-photo"} driver={driver} />
          <DriverSummary driver={driver} />
          <div className="record-actions">
            <RecordActions label={driver.name}>
              <Link className="btn btn-gray" to={"/drivers/" + driver.id + "/edit"}>Edit</Link>
              {driver.license_photo_url && <a className="btn btn-gray" href={driver.license_photo_url} target="_blank" rel="noreferrer">View driver’s license</a>}
              {driver.national_id_photo_url && <a className="btn btn-gray" href={driver.national_id_photo_url} target="_blank" rel="noreferrer">View national ID</a>}
              <button className="btn btn-gray" disabled={action.busy} onClick={() => action.run(async () => {
                const result = await api("drivers/" + driver.id + "/invitation/", { method: "POST" });
                setInvite({ name: driver.name, url: window.location.origin + "/register#invite=" + encodeURIComponent(result.invitation) });
              })}>Invite driver</button>
              <button className="btn btn-red" disabled={action.busy} onClick={() => setSelected(driver)}>Archive</button>
            </RecordActions>
          </div>
        </article>
      )}</PaginatedList>
      {selected && (
        <ConfirmationModal title={`Archive ${selected.name}?`} confirmLabel="Archive driver" destructive
          onCancel={() => setSelected(null)} onConfirm={() => archive(selected)}>
          Existing records for this driver will be kept.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}
