// Typed API client. The JWT is attached to every request; a 401 logs the user out.

export type Role = "client" | "analyst" | "admin";
export type Status = "SUBMITTED" | "TRIAGED" | "IN_PROGRESS" | "DELIVERED" | "REJECTED" | "CANCELLED";
export type Priority = "low" | "normal" | "high" | "urgent";
export type Category =
  | "market_analysis"
  | "vendor_evaluation"
  | "technology_trend"
  | "competitive_landscape";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  organization: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ResearchRequest {
  id: string;
  reference: string;
  title: string;
  description: string;
  category: Category;
  priority: Priority;
  status: Status;
  client_id: string;
  client_name: string;
  client_organization: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
}

export interface Action {
  action: string;
  to: Status;
  requires: string[];
  describe: string;
}

export interface Event {
  id: number;
  action: string;
  from_status: Status | null;
  to_status: Status;
  note: string | null;
  actor_name: string;
  actor_role: Role;
  created_at: string;
}

export interface Deliverable {
  id: number;
  version: number;
  title: string;
  summary: string;
  content: string;
  author_name: string;
  created_at: string;
}

export interface Comment {
  id: number;
  body: string;
  internal: boolean;
  author_name: string;
  author_role: Role;
  created_at: string;
}

export interface RequestDetail {
  request: ResearchRequest;
  events: Event[];
  deliverables: Deliverable[];
  comments: Comment[];
  availableActions: Action[];
}

export interface Stats {
  submitted: number;
  triaged: number;
  in_progress: number;
  delivered: number;
  overdue: number;
  avg_hours_to_deliver: number | null;
}

export interface Analyst {
  id: string;
  name: string;
  email: string;
  open_requests: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

const TOKEN_KEY = "rp_token";
export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? "http_error", e.message ?? res.statusText, e.details);
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    http<{ token: string; user: User }>("POST", "/auth/login", { email, password }),
  register: (body: { email: string; name: string; password: string; organization?: string }) =>
    http<{ token: string; user: User }>("POST", "/auth/register", body),
  me: () => http<{ user: User }>("GET", "/auth/me"),

  listRequests: (params: Record<string, string | undefined>) => {
    const q = new URLSearchParams(
      Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])),
    );
    return http<{ items: ResearchRequest[]; nextCursor: string | null }>("GET", `/requests?${q}`);
  },
  stats: () => http<{ stats: Stats }>("GET", "/requests/stats"),
  getRequest: (id: string) => http<RequestDetail>("GET", `/requests/${id}`),
  createRequest: (body: {
    title: string;
    description: string;
    category: Category;
    priority: Priority;
    dueDate?: string;
  }) => http<{ request: ResearchRequest }>("POST", "/requests", body),
  transition: (id: string, body: Record<string, unknown>) =>
    http<{ request: ResearchRequest; availableActions: Action[] }>(
      "POST",
      `/requests/${id}/transitions`,
      body,
    ),
  comment: (id: string, body: string, internal: boolean) =>
    http<{ comment: Comment }>("POST", `/requests/${id}/comments`, { body, internal }),

  analysts: () => http<{ items: Analyst[] }>("GET", "/users/analysts"),
  users: () => http<{ items: User[] }>("GET", "/users"),
  createUser: (body: { email: string; name: string; password: string; role: Role }) =>
    http<{ user: User }>("POST", "/users", body),
  updateUser: (id: string, body: { role?: Role; isActive?: boolean }) =>
    http<{ user: User }>("PATCH", `/users/${id}`, body),
};
