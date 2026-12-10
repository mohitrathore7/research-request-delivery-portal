import { type FormEvent, useState } from "react";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";

const DEMO = [
  { label: "Client", email: "client@demo.com", hint: "submits requests, receives deliverables" },
  { label: "Analyst", email: "analyst@demo.com", hint: "triages, researches, delivers" },
  { label: "Admin", email: "admin@demo.com", hint: "oversees everything, manages users" },
];
const DEMO_PASSWORD = "Password123!";

export function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ email: "", password: "", name: "", organization: "" });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e?: FormEvent, override?: { email: string; password: string }) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (override) await login(override.email, override.password);
      else if (mode === "login") await login(form.email, form.password);
      else await register(form);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>
          <span className="logo">◆</span> Research Portal
        </h1>
        <p className="muted">Request, track and receive research — from submission to delivery.</p>

        <form onSubmit={submit} className="form">
          {mode === "register" && (
            <>
              <label>
                Name
                <input value={form.name} onChange={set("name")} required />
              </label>
              <label>
                Organization
                <input value={form.organization} onChange={set("organization")} />
              </label>
            </>
          )}
          <label>
            E-mail
            <input type="email" value={form.email} onChange={set("email")} required autoComplete="email" />
          </label>
          <label>
            Password
            <input
              type="password"
              value={form.password}
              onChange={set("password")}
              required
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </label>
          <ErrorBox error={error} />
          <button className="btn btn-primary" disabled={busy}>
            {mode === "login" ? "Sign in" : "Create client account"}
          </button>
        </form>
        <button className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "New client? Create an account" : "Have an account? Sign in"}
        </button>

        <div className="demo">
          <p className="small muted">Try a demo account:</p>
          {DEMO.map((d) => (
            <button
              key={d.email}
              className="demo-btn"
              disabled={busy}
              onClick={() => submit(undefined, { email: d.email, password: DEMO_PASSWORD })}
            >
              <strong>{d.label}</strong>
              <span className="small muted">{d.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
