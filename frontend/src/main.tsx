import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import type { Role } from "./api";
import { AuthProvider, useAuth } from "./auth";
import { LoginPage } from "./pages/LoginPage";
import { NewRequestPage } from "./pages/NewRequestPage";
import { RequestDetailPage } from "./pages/RequestDetailPage";
import { RequestsPage } from "./pages/RequestsPage";
import { UsersPage } from "./pages/UsersPage";
import "./styles.css";

// Client-side guard for UX only - the API enforces every permission itself.
function RoleRoute({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  return user && roles.includes(user.role) ? children : <Navigate to="/" replace />;
}

function Shell() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  if (loading) return <p className="muted pad">Loading…</p>;
  if (!user) return <LoginPage />;

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="logo">◆</span> Research Portal
        </div>
        <nav>
          <NavLink to="/" end>
            Requests
          </NavLink>
          {user.role === "client" && <NavLink to="/requests/new">New request</NavLink>}
          {user.role === "admin" && <NavLink to="/users">Users</NavLink>}
          <a href="/api/docs" target="_blank" rel="noreferrer">
            API docs
          </a>
        </nav>
        <div className="who">
          <span>{user.name}</span>
          <span className={`role role-${user.role}`}>{user.role}</span>
          <button
            className="link light"
            onClick={() => {
              logout();
              navigate("/", { replace: true });
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<RequestsPage />} />
          <Route
            path="/requests/new"
            element={
              <RoleRoute roles={["client"]}>
                <NewRequestPage />
              </RoleRoute>
            }
          />
          <Route path="/requests/:id" element={<RequestDetailPage />} />
          <Route
            path="/users"
            element={
              <RoleRoute roles={["admin"]}>
                <UsersPage />
              </RoleRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
