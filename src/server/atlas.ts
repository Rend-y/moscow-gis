import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getRequestHeader, type H3Event } from "h3";
import type { Store } from "./store.ts";
import type { AtlasQuery, Dataset, Summary } from "../shared/atlas.ts";
import { check, Problem } from "./validation.ts";
import { json, positiveId } from "./http.ts";
import { requireRole } from "./session.ts";
type Row = Omit<Dataset, "summary"> & {
  summary: string | null;
  filename: string;
};
const folder = () =>
  path.resolve((process.env.GIS_DB || "moscow.sqlite") + ".atlas");
function filename(row: Row) {
  return path.join(folder(), row.filename);
}
export function list(db: Store, all: boolean): Dataset[] {
  return db
    .all<Row>(
      "SELECT * FROM datasets " +
        (all ? "" : "WHERE published=1") +
        " ORDER BY id DESC",
    )
    .map((r) => ({
      id: r.id,
      state: r.state,
      name: r.name,
      summary: r.summary ? JSON.parse(r.summary) : null,
      progress: r.progress,
      published: r.published,
      stamp: r.stamp,
    }));
}
function rowFor(db: Store, id: number) {
  const row = db.one<Row>("SELECT * FROM datasets WHERE id=?", id);
  check(
    row && row.state === "ready" && fs.existsSync(filename(row)),
    "Снимок недоступен",
    404,
  );
  return row;
}
export function publish(db: Store, id: number, actor: string) {
  db.tx(() => {
    const row = rowFor(db, id);
    db.run("UPDATE datasets SET published=0 WHERE published=1");
    db.run("UPDATE datasets SET published=1 WHERE id=?", id);
    db.log(actor, "Карта по тегам", "№ " + id + " · " + row.name);
  });
}
export function worker<T>(
  request: { path: string; format?: string; query?: AtlasQuery },
  update?: (s: string) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const child = fork(path.resolve(".ingest/worker.cjs"), [], {
      execArgv: [],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    child.on(
      "message",
      ({
        progress,
        result,
        error,
      }: {
        progress?: string;
        result?: T;
        error?: string;
      }) => {
        if (progress) update?.(progress);
        else {
          if (result) resolve(result);
          else reject(new Problem(error || "Ошибка чтения файла", 422));
          if (child.connected) child.disconnect();
        }
      },
    );
    child.once("error", reject);
    child.once("close", () =>
      reject(new Problem("Процесс обработки остановился", 422)),
    );
    child.send(request);
  });
}
let active = false;
export async function upload(
  db: Store,
  event: H3Event,
  actor: string,
  name: string,
) {
  const origin = getRequestHeader(event, "origin");
  check(
    !origin || origin === "http://" + getRequestHeader(event, "host"),
    "Неверный источник",
    403,
  );
  check(
    getRequestHeader(event, "content-type") === "application/octet-stream",
    "Ожидается поток файла",
    415,
  );
  const ext = path.extname(name).toLowerCase();
  check(
    name.length <= 255 &&
      [".geojson", ".json", ".osm", ".xml", ".pbf"].includes(ext),
    "Нужен GeoJSON, OSM XML или OSM PBF",
  );
  check(!active, "Уже идёт импорт", 409);
  const format =
    ext === ".pbf"
      ? "pbf"
      : ext === ".osm" || ext === ".xml"
        ? "xml"
        : "geojson";
  fs.mkdirSync(folder(), { recursive: true });
  const key = randomUUID() + ".sqlite";
  const dest = path.join(folder(), key),
    input = dest + ".input";
  const id = db.run(
    "INSERT INTO datasets(name,filename,author) VALUES(?,?,?)",
    name,
    key,
    actor,
  );
  active = true;
  const update = (s: string) =>
    db.run("UPDATE datasets SET progress=? WHERE id=?", s, id);
  const cleanup = (error?: unknown) => {
    active = false;
    if (error) {
      const reason =
        error instanceof Problem
          ? error.message
          : "Ошибка чтения или записи файла";
      db.run(
        "UPDATE datasets SET state='failed',progress=? WHERE id=?",
        reason.slice(0, 350),
        id,
      );
    }
    for (const file of [input, dest + ".tmp", ...(error ? [dest] : [])])
      if (fs.existsSync(file)) fs.unlink(file, () => {});
  };
  try {
    let size = 0;
    await pipeline(
      event.node.req,
      async function* (chunks: AsyncIterable<Buffer>) {
        for await (const chunk of chunks) {
          size += chunk.length;
          check(size <= 8 * 1024 ** 3, "Файл больше 8 ГиБ", 413);
          yield chunk;
        }
      },
      fs.createWriteStream(input, { flags: "wx" }),
    );
    check(size, "Пустой файл");
    update("Чтение файла");
    void worker<Summary>({ path: dest, format }, update)
      .then((summary) => {
        db.tx(() => {
          db.run(
            "UPDATE datasets SET state='ready',summary=?,progress='Готово' WHERE id=?",
            JSON.stringify(summary),
            id,
          );
          db.log(actor, "Импорт по тегам", name + " · " + summary.total);
        });
        cleanup();
      })
      .catch(cleanup);
    return { id };
  } catch (e) {
    cleanup(e);
    throw e;
  }
}
export async function selection(db: Store, event: H3Event, token?: string) {
  // A complete list of numeric IDs fits inside its serialized layer catalog.
  const catalog = db.one<{ bytes: number }>(
    "SELECT coalesce(max(octet_length(summary)),0) AS bytes FROM datasets WHERE state='ready'",
  );
  const { id, bbox, layers, q, tag, offset } = await json(
    event,
    ["id", "bbox", "layers", "q", "tag", "offset"],
    65536 + (catalog?.bytes ?? 0),
  );
  const row = rowFor(db, positiveId(id));
  if (!row.published) requireRole(db, token, "operator", "Предпросмотр");
  check(
    Array.isArray(bbox) &&
      bbox.length === 4 &&
      bbox.every(Number.isFinite) &&
      bbox[0] < bbox[2] &&
      bbox[1] < bbox[3],
    "Проверьте границы",
  );
  check(
    layers === null ||
      (Array.isArray(layers) && layers.every(Number.isSafeInteger)),
    "Проверьте слои",
  );
  check(
    typeof q === "string" &&
      typeof tag === "string" &&
      typeof offset === "number" &&
      Number.isSafeInteger(offset) &&
      offset >= 0,
    "Проверьте фильтры",
  );
  const query: AtlasQuery = {
    bbox: bbox as AtlasQuery["bbox"],
    layers,
    q: q.trim(),
    tag: tag.trim(),
    offset,
  };
  return { path: filename(row), query };
}
export const asStream = (items: AsyncIterable<string>) => Readable.from(items);
