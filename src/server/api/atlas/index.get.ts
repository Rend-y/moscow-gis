import { endpoint } from "../../http.ts";
import { list } from "../../atlas.ts";
import { identity } from "../../session.ts";
export default endpoint(({ db, token }) =>
  list(db, ["admin", "operator"].includes(identity(db, token).role)),
);
