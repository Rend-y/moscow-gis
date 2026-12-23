import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import type { Geometry, Position } from "geojson";
import type { Summary, Osm, LayerInfo, Tags } from "../shared/atlas.ts";
import { classify } from "./classify.ts";
import { readPbf } from "./pbf.ts";
import { readGeo, readXml } from "./readers.ts";
import {
  geometryBounds,
  expand,
  empty,
  pointOK,
  relation,
  way,
} from "./geometry.ts";
import { isObject } from "../server/validation.ts";
function open(file: string) {
  const db = new DatabaseSync(file);
  // Disposable, private database. The server exposes it only after successful close.
  db.exec(
    "PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA cache_size=-65536; PRAGMA temp_store=FILE; BEGIN",
  );
  return db;
}
export async function ingest(
  path: string,
  format: string,
  progress: (s: string) => void,
) {
  const file = path + ".input",
    tmp = path + ".tmp";
  const db = open(path);
  const s: Summary = {
    total: 0,
    skipped: 0,
    duplicates: 0,
    messages: [],
    bounds: empty(),
    layers: [],
  };
  const layers = new Map<string, LayerInfo>();
  let i = 0;
  function skip(message: string) {
    s.skipped++;
    if (s.messages.length < 12) s.messages.push(message.slice(0, 200));
  }
  try {
    db.exec(
      "CREATE TABLE features(id INTEGER PRIMARY KEY,code TEXT UNIQUE,layer INTEGER,name TEXT,tags TEXT,shape TEXT,search TEXT); CREATE VIRTUAL TABLE boxes USING rtree(id,w,e,s,n)",
    );
    const insert = db.prepare(
      "INSERT INTO features(code,layer,name,tags,shape,search) VALUES(?,?,?,?,?,?) ON CONFLICT(code) DO NOTHING",
    );
    const index = db.prepare("INSERT INTO boxes VALUES(?,?,?,?,?)");
    function save(code: string, tags: Tags, g: Geometry | null) {
      const b = g && geometryBounds(g);
      if (!b) {
        skip(code + " — нет полной геометрии WGS 84");
        return;
      }
      const info = classify(tags);
      const key = JSON.stringify([info.category, info.title]);
      let layer = layers.get(key);
      if (!layer) {
        if (layers.size >= 4095) {
          info.category = "Прочие объекты";
          info.title = "Другие значения";
        }
        const k = JSON.stringify([info.category, info.title]);
        layer = layers.get(k) ?? { ...info, id: layers.size + 1, count: 0 };
        layers.set(k, layer);
      }
      const name = String(
        tags["name:ru"] || tags.name || tags.title || tags.ref || code,
      );
      const result = insert.run(
        code,
        layer.id,
        name,
        JSON.stringify(tags),
        JSON.stringify(g),
        (name + " " + code).toLowerCase(),
      );
      if (!result.changes) {
        s.duplicates++;
        return;
      }
      index.run(result.lastInsertRowid, b[0], b[2], b[1], b[3]);
      expand(s.bounds, [b[0], b[1]]);
      expand(s.bounds, [b[2], b[3]]);
      layer.count++;
      s.total++;
    }
    const step = (title: string) => {
      if (++i % 25000 === 0)
        progress(title + " · " + i.toLocaleString("ru-RU"));
    };
    if (format === "geojson") {
      await readGeo(file, (v) => {
        step("Чтение GeoJSON");
        if (
          !isObject(v) ||
          v.type !== "Feature" ||
          (!isObject(v.properties) && v.properties != null)
        ) {
          skip("Строка " + i + " — нужен Feature");
          return;
        }
        const props = v.properties ?? {};
        const tags = isObject(props.tags) ? { ...props, ...props.tags } : props;
        const id = v.id ?? tags["@id"] ?? tags.id ?? tags.code;
        save(
          (typeof id === "string" || typeof id === "number") &&
            String(id).trim()
            ? String(id).trim()
            : "auto/" + i,
          tags,
          v.geometry as Geometry,
        );
      });
    } else {
      const scratch = open(tmp);
      try {
        scratch.exec(
          "CREATE TABLE nodes(id INTEGER PRIMARY KEY,x REAL,y REAL);CREATE TABLE ways(id INTEGER PRIMARY KEY,refs TEXT,tags TEXT);CREATE TABLE rels(id INTEGER PRIMARY KEY,item TEXT)",
        );
        const node = scratch.prepare(
            "INSERT OR IGNORE INTO nodes VALUES(?,?,?)",
          ),
          putWay = scratch.prepare("INSERT OR IGNORE INTO ways VALUES(?,?,?)"),
          putRel = scratch.prepare("INSERT OR IGNORE INTO rels VALUES(?,?)");
        function receive(v: Osm) {
          step("Чтение OSM");
          if (!Number.isSafeInteger(v.id) || !v.id) {
            skip("Нет идентификатора OSM");
            return;
          }
          if (v.type === "node") {
            const coords = [v.lon, v.lat];
            if (!pointOK(coords)) {
              skip("node/" + v.id + " — координаты");
              return;
            }
            if (!node.run(v.id, coords[0], coords[1]).changes) {
              s.duplicates++;
              return;
            }
            if (Object.keys(v.tags).length)
              save("node/" + v.id, v.tags, {
                type: "Point",
                coordinates: coords,
              });
          } else if (v.type === "way") {
            if (
              !putWay.run(v.id, JSON.stringify(v.refs), JSON.stringify(v.tags))
                .changes
            )
              s.duplicates++;
          } else if (!putRel.run(v.id, JSON.stringify(v)).changes)
            s.duplicates++;
        }
        if (format === "pbf") readPbf(file, receive);
        else await readXml(file, receive);
        scratch.exec("COMMIT");
        const getPoint = scratch.prepare("SELECT x,y FROM nodes WHERE id=?"),
          getWay = scratch.prepare("SELECT refs FROM ways WHERE id=?"),
          getRel = scratch.prepare("SELECT item FROM rels WHERE id=?");
        function point(id: number) {
          const row = getPoint.get(id);
          return row ? [Number(row.x), Number(row.y)] : undefined;
        }
        function line(raw: string) {
          const result: Position[] = [];
          for (const ref of JSON.parse(raw)) {
            const xy = point(ref);
            if (!xy) return [];
            result.push(xy);
          }
          return result.length >= 2 ? result : [];
        }
        progress("Сборка линий и контуров");
        i = 0;
        for (const row of scratch.prepare("SELECT * FROM ways").iterate()) {
          step("Обработано линий");
          const tags = JSON.parse(String(row.tags));
          if (Object.keys(tags).length)
            save("way/" + row.id, tags, way(line(String(row.refs)), tags));
        }
        progress("Сборка отношений");
        i = 0;
        const pending = new Set<number>();
        function resolve(type: string, id: number): Geometry | undefined {
          if (type === "node") {
            const xy = point(id);
            return xy ? { type: "Point", coordinates: xy } : undefined;
          }
          if (type === "way") {
            const row = getWay.get(id);
            const coords = row ? line(String(row.refs)) : [];
            return coords.length
              ? { type: "LineString", coordinates: coords }
              : undefined;
          }
          if (type !== "relation" || pending.has(id) || pending.size >= 12)
            return;
          const row = getRel.get(id);
          if (!row) return;
          pending.add(id);
          try {
            return relation(JSON.parse(String(row.item)), resolve) ?? undefined;
          } finally {
            pending.delete(id);
          }
        }
        for (const row of scratch.prepare("SELECT * FROM rels").iterate()) {
          step("Обработано отношений");
          const v: Osm = JSON.parse(String(row.item));
          if (Object.keys(v.tags).length)
            save("relation/" + v.id, v.tags, resolve("relation", v.id) ?? null);
        }
      } finally {
        scratch.close();
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      }
    }
    if (!s.total)
      throw Error(
        "Нет объектов с допустимой геометрией. " +
          (s.messages[0] || "Проверьте теги и формат файла."),
      );
    progress("Создание индекса");
    db.exec("CREATE INDEX by_layer ON features(layer); COMMIT; ANALYZE");
    s.layers = [...layers.values()]
      .filter((l) => l.count)
      .sort(
        (a, b) =>
          a.category.localeCompare(b.category, "ru") || b.count - a.count,
      );
    return s;
  } finally {
    db.close();
  }
}
