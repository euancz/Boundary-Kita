import PasswordInput from "../components/PasswordInput";
import { Field } from "../components/FleetOptions";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import LoginLayout, { LoginLoading } from "../components/LoginLayout";
import { api } from "../api";
import { useAction } from "../hooks";

const departureDuration = 1050;
const loadingDuration = 800;

export default function Login({ onLogin }) {
  const [transition, setTransition] = useState(null);
  const action = useAction();
  const departing = transition?.phase === "departure";

  useEffect(() => {
    if (!transition) return;
    const timeout = window.setTimeout(() => {
      if (departing) setTransition({ ...transition, phase: "loading" });
      else onLogin(transition.session);
    }, departing ? departureDuration : loadingDuration);
    return () => window.clearTimeout(timeout);
  }, [transition, departing, onLogin]);

  function handleLogin(event) {
    event.preventDefault();
    if (action.busy || transition) return;
    const fields = new FormData(event.currentTarget);
    const username = fields.get("username").trim();
    const password = fields.get("password");
    if (!username || !password) return;

    action.run(async () => {
      const session = await api("session/login/", { method: "POST", body: { username, password } });
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTransition({ session, phase: reducedMotion ? "loading" : "departure" });
    });
  }

  if (transition?.phase === "loading") return <LoginLoading />;

  return (
    <LoginLayout departureDuration={departing ? departureDuration : undefined}>
      <div className="login-heading">
        <h1>Sign in</h1>
      </div>
      <form className="login-form" onSubmit={handleLogin}>
        <Field label="Username"><input name="username" autoComplete="username" placeholder="e.g. juan.delacruz"
          autoCapitalize="none" spellCheck={false} required disabled={departing} /></Field>
        <Field label="Password"><PasswordInput name="password" autoComplete="current-password"
          placeholder="Enter your password" required disabled={departing} /></Field>
        {action.error && <p className="operation-error" role="alert">{action.error}</p>}
        <button className="btn btn-navy login-submit" type="submit" disabled={action.busy || departing}>
          {departing && <Check size={17} aria-hidden="true" />}
          {departing ? "Signed in" : action.busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="login-register">Don’t have an account? <Link to="/register">Register</Link></p>
    </LoginLayout>
  );
}
