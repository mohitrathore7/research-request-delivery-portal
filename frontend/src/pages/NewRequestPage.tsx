import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type Category, type Priority } from "../api";
import { ErrorBox } from "../components/ui";
import { humanize } from "../format";

const CATEGORIES: Category[] = [
  "market_analysis",
  "vendor_evaluation",
  "technology_trend",
  "competitive_landscape",
];
const PRIORITIES: Priority[] = ["low", "normal", "high", "urgent"];

export function NewRequestPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "vendor_evaluation" as Category,
    priority: "normal" as Priority,
    dueDate: "",
  });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { request } = await api.createRequest({ ...form, dueDate: form.dueDate || undefined });
      navigate(`/requests/${request.id}`);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <section className="card narrow">
      <Link to="/" className="back">
        ← Back
      </Link>
      <h1>New research request</h1>
      <p className="muted">An analyst will triage your request, usually within one business day.</p>
      <form className="form" onSubmit={submit}>
        <label>
          Title
          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Compare cloud data warehouse vendors"
            required
            minLength={5}
            maxLength={200}
          />
        </label>
        <label>
          What do you need to know?
          <textarea
            rows={6}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Context, the decision you are making, and what a great answer looks like (min. 20 characters)"
            required
            minLength={20}
          />
        </label>
        <div className="row">
          <label>
            Category
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as Category })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {humanize(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {humanize(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Needed by (optional)
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
          </label>
        </div>
        <ErrorBox error={error} />
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Submitting…" : "Submit request"}
        </button>
      </form>
    </section>
  );
}
