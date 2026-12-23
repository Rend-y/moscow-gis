import { endpoint, json, positiveId } from "../../http.ts";
import { publish } from "../../atlas.ts";
export default endpoint(async ({ db, event, permit }) => {
  const { id } = await json(event, ["id"]);
  publish(db, positiveId(id), permit("operator"));
  return { ok: true };
});
