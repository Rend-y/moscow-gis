import { setResponseHeader } from "h3";
import { endpoint, geo, positiveId } from "../http.ts";
import { check } from "../validation.ts";
export default endpoint(({ db, params, event, permit }) => {
  const actor = permit("analyst");
  const layer = positiveId(params.get("layer"));
  const data = db.search(layer, params.get("q") || "", params.get("bbox"));
  check(
    data.version === Number(params.get("v")),
    "Версия изменилась. Обновите карту",
    409,
  );
  check(data.features.length, "Пустая выборка", 404);
  db.log(
    actor,
    "Экспорт",
    layer + " / v" + data.version + " / " + data.features.length,
  );
  geo(event);
  setResponseHeader(
    event,
    "Content-Disposition",
    'attachment; filename="layer-' + layer + "-v" + data.version + '.geojson"',
  );
  return data;
});
