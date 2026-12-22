import { endpoint, json, sessionResponse } from "../../http.ts";
import { signIn } from "../../accounts.ts";
export default endpoint(async ({ db, event, token }) => {
  const fields = await json(event, ["login", "password"]);
  const sid = await signIn(db, fields, token);

  return sessionResponse(event, db, sid);
});
