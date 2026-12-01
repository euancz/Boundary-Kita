import Brand from "./Brand";
import { MapPin } from "lucide-react";
import jeepneyIllustration from "../assets/mabalacat-jeepney-profile.webp";
import "../styles/login.css";

function JeepneyScene({ decorative = false }) {
  return (
    <div className="login-scene" style={{ "--jeepney-art": `url("${jeepneyIllustration}")` }}>
      <span className="login-road" aria-hidden="true" />
      <div className="login-jeepney">
        <div className="login-jeepney-body">
          <img src={jeepneyIllustration} width="1440" height="480" alt={decorative
            ? "" : "Side-profile illustration of a traditional Filipino jeepney"} />
        </div>
      </div>
    </div>
  );
}

export default function LoginLayout({ children, departureDuration }) {
  const departing = departureDuration != null;
  return (
    <main className={departing ? "login-screen login-screen--departing" : "login-screen"}
      style={departing ? { "--departure-duration": `${departureDuration}ms` } : undefined}>
      <div className="login-frame">
        <section className="login-panel">
          <header className="login-brand"><Brand /></header>
          <div className="login-content">{children}</div>
        </section>
        <figure className="login-artwork">
          <JeepneyScene />
          <figcaption><MapPin size={15} aria-hidden="true" /> Mabalacat, Pampanga</figcaption>
        </figure>
      </div>
    </main>
  );
}

export function LoginLoading() {
  return (
    <main className="login-screen login-screen--loading">
      <div className="login-loading-panel">
        <Brand />
        <JeepneyScene decorative />
        <p role="status">Opening dashboard…</p>
      </div>
    </main>
  );
}
