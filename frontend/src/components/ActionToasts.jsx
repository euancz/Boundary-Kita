import { useCallback, useEffect, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";

function Toast({ item, dismiss }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const failed = item.type === "error";
  const Icon = failed ? CircleAlert : CircleCheck;

  useEffect(() => {
    if (hovered || focused) return;
    const timer = window.setTimeout(() => dismiss(item.id), failed ? 9000 : 4500);
    return () => window.clearTimeout(timer);
  }, [item.id, failed, dismiss, hovered, focused]);

  return <div className="action-toast" data-type={item.type} onMouseEnter={() => setHovered(true)}
    onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
    <Icon size={19} aria-hidden="true" />
    <span role={failed ? "alert" : "status"}>{item.message}</span>
    <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(item.id)}><X size={16} /></button>
  </div>;
}

export default function ActionToasts() {
  const [items, setItems] = useState([]);
  const dismiss = useCallback(id => setItems(current => current.filter(item => item.id !== id)), []);
  useEffect(() => {
    let sequence = 0;
    function receive(event) {
      const item = { ...event.detail, id: ++sequence };
      setItems(current => [...current, item]);
    }
    window.addEventListener("action-toast", receive);
    return () => window.removeEventListener("action-toast", receive);
  }, []);
  return <div className="action-toasts">{items.map(item => <Toast key={item.id} item={item} dismiss={dismiss} />)}</div>;
}
