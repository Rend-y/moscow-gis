import { endpoint } from "../../http.ts";
import { identity } from "../../session.ts";
export default endpoint(({ db, token }) => identity(db, token));
