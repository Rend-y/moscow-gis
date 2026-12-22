import { endpoint, json, positiveId } from "../http.ts";
import { check } from "../validation.ts";
export default endpoint(async ({ db, event, permit }) => {
  const { layer, data } = await json(event, ["layer", "data"], 4194304);
  const actor = permit("operator");
  const id = positiveId(layer);
  check(db.one("SELECT id FROM layers WHERE id=?", id), "Неизвестный слой");
  return db.load(actor, id, data);
});
