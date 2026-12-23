import fs from "node:fs";
import { classify } from "../src/ingest/classify.ts";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
export async function atlasChecks({ server, req, login, eq, cookie }) {
  const send = (name, body = fs.readFileSync("data/" + name)) =>
    fetch(server.url + "/api/atlas/import?name=" + encodeURIComponent(name), {
      method: "POST",
      body,
      headers: { cookie: cookie(), "content-type": "application/octet-stream" },
    });
  async function upload(name, body) {
    const res = await send(name, body);
    assert.equal(res.status, 202);
    const { id } = await res.json();
    for (let i = 0; i < 200; i++) {
      const row = (await req("/api/atlas")).find((d) => d.id === id);
      if (row.state !== "reading") return row;
      await delay(80);
    }
    throw Error("Нет результата импорта");
  }
  eq("Импорт без входа", (await send("demo.osm")).status, 401);
  await login("analyst");
  eq("Аналитик не меняет снимок", (await send("demo.osm")).status, 403);
  await login("operator");
  eq(
    "Отказ для неподдерживаемого типа",
    (await send("data.txt", "x")).status,
    400,
  );
  const cases = [
    [{ building: "yes", amenity: "cafe;school" }, "Образование", "Школы"],
    [{ material: "iron", barrier: "fence" }, "Ограждения и преграды", "Заборы"],
    [{ entrance: "staircase", "addr:flats": "25-30" }, "Входы", "Подъезды"],
    [
      { type: "multipolygon", building: "apartments" },
      "Здания",
      "Многоквартирные дома",
    ],
    [
      { type: "restriction", restriction: "no_u_turn" },
      "Ограничения движения",
      "Разворот запрещён",
    ],
    [{ name: "Дом", "addr:housenumber": "13" }, "Адреса", "Номера домов"],
  ];
  for (const [tags, category, title] of cases) {
    const info = classify(tags);
    eq(
      "Классификация · " + title,
      [info.category, info.title],
      [category, title],
    );
    assert.deepEqual(
      classify(Object.fromEntries(Object.entries(tags).reverse())),
      info,
    );
  }
  const d = await upload("moscow-mixed.geojson");
  assert.equal(d.state, "ready", d.progress);
  const { summary: s, id } = d;
  eq(
    "Общее число объектов и слоёв",
    [s.total, s.layers.length, s.skipped],
    [18, 8, 0],
  );
  eq(
    "Распределение без потерь",
    s.layers.reduce((n, l) => n + l.count, 0),
    18,
  );
  eq(
    "Тематический слой для site",
    s.layers.some((l) => l.category === "Комплексы объектов"),
    true,
  );
  const base = {
    id,
    bbox: [37, 55, 38, 56],
    q: "",
    tag: "",
    layers: null,
    offset: 0,
  };
  const query = (args = {}, status = 200) =>
    req("/api/atlas/query", { ...base, ...args }, status);
  const result = await query();
  eq(
    "Разные геометрии",
    [...new Set(result.items.map((f) => f.geometry.type))].sort(),
    ["LineString", "Point", "Polygon"],
  );
  eq(
    "Приоритет над building",
    (await query({ tag: "building=yes" })).items[0].layer,
    s.layers.find((l) => l.title === "Школы").id,
  );
  eq("Фильтр по ключу", (await query({ tag: "access" })).count, 12);
  eq(
    "Два слоя",
    (
      await query({
        layers: s.layers
          .filter((l) => ["Школы", "Библиотеки"].includes(l.title))
          .map((l) => l.id),
      })
    ).count,
    5,
  );
  eq(
    "Тег и название",
    (await query({ q: "горького", tag: "access=yes" })).count,
    1,
  );
  eq("Пустое множество слоёв", (await query({ layers: [] })).count, 0);
  await login("analyst");
  await query({}, 403);
  eq("Скрытый снимок", (await req("/api/atlas")).length, 0);
  await login("operator");
  await req("/api/atlas/publish", { id });
  await login("analyst");
  const geo = await req("/api/atlas/export", {
    ...base,
    tag: "highway=footway",
  });
  eq(
    "Выгрузка исходной линии и тегов",
    [geo.features[0].geometry.type, geo.features[0].properties.highway],
    ["LineString", "footway"],
  );
  await login("operator");
  const xml = await upload("demo.osm"),
    pbf = await upload("demo.osm.pbf");
  assert.equal(xml.state, "ready", xml.progress);
  assert.equal(pbf.state, "ready", pbf.progress);
  eq("Узел, путь и отношение", xml.summary?.total, 3);
  eq("Совпадение XML и PBF", pbf.summary, xml.summary);
  eq(
    "Сборка контура из частей",
    (await query({ id: pbf.id, tag: "leisure=park" })).items[0].geometry.type,
    "MultiPolygon",
  );
  const bad = await upload("invalid.geojson", "{");
  eq("Повреждённый GeoJSON", bad.state, "failed");
  await req("/api/atlas/publish", { id: bad.id }, 404);
  const features = Array.from({ length: 12001 }, (_, i) => ({
    id: i,
    type: "Feature",
    properties: { amenity: "library", name: "Точка " + i },
    geometry: {
      type: "Point",
      coordinates: [
        37.58 + (i % 100) / 1000,
        55.7 + Math.floor(i / 100) / 1000,
      ],
    },
  }));
  const big = await upload(
    "grid.geojson",
    JSON.stringify({
      type: "FeatureCollection",
      features: [...features, features[1], { type: "Feature", geometry: null }],
    }),
  );
  eq(
    "Дубликат и пропуск",
    [big.summary?.duplicates, big.summary?.skipped],
    [1, 1],
  );
  const grid = await query({ id: big.id });
  eq(
    "Контроль суммы кластеров",
    [
      grid.count,
      grid.clusters.reduce((sum, c) => sum + c.n, 0),
      grid.items.length,
    ],
    [12001, 12001, 40],
  );
  eq(
    "Детализация при увеличении",
    (await query({ id: big.id, bbox: [37.579, 55.699, 37.5895, 55.7095] }))
      .items.length,
    100,
  );
  const many = await upload(
    "many.geojson",
    JSON.stringify({
      type: "FeatureCollection",
      features: Array.from({ length: 15000 }, (_, i) => ({
        ...features[0],
        id: i,
        properties: { custom_kind: "kind_" + i },
      })),
    }),
  );
  assert.equal(many.state, "ready", many.progress);
  const catalog = many.summary.layers;
  eq(
    "15 000 самостоятельных слоёв без переполнения",
    [
      catalog.length,
      new Set(catalog.map((l) => l.title)).size,
      catalog.every((l) => l.count === 1),
    ],
    [15000, 15000, true],
  );
  const last = catalog.find((l) => l.id === 15000);
  eq(
    "Выбор слоя за прежней границей",
    (await query({ id: many.id, layers: [last.id] })).items[0].tags.custom_kind,
    "kind_14999",
  );
  eq(
    "Большой список ID в запросе",
    (await query({ id: many.id, layers: catalog.slice(1).map((l) => l.id) }))
      .count,
    14999,
  );
  await req("/api/atlas/publish", { id: many.id });
  await login("analyst");
  const high = await req("/api/atlas/export", {
    ...base,
    id: many.id,
    layers: [last.id],
  });
  eq(
    "Экспорт последнего слоя",
    high.features.map((f) => f.properties.custom_kind),
    ["kind_14999"],
  );
  await login("operator");
  await req("/api/atlas/publish", { id: big.id });
  await req("/api/atlas/publish", { id });
  await req("/api/auth/logout", {});
  eq(
    "Откат общего снимка",
    (await req("/api/atlas")).map((d) => d.id),
    [id],
  );
  eq("Публичная карта", (await query()).count, 18);
  const html = await (await fetch(server.url + "/")).text();
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  eq(
    "Главная показывает опубликованный файл",
    body.includes('id="snapshot"') &&
      body.includes("moscow-mixed.geojson") &&
      !body.includes('id="atlasTab"') &&
      !body.includes('id="atlasFile"'),
    true,
  );
}
