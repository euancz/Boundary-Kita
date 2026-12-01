import ConfirmationModal from "../components/ConfirmationModal";
import RecordActions from "../components/RecordActions";
import { useState } from "react";
import { Link } from "react-router-dom";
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
      <div className="toolbar">
        <input type="search" placeholder="Search drivers" aria-label="Search drivers"
          value={search} onChange={(event) => setSearch(event.target.value)} />
        <Link to="/drivers/add" className="btn btn-navy">+ Add Driver</Link>
      </div>
      <RecordsFeedback resources={[drivers]} action={action} />
      {invite && <div className="storyboard-form">
        <label htmlFor="driver-invite">Private sign-up link for {invite.name} · expires in 24 hours</label>
        <input id="driver-invite" readOnly value={invite.url} onFocus={event => event.target.select()} />
        <button className="btn btn-gray" onClick={() => setInvite(null)}>Close</button>
      </div>}
      {drivers.data && filtered.length === 0 && <p className="empty-state">{query ? "No matching drivers." : "No drivers registered."}</p>}
      {filtered.map((driver) => (
        <article className="record-card management-record" key={driver.id}>
          <DriverAvatar key={driver.photo_url || "no-photo"} driver={driver} />
          <div>
            <strong>{driver.name}</strong>
            <small>License {driver.license} · Expires {driver.license_expiry}</small>
            <small>{driver.unit_no ? "Unit " + driver.unit_no : "Unassigned"} · {driver.contact}</small>
            <small>{driver.address}</small>
            {!driver.license_photo_url && <small>Driver’s license photo missing</small>}
            {!driver.national_id_photo_url && <small>National ID photo missing</small>}
          </div>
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
      ))}
      {selected && (
        <ConfirmationModal title={`Archive ${selected.name}?`} confirmLabel="Archive driver" destructive
          onCancel={() => setSelected(null)} onConfirm={() => archive(selected)}>
          Existing records for this driver will be kept.
        </ConfirmationModal>
      )}
    </PageLayout>
  );
}
