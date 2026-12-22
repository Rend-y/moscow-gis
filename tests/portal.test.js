import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/server/store.js";
import { launch } from "../scripts/launch.js";
const data = (f) =>
  JSON.parse(fs.readFileSync(process.cwd() + "/data/" + f + ".geojson"));
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gis-test-"));
  const file = path.join(dir, "check.sqlite"),
    db = new Store(file);
  db.init();
  const server = await launch({ GIS_DB: file });
  let cookie = "",
    i = 0;
  const eq = (description, x, y) => {
    assert.deepEqual(x, y);
    console.log("OK", ++i, description);
  };
  async function req(route, body, code = 200) {
    const r = await fetch(server.url + route, {
      method: body ? "POST" : "GET",
      headers: { cookie, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(r.status, code, route);
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const value = await r.json();
    if (code !== 200) eq(route + " HTTP " + code, Boolean(value.error), true);
    return value;
  }
  const login = (name) => req("/login", { name, password: name + "-8" });
  const load = (d, code) => req("/import", { layer: 1, data: d }, code);
  const count = async (q = "") =>
    (await req("/features?layer=1" + q)).features.length;
  const pub = (v) => req("/publish", { layer: 1, version: v });
  async function html(route) {
    const res = await fetch(server.url + route, { headers: { cookie } });
    assert.equal(res.status, 200);
    const text = await res.text();
    return text
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<!--.*?-->/g, "");
  }
  try {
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
      (await fetch(server.url + "/api/admin")).status,
      403,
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
        await fetch(server.url + "/api/logout", {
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
      (await req("/features?layer=1&q=парк")).features.map(
        (f) => f.properties.name,
      ),
      ["Парк Горького", "Парк «Зарядье»", "Парк «Сокольники»"],
    );
    eq(
      "Москва: библиотеки",
      (await req("/features?layer=2")).features.length,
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
    await req("/features?layer=1&bbox=37.65,55.72,37.59,55.78", null, 400);
    await req("/export?layer=1&v=1", null, 403);
    await req("/login", { name: "admin", password: "x" }, 401);
    await login("analyst");
    eq("Экспорт", (await req("/export?layer=1&v=1&q=парк")).features.length, 3);
    await req("/export?layer=1&v=1&q=нет", null, 404);
    await load(data("02-fixed"), 403);
    await login("operator");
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
    eq("Протокол", (await req("/report?id=" + bad.id)).issues, bad.issues);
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
    await req("/publish", { layer: 1, version: 2 }, 400);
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
    await req("/features?layer=1", null, 404);
    await pub(1);
    eq("Возврат", await count(), 8);
    await login("analyst");
    await req("/export?layer=1&v=3", null, 409);
    await login("admin");
    await req("/role", { role: "analyst" });
    eq("Аудит", (await req("/admin?action=Права")).log.length, 1);
    await login("guest");
    eq("Назначение роли", (await req("/catalog")).role, "analyst");
    await req("/logout", {});
    eq(
      "SSR: выход из учётной записи",
      (await html("/")).includes("Скачать GeoJSON"),
      false,
    );
    await req("/admin", null, 403);
    db.db.close();
    const re = new Store(file);
    eq("После перезапуска", re.search(1, "", "").features.length, 8);
    eq("Внешние ключи", re.all("PRAGMA foreign_key_check"), []);
    eq("Целостность", re.one("PRAGMA integrity_check").integrity_check, "ok");
    re.db.close();
    console.log(i, "проверок пройдено");
  } finally {
    await server.close();
    if (db.db.isOpen) db.db.close();
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
