import { catalog } from "./session.js";
export function view(db, params, token) {
  const viewer = catalog(db, token);
  const layer =
    viewer.layers.find((row) => row.id === Number(params.get("layer"))) ||
    viewer.layers[0];
  const q = params.get("q") || "";
  let bbox = params.get("bbox") || "";
  let result = { features: [], version: null },
    message = "";
  if (layer?.current) {
    try {
      result = db.search(layer.id, q, bbox);
    } catch (error) {
      if (error.status !== 400) throw error;
      message = error.message;
      bbox = "";
      result = db.search(layer.id, q, bbox);
    }
  }
  return { viewer, layer: layer?.id || 0, q, bbox, result, message };
}
