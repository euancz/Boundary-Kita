import { useEffect, useId, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";

export default function RecordActions({ label, children }) {
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => panel.current?.hidePopover();
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  function positionPanel() {
    const rect = trigger.current.getBoundingClientRect();
    const style = panel.current.style;
    style.right = Math.max(8, document.documentElement.clientWidth - rect.right) + "px";
    const above = window.innerHeight - rect.bottom < 110 && rect.top > 110;
    style.top = above ? "auto" : rect.bottom + 4 + "px";
    style.bottom = above ? window.innerHeight - rect.top + 4 + "px" : "auto";
  }

  return (
    <>
      <button ref={trigger} type="button" className="record-more" popoverTarget={id}
        aria-label={`Actions for ${label}`} aria-expanded={open} onClick={positionPanel}>
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      <div ref={panel} id={id} popover="auto" className="record-action-list"
        onToggle={event => setOpen(event.newState === "open")}
        onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) &&
              event.relatedTarget !== trigger.current) panel.current.hidePopover();
        }}
        onClick={event => {
          if (event.target.closest("a,button")) panel.current.hidePopover();
        }}>
        {children}
      </div>
    </>
  );
}
