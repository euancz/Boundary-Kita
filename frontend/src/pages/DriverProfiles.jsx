import RecordActions from "../components/RecordActions";
import { useState } from "react";
import { Link } from "react-router-dom";
import { UserRound } from "lucide-react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { api } from "../api";
import { useAction, useResource } from "../hooks";

export default function DriverProfiles() {
  const [search, setSearch] = useState("");
  const [invite, setInvite] = useState(null);
  const drivers = useResource("drivers/");
  const action = useAction();
  const query = search.trim().toLowerCase();
  const filtered = (drivers.data || []).filter((driver) =>
    [driver.name, driver.license, driver.unit_no].some((value) => value?.toLowerCase().includes(query))
  );

  function archive(driver) {
    if (!window.confirm("Archive " + driver.name + "? Existing records will be kept.")) return;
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
          <div className="avatar">
            {driver.photo_url ? <img src={driver.photo_url} alt="" /> : <UserRound aria-hidden="true" />}
          </div>
          <div>
            <strong>{driver.name}</strong>
            <small>License {driver.license} · Expires {driver.license_expiry}</small>
            <small>{driver.unit_no ? "Unit " + driver.unit_no : "Unassigned"} · {driver.contact}</small>
            <small>{driver.address}</small>
            <div className="driver-document-links">
              {driver.license_photo_url ? (
                <a className="driver-document-link" href={driver.license_photo_url} target="_blank" rel="noreferrer">View driver’s license</a>
              ) : <span>Driver’s license photo missing</span>}
              {driver.national_id_photo_url ? (
                <a className="driver-document-link" href={driver.national_id_photo_url} target="_blank" rel="noreferrer">View national ID</a>
              ) : <span>National ID photo missing</span>}
            </div>
          </div>
          <div className="record-actions">
            <RecordActions label={driver.name}>
              <Link className="btn btn-gray" to={"/drivers/" + driver.id + "/edit"}>Edit</Link>
              <button className="btn btn-gray" disabled={action.busy} onClick={() => action.run(async () => {
                const result = await api("drivers/" + driver.id + "/invitation/", { method: "POST" });
                setInvite({ name: driver.name, url: window.location.origin + "/register#invite=" + encodeURIComponent(result.invitation) });
              })}>Invite driver</button>
              <button className="btn btn-red" disabled={action.busy} onClick={() => archive(driver)}>Archive</button>
            </RecordActions>
          </div>
        </article>
      ))}
    </PageLayout>
  );
}
