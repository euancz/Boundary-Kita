import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import DriverForm from "../components/DriverForm";
import { Field } from "../components/FleetOptions";
import PageLayout from "../components/PageLayout";
import RecordsFeedback from "../components/RecordsFeedback";
import { useAction, useResource } from "../hooks";

export default function MyProfile({ driver = false }) {
  const path = driver ? "driver/profile/" : "operator/profile/";
  const profile = useResource(path);
  const action = useAction();
  const navigate = useNavigate();

  function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    action.run(async () => {
      await api(path, { method: "PATCH", body });
      navigate("/dashboard");
    }, "Profile saved.");
  }

  return <PageLayout title="My profile">
    <RecordsFeedback resources={[profile]} layout="form" />
    {profile.data && (driver ? <DriverForm driver={profile.data} ownProfile /> :
      <form className="storyboard-form grouped-form" onSubmit={save}>
        <section className="form-section">
          <h2>Account details</h2>
          <Field label="Username"><input value={profile.data.username} readOnly /></Field>
          <Field label="First name"><input name="first_name" autoComplete="given-name" maxLength={150} placeholder="e.g. Juan" defaultValue={profile.data.first_name} /></Field>
          <Field label="Last name"><input name="last_name" autoComplete="family-name" maxLength={150} placeholder="e.g. Santos" defaultValue={profile.data.last_name} /></Field>
          <Field label="Email"><input name="email" type="email" autoComplete="email" maxLength={254} placeholder="name@example.com" defaultValue={profile.data.email} /></Field>
        </section>
        <div className="form-actions"><button className="btn btn-navy" disabled={action.busy}>Save profile</button>
          <Link className="btn btn-gray" to="/dashboard">Cancel</Link></div>
      </form>)}
  </PageLayout>;
}
