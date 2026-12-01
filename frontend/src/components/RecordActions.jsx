import { useEffect, useId, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";

export default function RecordActions({ label, children }) {
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = event => {
      if (event.target !== panel.current) panel.current?.hidePopover();
    };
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
    const belowSpace = window.innerHeight - rect.bottom;
    const above = belowSpace < panel.current.scrollHeight + 12 && rect.top > belowSpace;
    style.maxHeight = Math.max(0, (above ? rect.top : belowSpace) - 12) + "px";
    style.top = above ? "auto" : rect.bottom + 4 + "px";
    style.bottom = above ? window.innerHeight - rect.top + 4 + "px" : "auto";
  }

  return (
    <>
      <button ref={trigger} type="button" className="record-more" popoverTarget={id}
        aria-label={`Actions for ${label}`} aria-expanded={open}>
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      <div ref={panel} id={id} popover="auto" className="record-action-list"
        onToggle={event => {
          if (event.newState === "open") positionPanel();
          setOpen(event.newState === "open");
        }}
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
