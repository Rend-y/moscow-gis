import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import type { SQLInputValue, SQLOutputValue } from "node:sqlite";
import type { Job, Collection, PointRow } from "../shared/types.ts";

import { check, validate, bounds } from "./validation.ts";
class Store {
  readonly db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA busy_timeout=5000");
    this.db.exec(
      fs.readFileSync(process.cwd() + "/src/server/schema.sql", "utf8"),
    );
    this.db.function("fold", (s) => String(s).toLowerCase());
  }
  one<T = Record<string, SQLOutputValue>>(
    sql: string,
    ...a: SQLInputValue[]
  ): T | undefined {
    return this.db.prepare(sql).get(...a) as T | undefined;
  }
  all<T = Record<string, SQLOutputValue>>(
    sql: string,
    ...a: SQLInputValue[]
  ): T[] {
    return this.db.prepare(sql).all(...a) as T[];
  }
  run(sql: string, ...a: SQLInputValue[]) {
    return Number(this.db.prepare(sql).run(...a).lastInsertRowid);
  }
  tx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  log(actor: string, action: string, detail: string) {
    this.run(
      "INSERT INTO audit(actor,action,detail) VALUES(?,?,?)",
      actor,
      action,
      String(detail),
    );
  }
  init() {
    if (this.one("SELECT id FROM layers")) {
      // Retire the shared demo accounts used in earlier databases.
      if (this.one("SELECT 1 FROM users WHERE credential LIKE '%:%'"))
        this.tx(() => {
          this.run("DELETE FROM sessions");
          this.run(
            "UPDATE users SET credential='!', role='visitor' WHERE credential LIKE '%:%'",
          );
        });
      return;
    }
    this.tx(() => {
      this.run("INSERT INTO users VALUES('system','!','visitor')");
      this.run("INSERT INTO layers(title) VALUES('Парки'),('Библиотеки')");
    });
    for (const [id, file] of [
      [1, "parks"],
      [2, "books"],
    ] as const) {
      const data = JSON.parse(
        fs.readFileSync(process.cwd() + "/data/" + file + ".geojson", "utf8"),
      );
      const r = this.load("system", id, data);
      check(r.version, "Ошибка начальных данных", 500);
      this.publish("system", id, r.version);
    }
  }
  load(actor: string, layer: number, data: unknown) {
    const { issues, points, total } = validate(data);
    const jobFor = (status: Job["status"]): Job => {
      const id = this.run(
        "INSERT INTO jobs(layer,author,status,issues,total) " +
          "VALUES(?,?,?,?,?)",
        layer,
        actor,
        status,
        JSON.stringify(issues),
        total,
      );
      this.log(actor, status, "Слой " + layer + ", задание " + id);
      return { id, status, issues };
    };
    if (issues.some((e) => !e.warning))
      return this.tx(() => jobFor("REJECTED"));
    try {
      return this.tx(() => {
        const job = jobFor("SAVED");
        job.version = this.run(
          "INSERT INTO versions(layer,job) VALUES(?,?)",
          layer,
          job.id,
        );
        const insert = this.db.prepare(
          "INSERT INTO points" +
            "(version,code,name,note,x,y) VALUES(?,?,?,?,?,?)",
        );
        for (const p of points)
          insert.run(job.version, p.code, p.name, p.note, p.x, p.y);
        return job;
      });
    } catch {
      issues.push({
        row: 0,
        msg: "Сбой записи, изменения отменены",
        warning: false,
      });
      return this.tx(() => jobFor("FAILED"));
    }
  }
  publish(actor: string, layer: number, version: number | null) {
    this.tx(() => {
      const old = this.one("SELECT current FROM layers WHERE id=?", layer);
      check(
        old &&
          (version === null ||
            this.one(
              "SELECT id FROM versions WHERE layer=? AND id=?",
              layer,
              version,
            )),
        "Версия не принадлежит слою",
      );
      this.run("UPDATE layers SET current=? WHERE id=?", version, layer);
      this.log(
        actor,
        "Публикация",
        "Слой " +
          layer +
          ": " +
          (old.current ?? "—") +
          " → " +
          (version ?? "—"),
      );
    });
  }
  search(
    layer: number,
    q: string,
    box?: string | null,
    index = Boolean(box),
  ): Collection {
    const v = this.one<{ current: number | null }>(
      "SELECT current FROM layers WHERE id=?",
      layer,
    )?.current;
    check(v, "Слой не опубликован", 404);
    const [w, s, e, n] = bounds(box);
    const query = index
      ? "boxes b CROSS JOIN points p ON p.id=b.id WHERE " +
        "b.x2>=? AND b.x1<=? AND b.y2>=? AND b.y1<=? AND "
      : "points p WHERE ";
    const args = index ? [w, e, s, n] : [];
    const rows = this.all<PointRow>(
      "SELECT p.* FROM " +
        query +
        "p.version=? AND " +
        "p.x BETWEEN ? AND ? AND p.y BETWEEN ? AND ? " +
        "AND instr(fold(p.name),?)>0 ORDER BY p.code",
      ...args,
      v,
      w,
      e,
      s,
      n,
      q.trim().toLowerCase(),
    );
    return {
      type: "FeatureCollection",
      version: v,
      features: rows.map((p) => ({
        type: "Feature",
        id: p.id,
        properties: { code: p.code, name: p.name, note: p.note },
        geometry: { type: "Point", coordinates: [p.x, p.y] },
      })),
    };
  }
}
export { Store };
