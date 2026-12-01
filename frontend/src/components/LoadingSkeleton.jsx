export default function LoadingSkeleton({ layout = "records", label = "Loading records" }) {
  const count = { records: 3, metrics: 4, details: 1, form: 3 }[layout];
  return (
    <div className={`loading-skeleton skeleton-${layout}`} role="status">
      <span className="skeleton-label">{label}</span>
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-item" key={index} aria-hidden="true">
          <span className="skeleton-line" /><span className="skeleton-line" />
        </div>
      ))}
    </div>
  );
}
