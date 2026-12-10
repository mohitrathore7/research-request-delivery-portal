import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { type Action, type Analyst, api, type Priority, type RequestDetail } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, PriorityTag, StatusBadge, Stepper } from "../components/ui";
import { formatDate, formatDateTime, humanize } from "../format";

const LABELS: Record<string, string> = {
  triage: "Triage & assign",
  reject: "Reject",
  cancel: "Cancel request",
  start: "Start research",
  deliver: "Deliver research",
  request_revision: "Request revision",
  reassign: "Reassign",
};
const DANGER = new Set(["reject", "cancel"]);

export function RequestDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState<RequestDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [open, setOpen] = useState<Action | null>(null);

  const load = useCallback(() => {
    api.getRequest(id).then(setData).catch(setError);
  }, [id]);
  useEffect(load, [load]);

  if (!data) return error ? <ErrorBox error={error} /> : <p className="muted">Loading…</p>;
  const { request: r } = data;
  const staff = user?.role !== "client";

  return (
    <>
      <Link to="/" className="back">
        ← All requests
      </Link>
      <section className="card">
        <div className="detail-head">
          <div>
            <span className="mono muted">{r.reference}</span>
            <h1>{r.title}</h1>
            <div className="chips">
              <StatusBadge status={r.status} />
              <PriorityTag priority={r.priority} />
              <span className="chip">{humanize(r.category)}</span>
            </div>
          </div>
          <div className="actions">
            {data.availableActions.map((a) => (
              <button
                key={a.action}
                className={`btn ${DANGER.has(a.action) ? "btn-danger" : "btn-primary"}`}
                onClick={() => setOpen(a)}
              >
                {LABELS[a.action] ?? a.action}
              </button>
            ))}
          </div>
        </div>

        <Stepper status={r.status} />

        {open && (
          <ActionForm
            action={open}
            requestVersion={r.version}
            requestId={r.id}
            onDone={() => {
              setOpen(null);
              load();
            }}
            onCancel={() => setOpen(null)}
          />
        )}

        <div className="grid-2">
          <div>
            <h3>Request</h3>
            <p className="pre">{r.description}</p>
          </div>
          <dl className="meta">
            <dt>Client</dt>
            <dd>
              {r.client_name} <span className="muted">· {r.client_organization}</span>
            </dd>
            <dt>Analyst</dt>
            <dd>{r.assignee_name ?? "Not assigned yet"}</dd>
            <dt>Needed by</dt>
            <dd>{formatDate(r.due_date)}</dd>
            <dt>Submitted</dt>
            <dd>{formatDateTime(r.created_at)}</dd>
            {r.delivered_at && (
              <>
                <dt>Delivered</dt>
                <dd>{formatDateTime(r.delivered_at)}</dd>
              </>
            )}
          </dl>
        </div>
      </section>

      {data.deliverables.length > 0 && (
        <section className="card">
          <h2>Deliverables</h2>
          {data.deliverables.map((d, i) => (
            <details key={d.id} className="deliverable" open={i === 0}>
              <summary>
                <strong>{d.title}</strong>
                <span className="muted small">
                  v{d.version} · {d.author_name} · {formatDateTime(d.created_at)}
                </span>
              </summary>
              <p className="summary">{d.summary}</p>
              <div className="pre content">{d.content}</div>
            </details>
          ))}
        </section>
      )}

      <div className="grid-2 top">
        <section className="card">
          <h2>Discussion</h2>
          <Comments data={data} staff={staff} onPosted={load} />
        </section>
        <section className="card">
          <h2>Audit trail</h2>
          <ol className="timeline">
            {data.events.map((e) => (
              <li key={e.id}>
                <div>
                  <strong>{humanize(e.action)}</strong>
                  {e.from_status && (
                    <span className="muted small">
                      {" "}
                      {humanize(e.from_status)} → {humanize(e.to_status)}
                    </span>
                  )}
                </div>
                <div className="small muted">
                  {e.actor_name} ({e.actor_role}) · {formatDateTime(e.created_at)}
                </div>
                {e.note && <div className="note">“{e.note}”</div>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

function ActionForm(props: {
  action: Action;
  requestId: string;
  requestVersion: number;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { action, requestId, requestVersion } = props;
  const needs = (f: string) => action.requires.includes(f);
  const withAssignee = needs("assigneeId");
  const [analysts, setAnalysts] = useState<Analyst[]>([]);
  const [form, setForm] = useState({
    note: "",
    assigneeId: "",
    priority: "" as Priority | "",
    dueDate: "",
    title: "",
    summary: "",
    content: "",
  });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (withAssignee) api.analysts().then((r) => setAnalysts(r.items));
  }, [withAssignee]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.transition(requestId, {
        action: action.action,
        expectedVersion: requestVersion,
        note: form.note || undefined,
        assigneeId: form.assigneeId || undefined,
        priority: form.priority || undefined,
        dueDate: form.dueDate || undefined,
        deliverable: needs("deliverable")
          ? { title: form.title, summary: form.summary, content: form.content }
          : undefined,
      });
      props.onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [k]: e.target.value });

  return (
    <form className="action-form form" onSubmit={submit}>
      <h3>{LABELS[action.action]}</h3>
      <p className="muted small">{action.describe}</p>
      {withAssignee && (
        <div className="row">
          <label>
            Analyst
            <select value={form.assigneeId} onChange={set("assigneeId")} required>
              <option value="">Choose…</option>
              {analysts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.open_requests} open
                </option>
              ))}
            </select>
          </label>
          {action.action === "triage" && (
            <>
              <label>
                Priority
                <select value={form.priority} onChange={set("priority")}>
                  <option value="">Keep</option>
                  {["low", "normal", "high", "urgent"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label>
                Due date
                <input type="date" value={form.dueDate} onChange={set("dueDate")} />
              </label>
            </>
          )}
        </div>
      )}
      {needs("deliverable") && (
        <>
          <label>
            Deliverable title
            <input value={form.title} onChange={set("title")} required minLength={3} />
          </label>
          <label>
            Executive summary
            <textarea rows={2} value={form.summary} onChange={set("summary")} required minLength={10} />
          </label>
          <label>
            Full research
            <textarea rows={8} value={form.content} onChange={set("content")} required minLength={10} />
          </label>
        </>
      )}
      {action.action !== "start" && (
        <label>
          Note {needs("note") ? "(required)" : "(optional)"}
          <textarea rows={2} value={form.note} onChange={set("note")} required={needs("note")} />
        </label>
      )}
      <ErrorBox error={error} />
      <div className="row-end">
        <button type="button" className="btn btn-ghost" onClick={props.onCancel}>
          Cancel
        </button>
        <button className={`btn ${DANGER.has(action.action) ? "btn-danger" : "btn-primary"}`} disabled={busy}>
          Confirm
        </button>
      </div>
    </form>
  );
}

function Comments({ data, staff, onPosted }: { data: RequestDetail; staff: boolean; onPosted: () => void }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function post(e: FormEvent) {
    e.preventDefault();
    try {
      await api.comment(data.request.id, body, internal);
      setBody("");
      setError(null);
      onPosted();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      {data.comments.length === 0 && <p className="muted small">No comments yet.</p>}
      <ul className="comments">
        {data.comments.map((c) => (
          <li key={c.id} className={c.internal ? "internal" : ""}>
            <div className="small">
              <strong>{c.author_name}</strong> <span className="muted">({c.author_role})</span>
              {c.internal && <span className="tag-internal">internal</span>}
              <span className="muted"> · {formatDateTime(c.created_at)}</span>
            </div>
            <div>{c.body}</div>
          </li>
        ))}
      </ul>
      <form className="comment-form" onSubmit={post}>
        <textarea rows={2} placeholder="Write a comment…" value={body} onChange={(e) => setBody(e.target.value)} required />
        <div className="row-end">
          {staff && (
            <label className="check">
              <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
              Internal note (hidden from client)
            </label>
          )}
          <button className="btn btn-primary">Post</button>
        </div>
        <ErrorBox error={error} />
      </form>
    </>
  );
}
