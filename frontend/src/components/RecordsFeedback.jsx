import ConfirmationModal from "./ConfirmationModal";
import LoadingSkeleton from "./LoadingSkeleton";

export default function RecordsFeedback({ resources = [], action, layout }) {
  const error = action?.error || resources.find((resource) => resource.error)?.error;
  if (error) return <p className="operation-error" role="alert">{error}</p>;
  if (resources.some((resource) => resource.data === null)) {
    return <LoadingSkeleton layout={layout} />;
  }
  if (action?.notice) return <ConfirmationModal title={action.notice} acknowledgeOnly confirmLabel="Done"
    onConfirm={action.dismissNotice} onCancel={action.dismissNotice} />;
  return null;
}
