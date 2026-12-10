import type { Priority, Status } from "../api";
import { humanize, STAGES, stageIndex } from "../format";

const STATUS_TONE: Record<Status, string> = {
  SUBMITTED: "info",
  TRIAGED: "purple",
  IN_PROGRESS: "warn",
  DELIVERED: "success",
  REJECTED: "danger",
  CANCELLED: "muted",
};

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge badge-${STATUS_TONE[status]}`}>{humanize(status)}</span>;
}

export function PriorityTag({ priority }: { priority: Priority }) {
  return <span className={`priority priority-${priority}`}>{priority}</span>;
}

export function Stepper({ status }: { status: Status }) {
  const current = stageIndex(status);
  if (current === -1) {
    return (
      <div className="closed-banner">
        This request was <strong>{humanize(status).toLowerCase()}</strong> and is closed.
      </div>
    );
  }
  return (
    <ol className="stepper">
      {STAGES.map((s, i) => (
        <li
          key={s.status}
          className={i < current || status === "DELIVERED" ? "done" : i === current ? "current" : ""}
        >
          <span className="dot">{i < current || status === "DELIVERED" ? "✓" : i + 1}</span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const e = error as { message?: string; details?: { field: string; message: string }[] };
  return (
    <div className="alert" role="alert">
      {e.message ?? "Something went wrong"}
      {e.details && (
        <ul>
          {e.details.map((d) => (
            <li key={d.field}>
              <strong>{d.field}</strong>: {d.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
