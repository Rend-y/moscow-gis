import { endpoint } from "../http.ts";
import { view } from "../view.ts";
export default endpoint(({ db, params, token }) => view(db, params, token));
