import DocumentPreview from "./DocumentPreview";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserRound } from "lucide-react";
import { Field, JeepneySelect } from "./FleetOptions";
import { api } from "../api";
import { useAction } from "../hooks";
import { prepareDriverUploads } from "./prepareDriverUploads";

import PasswordInput from "./PasswordInput";

const imageTypes = "image/jpeg,image/png";
const documents = [
  { name: "license_photo", label: "Driver’s license photo" },
  { name: "national_id_photo", label: "National ID photo" },
];

export default function DriverForm({ driver, units, onRegister, ownProfile = false }) {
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
      if (onRegister) {
        await prepareDriverUploads(body);
        const invitation = new URLSearchParams(window.location.hash.slice(1)).get("invite");
        if (invitation) body.set("invitation", invitation);
        const session = await api("driver/register/", { method: "POST", body });
        onRegister(session);
        return;
      }
      if (ownProfile) await prepareDriverUploads(body);
      await api(ownProfile ? "driver/profile/" : driver ? "drivers/" + driver.id + "/" : "drivers/", {
        method: driver ? "PATCH" : "POST", body,
      });
      navigate(ownProfile ? "/driver" : "/drivers");
    }, onRegister ? "Driver account created." : "Driver profile saved.");
  }

  return (
    <form className="storyboard-form grouped-form" onSubmit={save}>
      {onRegister && <section className="form-section">
        <h2>Sign-in details</h2>
        <Field label="Username"><input placeholder="e.g. juan.delacruz" name="username" autoComplete="username" maxLength={150} required /></Field>
        <div className="form-grid">
          <Field label="Password"><PasswordInput name="password1" placeholder="Create a password (8+ characters)" autoComplete="new-password" minLength={8} required /></Field>
          <Field label="Confirm password"><PasswordInput name="password2" placeholder="Re-enter your password" autoComplete="new-password" required /></Field>
        </div>
      </section>}
      <section className="form-section" aria-labelledby="driver-details-heading">
        <h2 id="driver-details-heading">Driver details</h2>
        <div className="form-grid">
          <Field label="Full name"><input placeholder="e.g. Juan Dela Cruz" name="name" defaultValue={driver?.name} maxLength={120} required /></Field>
          <Field label="Contact number"><input placeholder="e.g. 0917 123 4567" name="contact" type="tel" defaultValue={driver?.contact} maxLength={40} required /></Field>
          <div className="form-grid-wide">
            <Field label="Address"><input placeholder="e.g. 10 Rizal Street, Mabalacat" name="address" defaultValue={driver?.address} maxLength={250} required /></Field>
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
          <Field label="License number"><input placeholder="e.g. N01-23-456789" name="license" defaultValue={driver?.license} maxLength={50} required /></Field>
          <Field label="License expiry"><input name="license_expiry" type="date" defaultValue={driver?.license_expiry} required /></Field>
        </div>
        <p className="page-note" id="driver-upload-help">Both photos are required. Use JPEG or PNG, up to 5 MB per photo.</p>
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
                  <DocumentPreview src={savedPhoto} title={label}>View saved {label.toLowerCase()}</DocumentPreview>
                )}
              </div>
            );
          })}
        </div>
      </section>
      {!onRegister && !ownProfile && <section className="form-section" aria-labelledby="driver-assignment-heading">
        <h2 id="driver-assignment-heading">Jeepney assignment</h2>
        <JeepneySelect units={units} defaultValue={driver?.jeepney} currentUnit={driver && {
          id: driver.jeepney, unit_no: driver.unit_no,
        }} />
      </section>}
      <div className="form-actions">
        <button className="btn btn-navy" disabled={action.busy}>{onRegister ? "Create driver account" : ownProfile ? "Save profile" : "Save driver"}</button>
        <Link className="btn btn-gray" to={onRegister ? "/" : ownProfile ? "/driver" : "/drivers"}>Cancel</Link>
      </div>
    </form>
  );
}
