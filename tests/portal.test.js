import { atlasChecks } from "./atlas.test.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/server/store.ts";
import { launch } from "../scripts/launch.js";
const data = (f) =>
  JSON.parse(fs.readFileSync(process.cwd() + "/data/" + f + ".geojson"));
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gis-test-"));
  const file = path.join(dir, "check.sqlite"),
    db = new Store(file);
  db.init();
  const code = crypto.randomUUID();
  const password = crypto.randomUUID();
  const server = await launch({ GIS_DB: file, GIS_SETUP_CODE: code });
  let cookie = "",
    i = 0;
  const eq = (description, x, y) => {
    assert.deepEqual(x, y);
    console.log("OK", ++i, description);
  };
  async function req(route, body, code = 200, method = body ? "POST" : "GET") {
    const r = await fetch(server.url + route, {
      method,
      headers: { cookie, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status !== code)
      throw Error(
        route +
          " " +
          r.status +
          " вместо " +
          code +
          " " +
          (await r.text()).slice(0, 200),
      );
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const value = await r.json();
    if (code >= 400) eq(route + " HTTP " + code, Boolean(value.error), true);
    return value;
  }
  const login = (login) => req("/api/auth/login", { login, password });
  const assign = (name, role, status = 200) =>
    req(
      "/api/admin/users/" + encodeURIComponent(name) + "/role",
      { role },
      status,
      "PATCH",
    );
  const register = (login) =>
    req("/api/auth/register", { login, password }, 201);
  const load = (d, code) => req("/api/import", { layer: 1, data: d }, code);
  const count = async (q = "") =>
    (await req("/api/features?layer=1" + q)).features.length;
  const pub = (v) => req("/api/publish", { layer: 1, version: v });
  async function html(route) {
    const res = await fetch(server.url + route, { headers: { cookie } });
    assert.equal(res.status, 200);
    const text = await res.text();
    return text
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<!--.*?-->/g, "");
  }
  try {
    const legacy = new Store(":memory:");
    legacy.init();
    legacy.run("INSERT INTO users VALUES ('old','salt:hash','admin')");
    legacy.run(
      "INSERT INTO sessions VALUES ('old-session','old',?)",
      Date.now() + 10000,
    );
    legacy.init();
    eq(
      "Переход со старой базы сохраняет точки и отключает общие записи",
      [
        legacy.search(1, "").features.length,
        legacy.one("SELECT credential FROM users WHERE login='old'").credential,
        legacy.all("SELECT * FROM sessions").length,
      ],
      [8, "!", 0],
    );
    legacy.db.close();
    const page = await html("/");
    const view = await req("/api/view?layer=2&q=Чехова");
    eq(
      "Nuxt: слой и выбранный объект",
      [
        view.layer,
        view.result.version,
        view.result.features.map((f) => f.properties.code),
      ],
      [2, 2, ["B04"]],
    );
    eq(
      "Область и название через API страницы",
      (
        await req("/api/view?layer=1&q=парк&bbox=37.58,55.71,37.61,55.74")
      ).result.features.map((f) => f.properties.code),
      ["P01"],
    );
    eq(
      "Пустая выборка",
      (await req("/api/view?q=неизвестный")).result.features.length,
      0,
    );
    eq(
      "Закрытая операция без сеанса",
      (await fetch(server.url + "/api/admin/users")).status,
      401,
    );
    eq(
      "Страница выдаётся без общего кеша",
      (await fetch(server.url)).headers
        .get("cache-control")
        ?.includes("no-store"),
      true,
    );
    eq(
      "Запрет изменения с другого сайта",
      (
        await fetch(server.url + "/api/auth/logout", {
          method: "POST",
          headers: {
            origin: "https://example.org",
            "content-type": "application/json",
          },
          body: "{}",
        })
      ).status,
      403,
    );

    eq(
      "SSR: первый ответ содержит точки и каталог",
      page.includes("Парк Горького") &&
        page.includes("Библиотеки") &&
        page.includes("Аптекарский огород"),
      true,
    );
    const library = await html("/?layer=2&q=Чехова");
    eq(
      "SSR: результат поиска до гидратации",
      library.includes("Чехова") &&
        !library.includes("Парк Горького") &&
        !library.includes("детская библиотека"),
      true,
    );
    eq(
      "SSR: неверные границы",
      (await html("/?bbox=1,2")).includes("Проверьте границы"),
      true,
    );
    eq("Отдельный маршрут API", (await req("/api/catalog")).layers.length, 2);
    eq(
      "Москва: парки",
      (await req("/api/features?layer=1&q=парк")).features.map(
        (f) => f.properties.name,
      ),
      ["Парк Горького", "Парк «Зарядье»", "Парк «Сокольники»"],
    );
    eq(
      "Москва: библиотеки",
      (await req("/api/features?layer=2")).features.length,
      4,
    );
    eq("Карта Москвы", (await req("/moscow.json")).tiles.length, 66);
    eq("Исходный слой", await count(), 8);
    eq("Регистр", await count("&q=ПАРК"), 3);
    eq(
      "Граница",
      await count("&bbox=37.600241,55.727095,37.600241,55.727095"),
      1,
    );
    eq(
      "Уточнение R-tree",
      await count("&bbox=37.6002411,55.727095,37.605,55.731"),
      0,
    );
    eq(
      "Область и название",
      await count("&bbox=37.58,55.71,37.61,55.74&q=Парк"),
      1,
    );
    await req("/api/features?layer=1&bbox=37.65,55.72,37.59,55.78", null, 400);
    await req("/api/export?layer=1&v=1", null, 401);
    eq("Анонимный сеанс", await req("/api/auth/me"), {
      user: null,
      role: "visitor",
      setupNeeded: true,
    });
    const credentials = { login: "admin", password };
    await req("/api/auth/setup", { ...credentials, code: "invalid" }, 403);
    await req("/api/auth/register", { ...credentials, role: "admin" }, 400);
    await req("/api/auth/register", { ...credentials, password: "x" }, 400);
    await req("/api/auth/register", { ...credentials, login: "a/b" }, 400);
    eq(
      "Первый администратор",
      (await req("/api/auth/setup", { ...credentials, code }, 201)).role,
      "admin",
    );
    await req("/api/auth/setup", { ...credentials, code }, 409);
    await req("/api/auth/register", { ...credentials, login: "Admin" }, 409);
    await assign("admin", "visitor", 409);
    await assign("unknown", "operator", 404);
    const owner = cookie;
    cookie = "";
    eq("Регистрация без повышенных прав", await register("Читатель"), {
      user: "читатель",
      role: "visitor",
      setupNeeded: false,
    });
    const reader = cookie;
    await req("/api/admin/users", null, 403);
    await assign("читатель", "admin", 403);
    await req("/api/jobs?layer=1", null, 403);
    await req("/api/export?layer=1&v=1", null, 403);
    cookie = "";
    await register("analyst");
    await register("operator");
    const original = cookie;
    await login("operator");
    eq("После входа идентификатор сеанса изменён", cookie !== original, true);
    await req(
      "/api/auth/login",
      { ...credentials, password: crypto.randomUUID() },
      401,
    );
    cookie = owner;
    const accounts = await req("/api/admin/users");
    eq(
      "Публичные поля списка",
      accounts.map((a) => Object.keys(a)),
      Array(4).fill(["login", "role"]),
    );
    eq(
      "Разные соли",
      db.one(
        "SELECT count(DISTINCT credential) n FROM users WHERE credential!='!'",
      ).n,
      4,
    );
    await assign("operator", "invalid", 400);
    await assign("analyst", "analyst");
    await assign("operator", "operator");
    await assign("читатель", "analyst");
    cookie = reader;
    eq(
      "Обновление роли в открытом сеансе",
      (await req("/api/auth/me")).role,
      "analyst",
    );
    await req("/api/export?layer=1&v=1");
    cookie = owner;
    await assign("читатель", "visitor");
    cookie = reader;
    await req("/api/export?layer=1&v=1", null, 403);
    await req("/api/auth/logout", {});
    cookie = reader;
    eq("Отозванный сеанс", (await req("/api/auth/me")).user, null);
    await login("читатель");
    db.run("UPDATE sessions SET expires=0 WHERE login='читатель'");
    eq("Истёкший сеанс", (await req("/api/auth/me")).user, null);
    cookie = owner;
    eq(
      "Администратор видит задания",
      (await req("/api/jobs?layer=1")).length,
      1,
    );
    eq(
      "Администратор выгружает слой",
      (await req("/api/export?layer=1&v=1")).features.length,
      8,
    );
    await req("/api/admin/audit?from=2026-02-31", null, 400);
    await req("/api/jobs/9999", null, 404);
    await login("analyst");
    eq(
      "Экспорт",
      (await req("/api/export?layer=1&v=1&q=парк")).features.length,
      3,
    );
    await req("/api/export?layer=1&v=1&q=нет", null, 404);
    await load(data("02-fixed"), 403);
    await login("operator");
    await req("/api/export?layer=1&v=1", null, 403);
    eq(
      "SSR: сессия оператора",
      (await html("/")).includes("Версии и загрузка"),
      true,
    );
    await load({ features: [] }, 400);
    const bad = await load(data("01-errors"));
    eq(
      "Два дефекта",
      [bad.status, ...bad.issues.map((x) => x.row)],
      ["REJECTED", 2, 3],
    );
    eq("Протокол", (await req("/api/jobs/" + bad.id)).issues, bad.issues);
    eq("После отказа", await count(), 8);
    const dup = data("02-fixed");
    dup.features[1].properties.code = "T01";
    dup.features[1].geometry.coordinates = [181, 0];
    eq(
      "Две причины у одной строки",
      (await load(dup)).issues.map((x) => x.row),
      [2, 2],
    );
    const good = await load(data("02-fixed"));
    eq(
      "Версия без публикации",
      [good.status, good.version, await count()],
      ["SAVED", 3, 8],
    );
    await req("/api/publish", { layer: 1, version: 2 }, 400);
    await pub(good.version);
    eq(
      "SSR: смена содержимого после публикации",
      (await html("/")).includes("T03"),
      true,
    );
    eq("Выдан новый состав", await count(), 3);
    const warn = await load(data("03-warning"));
    eq(
      "Предупреждение",
      [warn.status, warn.issues[0].warning],
      ["SAVED", true],
    );
    const before = () =>
      ["points", "versions", "boxes"]
        .map((t) => db.one("SELECT count(*) n FROM " + t).n)
        .concat(db.one("SELECT current FROM layers WHERE id=1").current);
    const snapshot = before();
    assert.deepEqual(snapshot, [18, 4, 18, 3]);
    db.db.exec(
      "CREATE TRIGGER stop BEFORE INSERT ON points WHEN new.code='T02' " +
        "BEGIN SELECT RAISE(ABORT,'Test'); END;",
    );
    const failed = await load(data("02-fixed"));
    eq("Откат", [failed.status, ...before()], ["FAILED", ...snapshot]);
    db.db.exec("DROP TRIGGER stop");
    await pub(null);
    await req("/api/features?layer=1", null, 404);
    await pub(1);
    eq("Возврат", await count(), 8);
    await login("analyst");
    await req("/api/export?layer=1&v=3", null, 409);
    await login("admin");
    await assign("читатель", "analyst");
    eq("Аудит", (await req("/api/admin/audit?action=Права")).length, 5);
    await login("читатель");
    eq("Назначение роли", (await req("/api/catalog")).role, "analyst");
    await req("/api/auth/logout", {});
    eq(
      "SSR: выход из учётной записи",
      (await html("/")).includes("Скачать GeoJSON"),
      false,
    );
    await req("/api/admin/users", null, 401);
    await atlasChecks({ server, req, login, eq, cookie: () => cookie });
    db.db.close();
    const re = new Store(file);
    eq("После перезапуска", re.search(1, "", "").features.length, 8);
    eq("Внешние ключи", re.all("PRAGMA foreign_key_check"), []);
    eq("Целостность", re.one("PRAGMA integrity_check").integrity_check, "ok");
    re.db.close();
    console.log("Пройдено проверок", i);
  } finally {
    await server.close();
    if (db.db.isOpen) db.db.close();
    const temp = file + ".atlas";
    if (fs.existsSync(temp)) {
      for (const name of fs.readdirSync(temp))
        if (/^[0-9a-f-]+[.]sqlite([.](input|tmp))?$/.test(name))
          fs.unlinkSync(path.join(temp, name));
      fs.rmdirSync(temp);
    }
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
