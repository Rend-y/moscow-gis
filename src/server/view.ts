import type { Store } from "./store.ts";
import { Problem } from "./validation.ts";
import type { PortalView } from "../shared/types.ts";
import { catalog } from "./session.ts";
export function view(
  db: Store,
  params: URLSearchParams,
  token?: string,
): PortalView {
  const viewer = catalog(db, token);
  const layer =
    viewer.layers.find((row) => row.id === Number(params.get("layer"))) ||
    viewer.layers[0];
  const q = params.get("q") || "";
  let bbox = params.get("bbox") || "";
  let result: PortalView["result"] = { features: [], version: null },
    message = "";
  if (layer?.current) {
    try {
      result = db.search(layer.id, q, bbox);
    } catch (error) {
      if (!(error instanceof Problem) || error.status !== 400) throw error;
      message = error.message;
      bbox = "";
      result = db.search(layer.id, q, bbox);
    }
  }
  return { viewer, layer: layer?.id || 0, q, bbox, result, message };
}
