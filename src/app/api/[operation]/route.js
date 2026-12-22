import { NextResponse } from "next/server";
import { database } from "../../../server/database";
import { dispatch } from "../../../server/api";
import { check } from "../../../server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readJson(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  check(
    !origin || origin === "http://" + host || origin === "https://" + host,
    "Неверный источник",
    403,
  );
  check(
    request.headers.get("content-type")?.split(";")[0] === "application/json",
    "Ожидается JSON",
    415,
  );
  const parts = [];
  let bytes = 0;
  if (request.body)
    for await (const chunk of request.body) {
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

async function handler(request, { params }) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    check(
      /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(
        request.headers.get("host"),
      ),
      "Ожидается локальный адрес",
      403,
    );
    const { operation } = await params;
    const token = request.cookies.get("sid")?.value;
    const body = request.method === "POST" ? await readJson(request) : null;
    const result = dispatch(
      database(),
      operation,
      request.nextUrl.searchParams,
      body,
      token,
    );
    if (result.geo)
      headers["Content-Type"] = "application/geo+json; charset=utf-8";
    if (result.filename)
      headers["Content-Disposition"] =
        'attachment; filename="' + result.filename + '"';
    const response = NextResponse.json(result.data ?? { ok: true }, {
      headers,
    });
    if (result.token !== undefined) {
      response.cookies.set("sid", result.token, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        maxAge: result.token ? 3600 : 0,
      });
    }
    return response;
  } catch (error) {
    if (!error.status) console.error(error);
    return NextResponse.json(
      { error: error.status ? error.message : "Внутренняя ошибка" },
      { status: error.status || 500, headers },
    );
  }
}
export { handler as GET, handler as POST };
