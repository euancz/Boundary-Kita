import { Field } from "./FleetOptions";
import { useEffect, useId, useRef, useState } from "react";

export default function ConfirmationModal({ title, children, confirmLabel, destructive, confirmationText, onCancel, onConfirm }) {
  const [typed, setTyped] = useState("");
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="confirmation-modal" aria-labelledby={titleId} aria-describedby={children ? descriptionId : undefined}
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <h2 id={titleId}>{title}</h2>
      {children && <p id={descriptionId}>{children}</p>}
      {confirmationText !== undefined && <Field label={`Type "${confirmationText}" to confirm`}>
        <input type="text" value={typed} onChange={event => setTyped(event.target.value)}
          placeholder={confirmationText} autoComplete="off" spellCheck={false} required />
      </Field>}
      <div className="confirmation-actions">
        <button type="button" className="btn btn-gray" autoFocus onClick={onCancel}>Cancel</button>
        <button type="button" className={destructive ? "btn btn-red" : "btn btn-navy"} disabled={confirmationText !== undefined && typed !== confirmationText} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
