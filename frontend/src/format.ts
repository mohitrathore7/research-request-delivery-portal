import type { Status } from "./api";

export const STAGES: { status: Status; label: string }[] = [
  { status: "SUBMITTED", label: "Submission" },
  { status: "TRIAGED", label: "Triage" },
  { status: "IN_PROGRESS", label: "Processing" },
  { status: "DELIVERED", label: "Delivery" },
];

/** Index of the workflow stage a status belongs to (-1 for closed-without-delivery). */
export function stageIndex(status: Status): number {
  return STAGES.findIndex((s) => s.status === status);
}

export const humanize = (s: string) =>
  s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export function formatDate(iso: string | null): string {
  if (!iso) return "–";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function isOverdue(due: string | null, status: Status, today = new Date()): boolean {
  if (!due || !["TRIAGED", "IN_PROGRESS"].includes(status)) return false;
  return new Date(`${due}T23:59:59`) < today;
}
