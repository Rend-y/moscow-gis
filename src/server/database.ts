import { Store } from "./store.ts";
import path from "node:path";
import { randomBytes } from "node:crypto";

let store: Store | undefined;
let setupCode = "";
export const needsSetup = (db: Store) =>
  !db.one("SELECT 1 FROM users WHERE role='admin' AND credential!='!'");
export function database() {
  if (!store) {
    const db = new Store(
      process.env.GIS_DB || path.join(process.cwd(), "moscow.sqlite"),
    );
    db.init();
    db.run(
      "UPDATE datasets SET state='failed',progress='Обработка прервана при перезапуске' WHERE state='reading'",
    );
    if (needsSetup(db)) {
      setupCode = process.env.GIS_SETUP_CODE || randomBytes(10).toString("hex");
      if (!process.env.GIS_SETUP_CODE)
        console.warn(
          "Код создания первого администратора (только для владельца):",
          setupCode,
        );
    }
    store = db;
  }
  return store;
}
export function acceptsSetup(code: unknown) {
  return !!setupCode && code === setupCode;
}
export function closeSetup() {
  setupCode = "";
}
