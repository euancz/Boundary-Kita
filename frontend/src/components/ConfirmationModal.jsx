import { useEffect, useId, useRef } from "react";

export default function ConfirmationModal({ title, children, confirmLabel, destructive, acknowledgeOnly, onCancel, onConfirm }) {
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
      <div className="confirmation-actions">
        {!acknowledgeOnly && <button type="button" className="btn btn-gray" autoFocus onClick={onCancel}>Cancel</button>}
        <button type="button" className={destructive ? "btn btn-red" : "btn btn-navy"} autoFocus={acknowledgeOnly} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
