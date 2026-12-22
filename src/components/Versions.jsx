import { useState, useEffect, useRef } from "react";
import { api } from "../lib/client";

export default function Versions({ initialLayer, setError }) {
  const [layers, setLayers] = useState([]);
  const [layer, setLayer] = useState(initialLayer);
  const [rows, setRows] = useState([]);
  const [report, setReport] = useState(
    "Выберите файл GeoJSON. Публикация заменит весь слой.",
  );
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  async function run(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function refresh(id) {
    const [catalog, history] = await Promise.all([
      api("catalog"),
      api("jobs?layer=" + id),
    ]);
    setLayers(catalog.layers);
    setRows(history);
  }
  useEffect(() => {
    run(() => refresh(initialLayer));
  }, [initialLayer]);
  function describe(job) {
    const errors = job.issues.filter((item) => !item.warning).length;
    setReport(
      [
        "Задание № " +
          job.id +
          " · " +
          job.status +
          " · Ошибок: " +
          errors +
          " · Предупреждений: " +
          (job.issues.length - errors),
        ...job.issues.map(
          (i) =>
            "№ " + i.row + " · " + (i.warning ? "Замечание: " : "") + i.msg,
        ),
      ].join("\n"),
    );
  }
  async function upload() {
    const f = file.current.files[0];
    if (!f || f.size > 4194304) throw Error("Выберите файл размером до 4 МиБ");
    let data;
    try {
      data = JSON.parse(await f.text());
    } catch {
      throw Error("Ошибка JSON");
    }
    describe(await api("import", { layer, data }));
    await refresh(layer);
  }
  async function publish(version) {
    if (
      !confirm(
        version
          ? "Опубликовать версию " + version + "?"
          : "Снять слой с публикации?",
      )
    )
      return;
    await api("publish", { layer, version });
    await refresh(layer);
    setReport(version ? "На карте версия " + version : "Слой скрыт с карты");
  }
  return (
    <div id="jobs">
      <div className="row layerPicker">
        <select
          id="layer"
          value={layer}
          aria-label="Слой"
          disabled={busy}
          onChange={(e) => {
            const id = Number(e.target.value);
            setLayer(id);
            setRows([]);
            file.current.value = "";
            setReport("Выберите файл GeoJSON");
            run(() => refresh(id));
          }}
        >
          {layers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title} · {l.current ? "v" + l.current : "скрыт"}
            </option>
          ))}
        </select>
      </div>
      <section>
        <div className="row">
          <input
            type="file"
            id="file"
            ref={file}
            accept=".geojson,.json"
            aria-label="Файл GeoJSON"
          />
          <button
            id="upload"
            disabled={busy}
            className="primary"
            onClick={() => run(upload)}
          >
            Проверить и сохранить
          </button>
          <button
            id="hide"
            disabled={busy}
            onClick={() => run(() => publish(null))}
          >
            Снять публикацию
          </button>
        </div>
        <div id="protocol" aria-live="polite">
          {report}
        </div>
        <div className="scroll">
          <table id="history">
            <thead>
              <tr>
                {[
                  "№",
                  "Время UTC",
                  "Объектов",
                  "Итог",
                  "Версия",
                  "Действия",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.stamp}</td>
                  <td>{r.total}</td>
                  <td>{r.status}</td>
                  <td>{r.version || "—"}</td>
                  <td>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () =>
                          describe(await api("report?id=" + r.id)),
                        )
                      }
                    >
                      Протокол
                    </button>
                    {r.version && (
                      <button
                        disabled={busy}
                        onClick={() => run(() => publish(r.version))}
                      >
                        Опубликовать
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
