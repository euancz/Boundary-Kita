import { useState } from "react";

const pageSize = 5;

export default function PaginatedList({ items = [], label, children }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;

  return <>
    {items.slice(start, start + pageSize).map(children)}
    {pages > 1 && <nav className="list-pagination" aria-label={label + " pagination"}>
      <button className="btn btn-gray" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
      <span aria-live="polite">Page {current} of {pages}</span>
      <button className="btn btn-gray" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
    </nav>}
  </>;
}
