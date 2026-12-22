import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { check } from "./validation.ts";
import { needsSetup, acceptsSetup, closeSetup } from "./database.ts";
import { startSession } from "./session.ts";
import type { Store } from "./store.ts";
import { roles, type Account, type Role } from "../shared/types.ts";

export function normalizeLogin(value: unknown) {
  check(typeof value === "string", "Укажите логин");
  const login = value.trim().toLowerCase();
  check(
    /^[a-zа-яё0-9][a-zа-яё0-9._-]{2,31}$/u.test(login) && login !== "system",
    "Логин от 3 до 32 знаков, первая буква или цифра. Допустимы также точка, дефис и подчёркивание",
  );
  return login;
}
let pending = 0;
const failures = new Map<string, { count: number; until: number }>();
function limit(login: string) {
  const now = Date.now();
  for (const [key, f] of failures) if (f.until <= now) failures.delete(key);
  check(
    (failures.get(login)?.count ?? 0) < 8 && pending < 4,
    "Слишком много попыток. Повторите позже",
    429,
  );
}
async function derive(password: unknown, salt: string) {
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 128 &&
      password.trim().length > 0,
    "Пароль должен содержать от 10 до 128 знаков",
  );
  pending++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        password,
        salt,
        32,
        { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
        (err, key) => (err ? reject(err) : resolve(key)),
      ),
    );
  } finally {
    pending--;
  }
}
function fail(key: string, status: number, message: string): never {
  const item = failures.get(key) ?? { count: 0, until: Date.now() + 60000 };
  item.count++;
  failures.set(key, item);
  check(false, message, status);
}
type Fields = Record<string, unknown>;
export async function register(
  db: Store,
  fields: Fields,
  previous?: string,
  initial = false,
) {
  const login = normalizeLogin(fields.login);
  const role: Role = initial ? "admin" : "visitor";
  const key = initial ? "#setup" : login;
  limit(key);
  if (initial) {
    check(needsSetup(db), "Администратор уже создан", 409);
    if (!acceptsSetup(fields.code)) fail(key, 403, "Неверный код настройки");
  }
  const salt = randomBytes(16).toString("hex");
  const derived = await derive(fields.password, salt);
  const token = db.tx(() => {
    if (initial) check(needsSetup(db), "Администратор уже создан", 409);
    check(
      !db.one("SELECT 1 FROM users WHERE login=?", login),
      "Логин уже занят",
      409,
    );
    db.run(
      "INSERT INTO users(login,credential,role) VALUES(?,?,?)",
      login,
      ["scrypt", salt, derived.toString("hex")].join("$"),
      role,
    );
    db.log(login, initial ? "Создание администратора" : "Регистрация", role);
    return startSession(db, login, previous);
  });
  if (initial) closeSetup();
  return token;
}
export async function signIn(db: Store, fields: Fields, previous?: string) {
  const login = normalizeLogin(fields.login);
  limit(login);
  const row = db.one<Account & { credential: string }>(
    "SELECT * FROM users WHERE login=? AND credential!='!'",
    login,
  );
  const [, salt, key] = row?.credential.split("$") ?? [];
  const derived = await derive(
    fields.password,
    salt || "00000000000000000000000000000000",
  );
  if (!key || !timingSafeEqual(derived, Buffer.from(key, "hex")))
    fail(login, 401, "Неверный логин или пароль");
  failures.delete(login);
  return db.tx(() => {
    db.log(login, "Вход", "Сеанс открыт");
    return startSession(db, login, previous);
  });
}
export function changeRole(
  db: Store,
  actor: string,
  target: unknown,
  role: unknown,
): Account {
  const login = normalizeLogin(target);
  check(
    typeof role === "string" && Object.hasOwn(roles, role),
    "Неверная роль",
  );
  check(actor !== login, "Нельзя менять собственную роль", 409);
  return db.tx(() => {
    const user = db.one<Account>(
      "SELECT login,role FROM users WHERE login=? AND credential!='!'",
      login,
    );
    check(user, "Пользователь не найден", 404);
    if (user.role !== role) {
      db.run("UPDATE users SET role=? WHERE login=?", role, login);
      db.log(actor, "Права", login + ": " + user.role + " → " + role);
    }
    return { login, role: role as Role };
  });
}
