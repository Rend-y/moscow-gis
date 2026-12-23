import { setResponseStatus } from "h3";
import { endpoint } from "../../http.ts";
import { upload } from "../../atlas.ts";
export default endpoint(async ({ db, params, event, permit }) => {
  const result = await upload(
    db,
    event,
    permit("operator"),
    params.get("name") || "",
  );
  setResponseStatus(event, 202);
  return result;
});
