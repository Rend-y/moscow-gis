import { endpoint } from "../../http.ts";
import type { Account } from "../../../shared/types.ts";
export default endpoint(({ db, permit }) => {
  permit("admin");
  return db.all<Account>(
    "SELECT login,role FROM users WHERE credential!='!' ORDER BY login",
  );
});
