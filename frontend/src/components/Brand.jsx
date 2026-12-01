export default function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <svg width="32" height="28" viewBox="0 0 40 32" fill="none">
          <g stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            <path d="M15 6h20m-18 0v3m8-3v3m8-3v3" />
            <path fill="#f6faff" d="M9 10q1-2 4-2h22q2 0 3 3H10l-3 7-4 1v5h34V11" />
            <path fill="#86b4e7" d="M13 12h4v6h-7z" />
            <path d="M21 13v4h5v-4m4 0v4h4v-4" />
            <path d="M3 19h5m7 2h19M2 24h3" />
          </g>
          <g fill="currentColor">
            <circle cx="9" cy="24" r="3.7" />
            <circle cx="31" cy="24" r="3.7" />
          </g>
          <g fill="#dce8f8">
            <circle cx="9" cy="24" r="1.4" />
            <circle cx="31" cy="24" r="1.4" />
          </g>
        </svg>
      </span>
      <span>Boundary-Kita</span>
    </div>
  );
}
