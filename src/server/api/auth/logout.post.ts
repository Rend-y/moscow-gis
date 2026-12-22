import { endpoint, json, sessionResponse } from "../../http.ts";
import { identity, endSession } from "../../session.ts";
export default endpoint(async ({ db, event, token }) => {
  await json(event, []);
  const { user } = identity(db, token);
  db.tx(() => {
    endSession(db, token);
    if (user) db.log(user, "Выход", "Сеанс завершён");
  });
  return sessionResponse(event, db, "");
});
