import { Store } from "./store.js";
import path from "node:path";

export function database() {
  if (!globalThis.moscowStore) {
    const db = new Store(
      process.env.GIS_DB || path.join(process.cwd(), "moscow.sqlite"),
    );
    db.init();
    globalThis.moscowStore = db;
  }
  return globalThis.moscowStore;
}
