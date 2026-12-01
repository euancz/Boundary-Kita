import { useEffect, useId, useRef, useState } from "react";

export default function DocumentPreview({ src, title, children }) {
  const ref = useRef(null);
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  return <>
    <button type="button" className="driver-document-link" aria-haspopup="dialog"
      onClick={() => { setFailed(false); setOpen(true); }}>{children}</button>
    {open && <dialog className="confirmation-modal document-preview" ref={ref} aria-labelledby={heading}
      onCancel={event => { event.preventDefault(); setOpen(false); }}>
      <div className="section-header"><h2 id={heading}>{title}</h2>
        <button type="button" className="btn btn-gray" autoFocus onClick={() => setOpen(false)}>Close</button>
      </div>
      {failed ? <p role="alert">The document could not be loaded.</p>
        : <img src={src} alt={title} onError={() => setFailed(true)} />}
    </dialog>}
  </>;
}
