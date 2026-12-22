import { useState, useEffect, useRef } from "react";
import { api, roles } from "../lib/client";
export default function Admin({ setError }) {
  const form = useRef(null);
  const [rows, setRows] = useState([]);
  const [role, setRole] = useState("visitor");
  const [busy, setBusy] = useState(true);
  async function refresh(assign = false) {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams(new FormData(form.current));
      const from = params.get("from"),
        to = params.get("to");
      if (from && to && from > to) throw Error("Начало периода позже конца");
      if (assign) await api("role", { role });
      const data = await api("admin?" + params);
      setRole(data.users.find((u) => u.login === "guest").role);
      setRows(data.log);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  return (
    <section id="admin">
      <h2>Права пользователя guest</h2>
      <div className="row">
        <select
          id="role"
          aria-label="Роль"
          disabled={busy}
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          {["visitor", "operator", "analyst"].map((key) => (
            <option key={key} value={key}>
              {roles[key]}
            </option>
          ))}
        </select>
        <button
          disabled={busy}
          className="primary"
          id="assign"
          onClick={() => refresh(true)}
        >
          Назначить роль
        </button>
      </div>
      <br />
      <h2>Журнал событий</h2>
      <form
        id="period"
        ref={form}
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          refresh();
        }}
      >
        <input name="from" type="date" aria-label="С даты" />
        <input name="to" type="date" aria-label="До даты" />
        <input
          name="action"
          aria-label="Действие"
          placeholder="Часть названия действия"
        />
        <button disabled={busy}>Применить</button>
      </form>
      <div className="scroll">
        <table id="log">
          <thead>
            <tr>
              <th>Время UTC</th>
              <th>Пользователь</th>
              <th>Действие</th>
              <th>Подробности</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.stamp}</td>
                <td>{r.actor}</td>
                <td>{r.action}</td>
                <td>{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
