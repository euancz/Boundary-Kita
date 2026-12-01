import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

function isDark() {
  const saved = document.documentElement.dataset.theme;
  return saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(isDark());
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("boundary-kita-theme", theme); } catch { /* Use the current session. */ }
    setDark(!dark);
  }

  return <button type="button" className="theme-toggle" onClick={toggle} aria-label="Dark mode"
    aria-pressed={dark} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
    {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
  </button>;
}
