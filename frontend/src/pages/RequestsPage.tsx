import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type ResearchRequest, type Stats } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, PriorityTag, StatusBadge } from "../components/ui";
import { formatDate, humanize, isOverdue } from "../format";

const TABS = [
  { label: "All", status: "" },
  { label: "Submitted", status: "SUBMITTED" },
  { label: "Triaged", status: "TRIAGED" },
  { label: "In progress", status: "IN_PROGRESS" },
  { label: "Delivered", status: "DELIVERED" },
  { label: "Closed", status: "REJECTED,CANCELLED" },
];

export function RequestsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<ResearchRequest[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  const params = useCallback(
    (c?: string | null) => ({
      status,
      q: query,
      assignee: mine ? "me" : undefined,
      limit: "25",
      cursor: c ?? undefined,
    }),
    [status, query, mine],
  );

  useEffect(() => {
    setLoading(true);
    Promise.all([api.listRequests(params()), api.stats()])
      .then(([page, s]) => {
        setItems(page.items);
        setCursor(page.nextCursor);
        setStats(s.stats);
        setError(null);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [params]);

  async function loadMore() {
    const page = await api.listRequests(params(cursor));
    setItems((prev) => [...prev, ...page.items]);
    setCursor(page.nextCursor);
  }

  const cards = stats && [
    { label: user?.role === "client" ? "Awaiting triage" : "Triage queue", value: stats.submitted, tone: "info" },
    { label: "Triaged", value: stats.triaged, tone: "purple" },
    { label: "In progress", value: stats.in_progress, tone: "warn" },
    { label: "Delivered", value: stats.delivered, tone: "success" },
    { label: "Overdue", value: stats.overdue, tone: "danger" },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{user?.role === "client" ? "My research requests" : "Research requests"}</h1>
          {stats?.avg_hours_to_deliver != null && (
            <p className="muted small">
              Average time to delivery:{" "}
              {stats.avg_hours_to_deliver < 1 ? "under an hour" : `${stats.avg_hours_to_deliver} h`}
            </p>
          )}
        </div>
        {user?.role === "client" && (
          <Link to="/requests/new" className="btn btn-primary">
            + New request
          </Link>
        )}
      </div>

      {cards && (
        <div className="stats">
          {cards.map((c) => (
            <div key={c.label} className={`stat stat-${c.tone}`}>
              <span className="stat-value">{c.value}</span>
              <span className="stat-label">{c.label}</span>
            </div>
          ))}
        </div>
      )}

      <section className="card">
        <div className="toolbar">
          <div className="tabs">
            {TABS.map((t) => (
              <button
                key={t.label}
                className={status === t.status ? "active" : ""}
                onClick={() => setStatus(t.status)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(q.trim());
            }}
          >
            {user?.role === "analyst" && (
              <label className="check">
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                Assigned to me
              </label>
            )}
            <input placeholder="Search title or RR-…" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </div>

        <ErrorBox error={error} />
        {loading ? (
          <p className="muted pad">Loading…</p>
        ) : items.length === 0 ? (
          <p className="muted pad">No requests match.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: 100 }}>Ref</th>
                <th>Title</th>
                <th>Status</th>
                <th>Priority</th>
                {user?.role !== "client" && <th>Client</th>}
                <th>Analyst</th>
                <th>Due</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td className="mono muted">{r.reference}</td>
                  <td>
                    <Link to={`/requests/${r.id}`}>{r.title}</Link>
                    <div className="small muted">{humanize(r.category)}</div>
                  </td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td>
                    <PriorityTag priority={r.priority} />
                  </td>
                  {user?.role !== "client" && (
                    <td className="small">
                      {r.client_name}
                      <div className="muted">{r.client_organization}</div>
                    </td>
                  )}
                  <td className="small">{r.assignee_name ?? <span className="muted">–</span>}</td>
                  <td className={`small ${isOverdue(r.due_date, r.status) ? "overdue" : ""}`}>
                    {formatDate(r.due_date)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {cursor && (
          <button className="btn btn-ghost more" onClick={() => void loadMore()}>
            Load more
          </button>
        )}
      </section>
    </>
  );
}
