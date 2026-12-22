import { getRouterParam } from "h3";
import { endpoint, json } from "../../../../http.ts";
import { changeRole } from "../../../../accounts.ts";
export default endpoint(async ({ db, event, permit }) => {
  const { role } = await json(event, ["role"]);
  return changeRole(
    db,
    permit("admin"),
    getRouterParam(event, "login", { decode: true }),
    role,
  );
});
