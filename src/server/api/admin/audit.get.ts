import { endpoint } from "../../http.ts";
import { check } from "../../validation.ts";
import type { AuditEntry } from "../../../shared/types.ts";
export default endpoint(({ db, params, permit }) => {
  permit("admin");
  const from = params.get("from") || "",
    to = params.get("to") || "",
    action = params.get("action") || "";
  for (const day of [from, to])
    if (day)
      check(
        /^\d{4}-\d{2}-\d{2}$/.test(day) &&
          Number.isFinite(Date.parse(day)) &&
          new Date(day).toISOString().startsWith(day),
        "Некорректная дата",
      );
  check(!to || from <= to, "Начало периода позже конца");
  return db.all<AuditEntry>(
    "SELECT * FROM audit WHERE stamp>=? AND stamp<=? AND instr(action,?)>0 ORDER BY id DESC LIMIT 200",
    from,
    (to || "9999") + " 23:59:59",
    action,
  );
});
