import {
  defineEventHandler,
  getCookie,
  getRequestHeader,
  getRequestURL,
  setCookie,
  setResponseHeader,
  setResponseStatus,
} from "h3";
import { database } from "../database.js";
import { dispatch } from "../api.js";
import { view } from "../view.js";
import { check } from "../validation.js";

async function readJson(event) {
  const origin = getRequestHeader(event, "origin");
  const host = getRequestHeader(event, "host");
  check(
    !origin || origin === "http://" + host || origin === "https://" + host,
    "Неверный источник",
    403,
  );
  check(
    getRequestHeader(event, "content-type")?.split(";")[0] ===
      "application/json",
    "Ожидается JSON",
    415,
  );
  const parts = [];
  let bytes = 0;
  for await (const chunk of event.node.req) {
    bytes += chunk.length;
    check(bytes <= 4194304, "Запрос больше 4 МиБ", 413);
    parts.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    check(false, "Ошибка JSON");
  }
  check(
    body && typeof body === "object" && !Array.isArray(body),
    "Нужен объект",
  );
  return body;
}

export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "private, no-store");
  try {
    const { pathname, searchParams } = getRequestURL(event);
    const op = pathname.split("/").pop();
    const token = getCookie(event, "sid");
    check(
      ["GET", "POST"].includes(event.method),
      "Метод не поддерживается",
      405,
    );
    const body = event.method === "POST" ? await readJson(event) : null;
    const db = database();
    if (!body && op === "view") return view(db, searchParams, token);
    const result = dispatch(db, op, searchParams, body, token);
    if (result.geo)
      setResponseHeader(
        event,
        "Content-Type",
        "application/geo+json; charset=utf-8",
      );
    if (result.filename)
      setResponseHeader(
        event,
        "Content-Disposition",
        'attachment; filename="' + result.filename + '"',
      );
    if (result.token !== undefined)
      setCookie(event, "sid", result.token, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        maxAge: result.token ? 3600 : 0,
      });
    return result.data ?? { ok: true };
  } catch (error) {
    if (!error.status) console.error(error);
    setResponseStatus(event, error.status || 500);
    return { error: error.status ? error.message : "Внутренняя ошибка" };
  }
});
