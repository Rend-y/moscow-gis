"use strict";
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const { randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");

const { check, validate, bounds } = require("./validation");
class Store {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA busy_timeout=5000");
    this.db.exec(
      fs.readFileSync(process.cwd() + "/src/server/schema.sql", "utf8"),
    );
    this.db.function("fold", (s) => s.toLowerCase());
  }
  one(sql, ...a) {
    return this.db.prepare(sql).get(...a);
  }
  all(sql, ...a) {
    return this.db.prepare(sql).all(...a);
  }
  run(sql, ...a) {
    return this.db.prepare(sql).run(...a).lastInsertRowid;
  }
  tx(fn) {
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
  log(actor, action, detail) {
    this.run(
      "INSERT INTO audit(actor,action,detail) VALUES(?,?,?)",
      actor,
      action,
      String(detail),
    );
  }
  init() {
    if (this.one("SELECT id FROM layers")) return;
    this.tx(() => {
      for (const name of ["admin", "analyst", "operator", "guest"]) {
        const salt = randomBytes(16).toString("hex");
        const key = scryptSync(name + "-8", salt, 32).toString("hex");
        this.run(
          "INSERT INTO users VALUES(?,?,?)",
          name,
          salt + ":" + key,
          name === "guest" ? "visitor" : name,
        );
      }
      this.run("INSERT INTO layers(title) VALUES('Парки'),('Библиотеки')");
    });
    for (const [id, file] of [
      [1, "parks"],
      [2, "books"],
    ]) {
      const data = JSON.parse(
        fs.readFileSync(process.cwd() + "/data/" + file + ".geojson"),
      );
      const r = this.load("operator", id, data);
      this.publish("operator", id, r.version);
    }
  }
  login(name, password) {
    const row = this.one("SELECT * FROM users WHERE login=?", name);
    check(row && typeof password === "string", "Ошибка входа", 401);
    const [salt, key] = row.credential.split(":");
    check(
      timingSafeEqual(Buffer.from(key, "hex"), scryptSync(password, salt, 32)),
      "Ошибка входа",
      401,
    );
    this.log(name, "Вход", row.role);
  }
  load(actor, layer, data) {
    const issues = validate(data),
      rows = data.features;
    const jobFor = (status) => {
      const id = this.run(
        "INSERT INTO jobs(layer,author,status,issues,total) " +
          "VALUES(?,?,?,?,?)",
        layer,
        actor,
        status,
        JSON.stringify(issues),
        rows.length,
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
        for (const f of rows) {
          const p = f.properties;
          insert.run(
            job.version,
            p.code.trim(),
            p.name.trim(),
            p.note?.trim() || "",
            ...f.geometry.coordinates,
          );
        }
        return job;
      });
    } catch (e) {
      issues.push({
        row: 0,
        msg: "Сбой записи, изменения отменены",
        warning: false,
      });
      return this.tx(() => jobFor("FAILED"));
    }
  }
  publish(actor, layer, version) {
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
  search(layer, q, box, index = Boolean(box)) {
    const v = this.one("SELECT current FROM layers WHERE id=?", layer)?.current;
    check(v, "Слой не опубликован", 404);
    const [w, s, e, n] = bounds(box);
    const query = index
      ? "boxes b CROSS JOIN points p ON p.id=b.id WHERE " +
        "b.x2>=? AND b.x1<=? AND b.y2>=? AND b.y1<=? AND "
      : "points p WHERE ";
    const args = index ? [w, e, s, n] : [];
    const rows = this.all(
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
module.exports = { Store };
