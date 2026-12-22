import {
  defineEventHandler,
  getCookie,
  getRequestHeader,
  getRequestURL,
  setCookie,
  setResponseHeader,
  setResponseStatus,
  type H3Event,
} from "h3";
import { database } from "./database.ts";
import type { Store } from "./store.ts";
import { identity, maxAge, requireRole } from "./session.ts";
import { check, isObject, Problem } from "./validation.ts";
import type { Role } from "../shared/types.ts";

interface Context {
  db: Store;
  event: H3Event;
  token?: string;
  params: URLSearchParams;
  permit: (role: Role) => string;
}
export function endpoint<T>(handle: (ctx: Context) => T | Promise<T>) {
  return defineEventHandler(async (event) => {
    try {
      const db = database(),
        token = getCookie(event, "sid");
      const { pathname, searchParams: params } = getRequestURL(event);
      return await handle({
        db,
        event,
        token,
        params,
        permit: (role) => requireRole(db, token, role, pathname),
      });
    } catch (error) {
      if (error instanceof Problem) {
        setResponseStatus(event, error.status);
        return { error: error.message };
      }
      console.error(error);
      setResponseStatus(event, 500);
      return { error: "Внутренняя ошибка" };
    }
  });
}
export async function json(event: H3Event, keys: string[], max = 8192) {
  const origin = getRequestHeader(event, "origin");
  check(
    !origin || origin === "http://" + getRequestHeader(event, "host"),
    "Неверный источник",
    403,
  );
  check(
    getRequestHeader(event, "content-type")?.split(";")[0] ===
      "application/json",
    "Ожидается JSON",
    415,
  );
  const parts: Buffer[] = [];
  let bytes = 0;
  for await (const part of event.node.req) {
    bytes += part.length;
    check(bytes <= max, "Слишком большой запрос", 413);
    parts.push(part);
  }
  let fields: unknown;
  try {
    fields = JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new Problem("Ошибка JSON", 400);
  }
  check(
    isObject(fields) &&
      Object.keys(fields).every((k) => keys.includes(k)) &&
      keys.every((k) => Object.hasOwn(fields, k)),
    "Проверьте поля запроса",
  );
  return fields;
}
export function sessionResponse(event: H3Event, db: Store, token: string) {
  setCookie(event, "sid", token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: token ? maxAge : 0,
  });
  return identity(db, token);
}
export function geo(event: H3Event) {
  setResponseHeader(
    event,
    "Content-Type",
    "application/geo+json; charset=utf-8",
  );
}
export function positiveId(value: unknown) {
  const n =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  check(
    typeof n === "number" && Number.isSafeInteger(n) && n > 0,
    "Неверный идентификатор",
  );
  return n;
}
