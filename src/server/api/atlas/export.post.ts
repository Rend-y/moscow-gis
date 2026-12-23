import { setResponseHeader } from "h3";
import { endpoint, geo } from "../../http.ts";
import { asStream, selection } from "../../atlas.ts";
import { exportFeatures } from "../../../ingest/query.ts";
export default endpoint(async ({ db, event, token, permit }) => {
  const { path, query } = await selection(db, event, token);
  const actor = permit("analyst");
  db.log(actor, "Экспорт", "Слои по тегам");
  geo(event);
  setResponseHeader(
    event,
    "Content-Disposition",
    'attachment; filename="moscow.geojson"',
  );
  return asStream(exportFeatures(path, query));
});
