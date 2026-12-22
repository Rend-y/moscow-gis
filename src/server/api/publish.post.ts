import { endpoint, json, positiveId } from "../http.ts";
export default endpoint(async ({ db, event, permit }) => {
  const { layer, version } = await json(event, ["layer", "version"]);
  db.publish(
    permit("operator"),
    positiveId(layer),
    version === null ? null : positiveId(version),
  );
  return { ok: true };
});
