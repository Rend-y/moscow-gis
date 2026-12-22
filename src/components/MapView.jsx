import { useEffect, useRef, useState, useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { api } from "../lib/client";
import { attachMap } from "../map/canvas";

function url(layer, q, bbox) {
  const params = new URLSearchParams({ layer });
  if (q) params.set("q", q);
  if (bbox) params.set("bbox", bbox);
  return params.toString();
}
export default function MapView({ viewer, layer, q, bbox, result, setError }) {
  const router = useRouter();
  const [loading, start] = useTransition();
  const points = result.features;
  const [selected, choose] = useState(null);
  const map = useRef(null),
    panel = useRef(null),
    engine = useRef(null),
    input = useRef(null);
  const navigate = useCallback(
    (id, term = "", box = "") => {
      setError("");
      start(() => router.push("/?" + url(id, term, box), { scroll: false }));
    },
    [router, setError],
  );
  useEffect(() => {
    const instance = attachMap(
      map.current,
      points,
      bbox,
      choose,
      (box) => navigate(layer, input.current.value, box),
      setError,
    );
    engine.current = instance;
    return () => instance.destroy();
  }, [points, bbox, layer, navigate, setError]);
  useEffect(() => {
    engine.current.highlight(selected);
    panel.current.scrollTop = 0;
  }, [selected, points]);
  async function download() {
    try {
      const data = await api(
        "export?" + url(layer, q, bbox) + "&v=" + result.version,
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], {
          type: "application/geo+json",
        }),
      );
      a.download = "layer-" + layer + "-v" + data.version + ".geojson";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      setError(e.message);
    }
  }
  const current = points[selected];
  return (
    <>
      <form
        id="filter"
        className="row"
        method="get"
        action="/"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(layer, input.current.value, bbox);
        }}
      >
        <select
          id="layer"
          aria-label="Слой"
          name="layer"
          defaultValue={layer}
          onChange={(e) => navigate(e.target.value)}
        >
          {viewer.layers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title} · {l.current ? "v" + l.current : "скрыт"}
            </option>
          ))}
        </select>
        <input
          id="q"
          name="q"
          aria-label="Название"
          ref={input}
          defaultValue={q}
          placeholder="Поиск по названию"
        />
        {bbox && <input type="hidden" name="bbox" value={bbox} />}
        <button disabled={loading} className="primary">
          {loading ? "Поиск…" : "Найти"}
        </button>
        <button
          type="button"
          id="reset"
          onClick={() => {
            input.current.value = "";
            choose(null);
            engine.current.reset();
            navigate(layer);
          }}
        >
          Весь слой
        </button>
        {viewer.role === "analyst" && (
          <button
            type="button"
            id="export"
            disabled={loading || !points.length}
            onClick={download}
          >
            Скачать GeoJSON ↓
          </button>
        )}
      </form>
      <div id="grid" aria-busy={loading}>
        <section id="geo" ref={map} aria-label="Интерактивная карта Москвы">
          <canvas id="canvas" />
          <noscript>
            Для интерактивной карты включите JavaScript. Поиск по названию и
            список объектов доступны без него.
          </noscript>
          <div id="tools">
            <button id="selectArea">Выделить область</button>
          </div>
          <div id="zoom">
            <button id="plus" aria-label="Приблизить">
              +
            </button>
            <button id="minus" aria-label="Отдалить">
              −
            </button>
          </div>
          <div id="scale" />
          <div id="out" />
          <div id="credits">
            <a href="https://openfreemap.org/" target="_blank" rel="noopener">
              OpenFreeMap
            </a>{" "}
            ·{" "}
            <a href="https://openmaptiles.org/" target="_blank" rel="noopener">
              © OpenMapTiles
            </a>{" "}
            ·{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener"
            >
              © OpenStreetMap
            </a>
          </div>
        </section>
        <section id="results" ref={panel}>
          <h2 id="count" aria-live="polite">
            Найдено объектов · {points.length}
          </h2>
          {current && (
            <div id="card">
              {current.properties.code} · {current.properties.name} —{" "}
              {current.properties.note || "Без описания"} (
              {current.geometry.coordinates.join(", ")})
            </div>
          )}
          <div id="list">
            {points.map(({ id, properties, geometry }, i) => (
              <button
                type="button"
                key={id}
                className={selected === i ? "selected" : ""}
                onClick={() => choose(i)}
              >
                {i + 1}. {properties.name}
                <small>
                  {properties.code} / {geometry.coordinates.join("°, ")}°
                </small>
              </button>
            ))}
            {!points.length &&
              (result.version
                ? "Измените запрос или область"
                : "Нет публикации")}
          </div>
        </section>
      </div>
    </>
  );
}
