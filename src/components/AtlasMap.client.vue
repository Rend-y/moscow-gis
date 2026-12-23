<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount, watch, ref } from "vue";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { basemap } from "../map/basemap.ts";
import type {
  MapResult,
  AtlasFeature,
  Box,
  LayerInfo,
} from "../shared/atlas.ts";
const props = defineProps<{
  data: MapResult;
  bounds: Box;
  layers: LayerInfo[];
}>();
const emit = defineEmits<{
  move: [area: Box];
  select: [f: AtlasFeature];
  error: [msg: string];
}>();
const el = ref<HTMLElement>();
let map: L.Map | undefined,
  marks: L.LayerGroup,
  watcher: ResizeObserver | undefined,
  disposed = false;
function fit() {
  const [w, s, e, n] = props.bounds;
  map?.fitBounds(
    [
      [s, w],
      [n, e],
    ],
    { padding: [36, 36], maxZoom: 16, animate: false },
  );
}
function move() {
  if (!map) return;
  const b = map.getBounds();
  emit("move", [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
}
function focus(item: AtlasFeature) {
  const b = L.geoJSON(item.geometry).getBounds();
  if (b.isValid()) map?.fitBounds(b, { maxZoom: 17, padding: [50, 50] });
}
// Merge nearby screen markers without modifying the server counts or original features.
function circles(m: L.Map) {
  const groups: { x: number; y: number; n: number; point: L.Point }[] = [];
  for (const { x, y, n } of [...props.data.clusters].sort(
    (a, b) => b.n - a.n,
  )) {
    const point = m.latLngToLayerPoint([y, x]);
    const nearest = groups.find((g) => g.point.distanceTo(point) < 68);
    if (nearest) nearest.n += n;
    else groups.push({ x, y, n, point });
  }
  return groups;
}
function render() {
  if (!map) return;
  marks.clearLayers();
  if (props.data.clusters.length) {
    for (const c of circles(map)) {
      const size = c.n >= 100000 ? 62 : c.n > 999 ? 52 : 42;
      const marker = L.marker([c.y, c.x], {
        title: "Приблизить группу · " + c.n,
        icon: L.divIcon({
          className: "cluster",
          iconSize: [size, size],
          html: String(c.n),
        }),
      });
      marker
        .on("click", () =>
          map?.setView([c.y, c.x], Math.min(20, map.getZoom() + 2)),
        )
        .addTo(marks);
    }
    return;
  }
  const colors = new Map(props.layers.map((l) => [l.id, l.color]));
  for (const f of props.data.items) {
    const color = colors.get(f.layer) || "#2454cb";
    const layer = L.geoJSON(f.geometry, {
      style: () =>
        f.geometry.type.endsWith("Point")
          ? { color: "white", fillColor: color, weight: 2, fillOpacity: 1 }
          : { weight: 3, color, fillOpacity: 0.22 },
      pointToLayer: (_, xy) =>
        L.circleMarker(xy, {
          radius: 8,
          color: "white",
          weight: 2,
          fillColor: color,
          fillOpacity: 1,
        }),
    });
    const text = document.createElement("span");
    text.textContent = f.name;
    layer
      .bindTooltip(text)
      .on("click", () => emit("select", f))
      .addTo(marks);
  }
}
onMounted(async () => {
  await nextTick();
  if (disposed || !el.value) return;
  const m = L.map(el.value!, {
    preferCanvas: true,
    minZoom: 2,
    maxZoom: 20,
    worldCopyJump: true,
    zoomControl: false,
  });
  map = m;
  L.control
    .zoom({
      position: "topright",
      zoomInTitle: "Приблизить",
      zoomOutTitle: "Отдалить",
    })
    .addTo(m);
  L.control.scale({ imperial: false }).addTo(m);
  marks = L.layerGroup().addTo(m);
  fit();
  move();
  render();
  m.on("moveend", move);
  watcher = new ResizeObserver(() => m.invalidateSize());
  watcher.observe(el.value!);
  try {
    await basemap(L, m);
  } catch {
    if (!disposed) emit("error", "Не удалось загрузить локальную подложку");
  }
});
watch(() => props.data, render);
onBeforeUnmount(() => {
  disposed = true;
  watcher?.disconnect();
  map?.remove();
  map = undefined;
});
defineExpose({ fit, focus });
</script>
<template>
  <div
    ref="el"
    class="atlas-map"
    aria-label="Интерактивная карта загруженных объектов"
  />
</template>
<style lang="scss">
.atlas-map {
  height: 100%;
  isolation: isolate;
  background: #eef2f5;
  .cluster {
    display: grid;
    place-items: center;
    background: #214fc5;
    color: white;
    font:
      700 12px "Inter Variable",
      Arial;
    border: 3px solid white;
    box-shadow:
      0 2px 8px #18305240,
      0 0 0 5px #2856da30;
    border-radius: 50%;
  }
  .leaflet-tooltip {
    font-size: 14px;
    max-width: 250px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .leaflet-control-zoom a {
    width: 38px;
    height: 38px;
    line-height: 38px;
  }
}
</style>
