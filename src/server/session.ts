import { createHash, randomBytes } from "node:crypto";
import { check } from "./validation.ts";
import { needsSetup } from "./database.ts";
import type { Store } from "./store.ts";
import type { Account, Catalog, Layer, Role, Viewer } from "../shared/types.ts";
export const maxAge = 3600;
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function identity(db: Store, token?: string): Viewer {
  const row = token
    ? db.one<Account>(
        "SELECT u.login,u.role FROM sessions s JOIN users u ON s.login=u.login WHERE token_hash=? AND expires>?",
        hash(token),
        Date.now(),
      )
    : undefined;
  return {
    user: row?.login ?? null,
    role: row?.role ?? "visitor",
    setupNeeded: needsSetup(db),
  };
}
export function catalog(db: Store, token?: string): Catalog {
  const viewer = identity(db, token);
  const scope = ["operator", "admin"].includes(viewer.role)
    ? ""
    : " WHERE current IS NOT NULL";
  return {
    ...viewer,
    layers: db.all<Layer>("SELECT * FROM layers" + scope + " ORDER BY id"),
  };
}
export function requireRole(
  db: Store,
  token: string | undefined,
  role: Role,
  action: string,
): string {
  const viewer = identity(db, token);
  if (viewer.user && (viewer.role === role || viewer.role === "admin"))
    return viewer.user;
  db.log(viewer.user || "Посетитель", "Отказ", action);
  check(
    false,
    viewer.user ? "Недостаточно прав" : "Требуется вход",
    viewer.user ? 403 : 401,
  );
}
export function endSession(db: Store, token?: string) {
  db.run(
    "DELETE FROM sessions WHERE token_hash=? OR expires<=?",
    hash(token || ""),
    Date.now(),
  );
}
export function startSession(db: Store, login: string, oldToken?: string) {
  const token = randomBytes(32).toString("hex");
  endSession(db, oldToken);
  db.run(
    "INSERT INTO sessions VALUES (?,?,?)",
    hash(token),
    login,
    Date.now() + maxAge * 1000,
  );
  return token;
}
