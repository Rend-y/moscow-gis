import type {
  Account,
  AuditEntry,
  Catalog,
  Collection,
  Credentials,
  Job,
  JobReport,
  JobSummary,
  Role,
  Viewer,
} from "../shared/types.ts";
export { roles } from "../shared/types.ts";
export async function request<T>(
  path: string,
  body?: object,
  method: "POST" | "PATCH" = "POST",
): Promise<T> {
  const response = await fetch(
    "/api/" + path,
    body
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Ошибка запроса " + response.status);
  }
  return response.json();
}
export const api = {
  login: (data: Credentials) => request<Viewer>("auth/login", data),
  register: (data: Credentials) => request<Viewer>("auth/register", data),
  setup: (data: Credentials & { code: string }) =>
    request<Viewer>("auth/setup", data),
  logout: () => request<Viewer>("auth/logout", {}),
  me: () => request<Viewer>("auth/me"),
  users: () => request<Account[]>("admin/users"),
  assign: (login: string, role: Role) =>
    request<Account>(
      "admin/users/" + encodeURIComponent(login) + "/role",
      { role },
      "PATCH",
    ),
  audit: (filters: URLSearchParams) =>
    request<AuditEntry[]>("admin/audit?" + filters),
  catalog: () => request<Catalog>("catalog"),
  jobs: (layer: number) => request<JobSummary[]>("jobs?layer=" + layer),
  job: (id: number) => request<JobReport>("jobs/" + id),
  importLayer: (layer: number, data: unknown) =>
    request<Job>("import", { layer, data }),
  publish: (layer: number, version: number | null) =>
    request<{ ok: boolean }>("publish", { layer, version }),
  exportLayer: (
    layer: number,
    q: string,
    bbox: string,
    version: number | null,
  ) =>
    request<Collection>(
      "export?" +
        new URLSearchParams({
          layer: String(layer),
          q,
          bbox,
          v: String(version),
        }),
    ),
};
