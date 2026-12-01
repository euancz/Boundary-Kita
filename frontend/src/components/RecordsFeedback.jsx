import LoadingSkeleton from "./LoadingSkeleton";

export default function RecordsFeedback({ resources = [], layout }) {
  const error = resources.find((resource) => resource.error)?.error;
  if (error) return <p className="operation-error" role="alert">{error}</p>;
  if (resources.some((resource) => resource.data === null)) {
    return <LoadingSkeleton layout={layout} />;
  }
  return null;
}
