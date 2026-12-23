import { endpoint } from "../../http.ts";
import { selection, worker } from "../../atlas.ts";
import type { MapResult } from "../../../shared/atlas.ts";
export default endpoint(async ({ db, event, token }) =>
  worker<MapResult>(await selection(db, event, token)),
);
