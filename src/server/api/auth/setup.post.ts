import { setResponseStatus } from "h3";
import { endpoint, json, sessionResponse } from "../../http.ts";
import { register } from "../../accounts.ts";
export default endpoint(async ({ db, event, token }) => {
  const fields = await json(event, ["login", "password", "code"]);
  const sid = await register(db, fields, token, true);
  setResponseStatus(event, 201);
  return sessionResponse(event, db, sid);
});
