import { endpoint, geo, positiveId } from "../http.ts";
export default endpoint(({ db, params, event }) => {
  const result = db.search(
    positiveId(params.get("layer")),
    params.get("q") || "",
    params.get("bbox"),
  );
  geo(event);
  return result;
});
