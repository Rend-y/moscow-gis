import { endpoint, positiveId } from "../../http.ts";
import type { JobSummary } from "../../../shared/types.ts";
export default endpoint(({ db, params, permit }) => {
  permit("operator");
  return db.all<JobSummary>(
    "SELECT j.id,j.status,j.total,j.stamp,v.id version FROM jobs j LEFT JOIN versions v ON v.job=j.id WHERE j.layer=? ORDER BY j.id DESC",
    positiveId(params.get("layer")),
  );
});
