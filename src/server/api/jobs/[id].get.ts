import { getRouterParam } from "h3";
import { endpoint, positiveId } from "../../http.ts";
import { check } from "../../validation.ts";
import type { JobReport } from "../../../shared/types.ts";
export default endpoint(({ db, event, permit }) => {
  permit("operator");
  const job = db.one<Omit<JobReport, "issues"> & { issues: string }>(
    "SELECT * FROM jobs WHERE id=?",
    positiveId(getRouterParam(event, "id")),
  );
  check(job, "Задание не найдено", 404);
  return { ...job, issues: JSON.parse(job.issues) as JobReport["issues"] };
});
