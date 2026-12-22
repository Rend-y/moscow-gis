import { endpoint } from "../http.ts";
import { catalog } from "../session.ts";
export default endpoint(({ db, token }) => catalog(db, token));
