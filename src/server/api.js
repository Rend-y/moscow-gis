import { check } from "./validation.js";
import {
  catalog,
  identity,
  requireRole,
  endSession,
  signIn,
} from "./session.js";

export function dispatch(db, op, params, body, token) {
  const viewer = identity(db, token);
  const permit = (role) => requireRole(db, viewer, role, "/" + op);
  const layer = body ? body.layer : Number(params.get("layer"));
  switch ((body ? "POST " : "GET ") + op) {
    case "POST login":
      return { token: signIn(db, token, body) };
    case "POST logout":
      endSession(db, token);
      return { token: "" };
    case "GET catalog":
      return { data: catalog(db, token) };
    case "GET features":
    case "GET export": {
      const exporting = op === "export";
      if (exporting) permit("analyst");
      const data = db.search(layer, params.get("q") || "", params.get("bbox"));
      if (!exporting) return { data, geo: true };
      check(
        data.version === Number(params.get("v")),
        "Версия изменилась. Обновите карту",
        409,
      );
      check(data.features.length, "Пустая выборка", 404);
      db.log(
        viewer.user,
        "Экспорт",
        layer + " / v" + data.version + " / " + data.features.length,
      );
      return {
        data,
        geo: true,
        filename: "layer-" + layer + "-v" + data.version + ".geojson",
      };
    }
    case "POST import":
      permit("operator");
      check(
        Number.isInteger(layer) &&
          db.one("SELECT id FROM layers WHERE id=?", layer),
        "Неизвестный слой",
      );
      return { data: db.load(viewer.user, layer, body.data) };
    case "POST publish":
      permit("operator");
      check(
        Number.isInteger(layer) &&
          (body.version === null || Number.isInteger(body.version)),
        "Неверный номер версии",
      );
      db.publish(viewer.user, layer, body.version);
      return {};
    case "GET jobs":
      permit("operator");
      return {
        data: db.all(
          "SELECT j.id,j.status,j.total,j.stamp,v.id version " +
            "FROM jobs j LEFT JOIN versions v ON v.job=j.id WHERE j.layer=? ORDER BY j.id DESC",
          layer,
        ),
      };
    case "GET report": {
      permit("operator");
      const job = db.one(
        "SELECT * FROM jobs WHERE id=?",
        Number(params.get("id")),
      );
      check(job, "Задание не найдено", 404);
      return { data: { ...job, issues: JSON.parse(job.issues) } };
    }
    case "GET admin":
      permit("admin");
      return {
        data: {
          users: db.all("SELECT login,role FROM users"),
          log: db.all(
            "SELECT * FROM audit WHERE stamp>=? AND stamp<=? " +
              "AND instr(action,?)>0 ORDER BY id DESC LIMIT 200",
            params.get("from") || "",
            (params.get("to") || "9999") + " 23:59:59",
            params.get("action") || "",
          ),
        },
      };
    case "POST role":
      permit("admin");
      check(
        ["operator", "analyst", "visitor"].includes(body.role),
        "Неверная роль",
      );
      db.tx(() => {
        const prev = db.one("SELECT role FROM users WHERE login='guest'").role;
        db.run("UPDATE users SET role=? WHERE login='guest'", body.role);
        db.log(viewer.user, "Права", "guest: " + prev + " → " + body.role);
      });
      return {};
    default:
      check(false, "Маршрут не найден", 404);
  }
}
