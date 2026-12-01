import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import LoginLayout, { LoginLoading } from "../components/LoginLayout";
import { api } from "../api";
import { useAction } from "../hooks";

const departureDuration = 1050;
const loadingDuration = 800;

export default function Login({ onLogin }) {
  const [showPassword, setShowPassword] = useState(false);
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
        <div className="form-field">
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username"
            autoCapitalize="none" spellCheck={false} required disabled={departing} />
        </div>
        <div className="form-field">
          <label htmlFor="password">Password</label>
          <div className="password-field">
            <input id="password" name="password" type={showPassword ? "text" : "password"}
              autoComplete="current-password" required disabled={departing} />
            <button type="button" className="password-toggle" aria-controls="password"
              aria-label={showPassword ? "Hide password" : "Show password"}
              disabled={departing}
              onClick={() => setShowPassword((visible) => !visible)}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>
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
