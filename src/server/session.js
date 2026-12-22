import { createHash, randomBytes } from "node:crypto";
import { check } from "./validation.js";

const hash = (token) =>
  createHash("sha256")
    .update(token || "")
    .digest("hex");
export function identity(db, token) {
  const row =
    token &&
    db.one(
      "SELECT u.login,u.role FROM sessions s JOIN users u ON s.login=u.login WHERE token_hash=? AND expires>?",
      hash(token),
      Date.now(),
    );
  return { user: row?.login || null, role: row?.role || "visitor" };
}
export function catalog(db, token) {
  const viewer = identity(db, token);
  const scope = viewer.role === "operator" ? "" : " WHERE current IS NOT NULL";
  return {
    ...viewer,
    layers: db
      .all("SELECT * FROM layers" + scope + " ORDER BY id")
      .map((row) => ({ ...row })),
  };
}
export function requireRole(db, viewer, required, action) {
  if (viewer.role === required) return;
  db.log(viewer.user || "Посетитель", "Отказ", action);
  check(false, "Недостаточно прав", 403);
}
export function endSession(db, token) {
  db.run(
    "DELETE FROM sessions WHERE token_hash=? OR expires<=?",
    hash(token),
    Date.now(),
  );
}
export function signIn(db, oldToken, { name, password }) {
  check(typeof name === "string", "Укажите логин");
  db.login(name, password);
  const token = randomBytes(24).toString("hex");
  db.tx(() => {
    endSession(db, oldToken);
    db.run(
      "INSERT INTO sessions VALUES (?,?,?)",
      hash(token),
      name,
      Date.now() + 3600000,
    );
  });
  return token;
}
