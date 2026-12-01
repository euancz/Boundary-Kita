import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { UserRound } from "lucide-react";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { Field, JeepneySelect } from "../components/FleetOptions";
import { api } from "../api";
import { useAction, useResource } from "../hooks";

const imageTypes = "image/jpeg,image/png,image/webp";
const documents = [
  { name: "license_photo", label: "Driver’s license photo" },
  { name: "national_id_photo", label: "National ID photo" },
];

export default function AddDriver() {
  const { id } = useParams();
  const units = useResource("jeepneys/");
  const driver = useResource(id ? "drivers/" + id + "/" : null);
  const resources = id ? [units, driver] : [units];

  return (
    <PageLayout title={id ? "Edit Driver" : "Add Driver"}>
      <RecordsFeedback resources={resources} />
      {resources.every((resource) => resource.data) && (
        <DriverForm key={id} driver={driver.data} units={units.data} />
      )}
    </PageLayout>
  );
}

function DriverForm({ driver, units }) {
  const navigate = useNavigate();
  const [preview, setPreview] = useState("");
  const action = useAction();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function save(event) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    for (const name of ["photo", ...documents.map((document) => document.name)]) {
      if (!body.get(name).size) body.delete(name);
    }
    action.run(async () => {
      await api(driver ? "drivers/" + driver.id + "/" : "drivers/", {
        method: driver ? "PATCH" : "POST", body,
      });
      navigate("/drivers");
    });
  }

  return (
    <form className="storyboard-form grouped-form" onSubmit={save}>
      <section className="form-section" aria-labelledby="driver-details-heading">
        <h2 id="driver-details-heading">Driver details</h2>
        <div className="form-grid">
          <Field label="Full name"><input name="name" defaultValue={driver?.name} maxLength={120} required /></Field>
          <Field label="Contact number"><input name="contact" type="tel" defaultValue={driver?.contact} maxLength={40} required /></Field>
          <div className="form-grid-wide">
            <Field label="Address"><input name="address" defaultValue={driver?.address} maxLength={250} required /></Field>
          </div>
        </div>
        <div className="photo-upload">
          <div className="avatar avatar-large">
            {preview || driver?.photo_url ? (
              <img src={preview || driver.photo_url} alt="Driver profile" />
            ) : <UserRound size={28} aria-hidden="true" />}
          </div>
          <Field label="Profile photo (optional)">
            <input name="photo" type="file" accept={imageTypes}
              onChange={(event) => {
                const file = event.target.files[0];
                setPreview(file ? URL.createObjectURL(file) : "");
              }}
            />
          </Field>
        </div>
      </section>
      <section className="form-section" aria-labelledby="driver-documents-heading">
        <h2 id="driver-documents-heading">License and ID</h2>
        <div className="form-grid">
          <Field label="License number"><input name="license" defaultValue={driver?.license} maxLength={50} required /></Field>
          <Field label="License expiry"><input name="license_expiry" type="date" defaultValue={driver?.license_expiry} required /></Field>
        </div>
        <p className="page-note" id="driver-upload-help">Both photos are required. Use JPEG, PNG, or WebP, up to 5 MB per photo.</p>
        <div className="form-grid">
          {documents.map(({ name, label }) => {
            const savedPhoto = driver?.[`${name}_url`];
            return (
              <div className="driver-document-field" key={name}>
                <Field label={savedPhoto ? `Replace ${label.toLowerCase()}` : label}>
                  <input name={name} type="file" accept={imageTypes} required={!savedPhoto}
                    aria-describedby="driver-upload-help" />
                </Field>
                {savedPhoto && (
                  <a className="driver-document-link" href={savedPhoto} target="_blank" rel="noreferrer">View saved {label.toLowerCase()}</a>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <section className="form-section" aria-labelledby="driver-assignment-heading">
        <h2 id="driver-assignment-heading">Jeepney assignment</h2>
        <JeepneySelect units={units} defaultValue={driver?.jeepney} currentUnit={driver && {
          id: driver.jeepney, unit_no: driver.unit_no,
        }} />
      </section>
      <RecordsFeedback action={action} />
      <div className="form-actions">
        <button className="btn btn-navy" disabled={action.busy}>Save driver</button>
        <Link className="btn btn-gray" to="/drivers">Cancel</Link>
      </div>
    </form>
  );
}
