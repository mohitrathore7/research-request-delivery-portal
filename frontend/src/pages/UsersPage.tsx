import { type FormEvent, useEffect, useState } from "react";
import { api, type Role, type User } from "../api";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";

const ROLES: Role[] = ["client", "analyst", "admin"];

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "analyst" as Role });

  const load = () => api.users().then((r) => setUsers(r.items)).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    try {
      await api.createUser(form);
      setForm({ email: "", name: "", password: "", role: "analyst" });
      setError(null);
      void load();
    } catch (err) {
      setError(err);
    }
  }

  async function update(id: string, body: { role?: Role; isActive?: boolean }) {
    try {
      await api.updateUser(id, body);
      void load();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <h1>Users & roles</h1>
      <section className="card">
        <h2>Add a user</h2>
        <form className="form row" onSubmit={create}>
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input type="email" placeholder="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input type="password" placeholder="Temporary password (10+)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={10} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <button className="btn btn-primary">Add</button>
        </form>
        <ErrorBox error={error} />
      </section>

      <section className="card">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>E-mail</th>
              <th>Organization</th>
              <th>Role</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.is_active ? "" : "inactive"}>
                <td>{u.name}</td>
                <td className="small">{u.email}</td>
                <td className="small muted">{u.organization ?? "–"}</td>
                <td>
                  <select
                    value={u.role}
                    disabled={u.id === me?.id}
                    onChange={(e) => void update(u.id, { role: e.target.value as Role })}
                  >
                    {ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </td>
                <td>
                  {u.id === me?.id ? (
                    <span className="muted small">you</span>
                  ) : (
                    <button className="btn btn-ghost small" onClick={() => void update(u.id, { isActive: !u.is_active })}>
                      {u.is_active ? "Deactivate" : "Reactivate"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
