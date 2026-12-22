import { Store } from "../src/server/store.js";
import assert from "node:assert/strict";
import os from "node:os";
const db = new Store(":memory:");
db.init();
console.log(
  process.version,
  db.one("SELECT sqlite_version() s").s,
  os.cpus()[0].model,
);
for (const n of [100, 1000, 10000]) {
  const features = Array.from({ length: n }, (_, i) => ({
    type: "Feature",
    geometry: {
      type: "Point",
      coordinates: [
        37.57 + (i % 100) / 1000,
        55.71 + Math.floor(i / 100) / 1000,
      ],
    },
    properties: { code: String(i), name: "Точка сетки " + i, note: "Тест" },
  }));
  const r = db.load("operator", 1, { type: "FeatureCollection", features });
  assert.equal(r.status, "SAVED");
  db.publish("operator", 1, r.version);
  for (const area of [
    "37.57,55.71,37.5795,55.7195",
    "37.57,55.71,37.67,55.81",
  ]) {
    const run = (flag) => db.search(1, "", area, flag).features;
    assert.deepEqual(run(true), run(false));
    const a = [[], []];
    for (let i = 0; i < 60; i++)
      for (const ix of [i % 2, 1 - (i % 2)]) {
        const start = performance.now();
        run(!!ix);
        if (i >= 9) a[ix].push(performance.now() - start);
      }
    const stats = a.map((arr) => {
      arr.sort((x, y) => x - y);
      return [arr[25], arr[48]].map((v) => v.toFixed(3));
    });
    console.log(n, run(true).length, JSON.stringify(stats));
  }
}
db.db.close();
