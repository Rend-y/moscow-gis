<script setup lang="ts">
import {
  ref,
  computed,
  watch,
  onMounted,
  onBeforeUnmount,
  nextTick,
} from "vue";
import { useRouter } from "#imports";
import {
  Search,
  Trees,
  BookOpen,
  ChevronRight,
  Download,
  X,
  Scan,
  Plus,
  Minus,
  Maximize,
  RotateCcw,
  SlidersHorizontal,
  Tags,
  Copy,
  Check,
  MapPin,
} from "@lucide/vue";
import { attachMap } from "../map/canvas.ts";
import { api } from "../lib/client.ts";
import type { PortalView } from "../shared/types.ts";
const props = defineProps<{
  page: PortalView;
  pending: boolean;
  hasPublication: boolean;
}>();
const emit = defineEmits(["error", "reload", "map"]);
const router = useRouter();
const points = computed(() => props.page.result.features);
const query = ref(props.page.q),
  selected = ref<number | null>(null),
  map = ref<HTMLElement | null>(null),
  list = ref<HTMLElement | null>(null);
const labels = ref(true),
  copied = ref(false),
  boundsDialog = ref<HTMLDialogElement | null>(null);
const current = computed(() =>
  selected.value === null ? undefined : points.value[selected.value],
);
const coordinates = computed(() =>
  current.value?.geometry.coordinates.join(", "),
);
const fields = ["Запад", "Юг", "Восток", "Север"];
const limits = ref<number[]>([]),
  boundsError = ref("");
let engine: ReturnType<typeof attachMap> | undefined;

function go(layer: number, q = "", bbox = "") {
  const query: Record<string, string> = { layer: String(layer) };
  if (q) query.q = q;
  if (bbox) query.bbox = bbox;
  if (
    router.resolve({ path: "/", query }).fullPath ===
    router.currentRoute.value.fullPath
  )
    emit("reload");
  else router.push({ path: "/", query });
}
function search() {
  go(props.page.layer, query.value.trim(), props.page.bbox);
}
function manual() {
  limits.value = (props.page.bbox || "37.58,55.71,37.61,55.74")
    .split(",")
    .map(Number);
  boundsError.value = "";
  boundsDialog.value?.showModal();
}
function apply() {
  const [w, s, e, n] = limits.value;
  if (w > e || s > n) {
    boundsError.value = "Проверьте порядок границ";
    return;
  }
  boundsDialog.value?.close();
  go(props.page.layer, query.value, limits.value.join(","));
}
function select(i: number | null, scroll = false) {
  copied.value = false;
  selected.value = i;
  engine?.highlight(i);
  if (matchMedia("(max-width:760px)").matches) {
    if (i !== null && !scroll) map.value?.scrollIntoView({ block: "center" });
    return;
  }
  if (scroll)
    nextTick(() =>
      list.value
        ?.querySelector(".selected")
        ?.scrollIntoView({ block: "nearest" }),
    );
}
function connect() {
  engine?.destroy();
  selected.value = null;
  query.value = props.page.q;
  if (!map.value || !list.value) return;
  list.value.scrollTop = 0;
  engine = attachMap(
    map.value,
    points.value,
    props.page.bbox,
    (i) => select(i, true),
    (box) => go(props.page.layer, query.value, box),
    (msg) => emit("error", msg),
  );
  engine.labels(labels.value);
}
onMounted(connect);
watch(() => props.page, connect, { flush: "post" });
onBeforeUnmount(() => engine?.destroy());
async function copy() {
  try {
    await navigator.clipboard.writeText(coordinates.value || "");
    copied.value = true;
  } catch {
    emit("error", "Скопируйте координаты вручную");
  }
}
async function download() {
  try {
    const { layer, q, bbox, result } = props.page;
    const data = await api.exportLayer(layer, q, bbox, result.version);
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
    emit("error", e instanceof Error ? e.message : "Ошибка запроса");
  }
}
</script>
<template>
  <div id="grid" :aria-busy="pending">
    <aside class="sidebar">
      <form id="filter" action="/" method="get" @submit.prevent="search">
        <button
          v-if="hasPublication"
          type="button"
          class="primary mb-3"
          @click="emit('map')"
        >
          К опубликованной карте
        </button>
        <h1>Учебные слои</h1>
        <div class="search flex items-center gap-2">
          <Search /><input
            id="q"
            v-model="query"
            name="q"
            aria-label="Название объекта"
            placeholder="Поиск по названию"
            autocomplete="off"
          />
          <button
            v-if="query"
            class="icon clear"
            type="button"
            aria-label="Очистить поиск"
            @click="
              query = '';
              search();
            "
          >
            <X />
          </button>
          <button class="primary" :disabled="pending">
            {{ pending ? "Поиск…" : "Найти" }}
          </button>
        </div>
        <div class="layers flex gap-2" role="group" aria-label="Слой">
          <button
            v-for="layer of page.viewer.layers"
            :key="layer.id"
            type="button"
            :aria-pressed="layer.id === page.layer"
            @click="go(layer.id)"
          >
            <Trees v-if="layer.id === 1" /><BookOpen v-else />{{ layer.title }}
          </button>
        </div>
        <select
          id="layer"
          aria-label="Слой"
          name="layer"
          :value="page.layer"
          @change="go(Number(($event.target as HTMLSelectElement).value))"
        >
          <option
            v-for="l in page.viewer.layers"
            :key="l.id"
            :value="l.id"
            :selected="l.id === page.layer"
          >
            {{ l.title }}
          </option>
        </select>
        <input v-if="page.bbox" type="hidden" name="bbox" :value="page.bbox" />
      </form>
      <div id="results">
        <div class="result-meta flex items-center justify-between">
          <h2 id="count" aria-live="polite" aria-atomic="true">
            Найдено объектов · {{ points.length }}
          </h2>
          <span v-if="page.result.version"
            >Версия {{ page.result.version }}</span
          >
        </div>
        <div id="list" ref="list">
          <button
            v-for="({ id, properties, geometry }, i) in points"
            :key="id"
            class="place"
            :class="{ selected: i === selected }"
            :aria-pressed="i === selected"
            @click="select(i)"
          >
            <span class="number">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1"
              ><strong>{{ properties.name }}</strong
              ><small>{{
                properties.note || geometry.coordinates.join(", ")
              }}</small
              ><span class="rawPoint"
                >{{ properties.code }} ·
                {{ geometry.coordinates.join(", ") }}</span
              ></span
            >
            <ChevronRight />
          </button>
          <div v-if="!points.length" class="empty">
            <MapPin /><strong>{{
              page.result.version ? "Ничего не найдено" : "Слой не опубликован"
            }}</strong>
            <p v-if="page.result.version">
              Измените название или сбросьте область поиска.
            </p>
          </div>
        </div>
        <button
          v-if="['analyst', 'admin'].includes(page.viewer.role)"
          id="export"
          class="primary"
          :disabled="!points.length || pending"
          @click="download"
        >
          <Download />Скачать GeoJSON
        </button>
      </div>
    </aside>
    <section id="geo" ref="map" aria-label="Интерактивная карта Москвы">
      <canvas
        id="canvas"
        aria-label="Карта Москвы. Все объекты доступны в списке."
      />
      <noscript
        >Для интерактивной карты включите JavaScript. Поиск по названию и список
        объектов доступны без него.</noscript
      >
      <div id="tools" class="flex items-center gap-2">
        <div class="group-btn glass flex">
          <button id="selectArea" :class="{ bounded: page.bbox }">
            <Scan /><span id="modeText">Выделить область</span>
          </button>
          <button
            class="icon"
            title="Ввести границы"
            aria-label="Ввести границы"
            @click="manual"
          >
            <SlidersHorizontal />
          </button>
        </div>
        <button
          id="reset"
          class="glass"
          @click="
            engine?.reset();
            go(page.layer);
          "
        >
          <RotateCcw />Весь слой
        </button>
      </div>
      <div id="zoom" class="flex flex-col gap-3">
        <div class="glass flex flex-col">
          <button id="plus" class="icon" aria-label="Приблизить">
            <Plus /></button
          ><button id="minus" class="icon" aria-label="Отдалить">
            <Minus />
          </button>
        </div>
        <button
          class="glass icon"
          aria-label="Вписать объекты в карту"
          title="Вписать объекты"
          @click="engine?.reset()"
        >
          <Maximize />
        </button>
        <button
          class="glass icon"
          aria-label="Подписи карты"
          title="Подписи карты"
          :aria-pressed="labels"
          @click="
            labels = !labels;
            engine?.labels(labels);
          "
        >
          <Tags />
        </button>
      </div>
      <div id="scale" />
      <div id="out" />
      <article v-if="current" id="card" class="glass" aria-live="polite">
        <button
          class="close"
          aria-label="Закрыть карточку"
          @click="select(null)"
        >
          <X />
        </button>
        <div class="card-title flex gap-3 items-center">
          <span class="number">{{ (selected ?? 0) + 1 }}</span>
          <h2>{{ current.properties.name }}</h2>
        </div>
        <p>{{ current.properties.note || "Без описания" }}</p>
        <div class="flex items-center gap-2 muted">
          <span class="code">{{ current.properties.code }}</span>{{ coordinates
          }}<button
            class="icon"
            aria-label="Скопировать координаты"
            @click="copy"
          >
            <Check v-if="copied" /><Copy v-else />
          </button>
        </div>
      </article>
      <div id="credits">
        <a href="https://openfreemap.org/" target="_blank" rel="noopener"
          >OpenFreeMap</a
        >
        ·
        <a href="https://openmaptiles.org/" target="_blank" rel="noopener"
          >© OpenMapTiles</a
        >
        ·
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener"
          >© OpenStreetMap</a
        >
      </div>
    </section>
    <dialog ref="boundsDialog" aria-labelledby="boxTitle">
      <button class="close" aria-label="Закрыть" @click="boundsDialog?.close()">
        <X />
      </button>
      <h2 id="boxTitle">Границы области</h2>
      <p class="muted">Укажите долготу и широту в градусах.</p>
      <form class="grid grid-cols-2 gap-3" @submit.prevent="apply">
        <label v-for="(field, i) in fields" :key="field"
          >{{ field
          }}<input
            v-model.number="limits[i]"
            type="number"
            step="any"
            :min="i % 2 ? -90 : -180"
            :max="i % 2 ? 90 : 180"
            required
        /></label>
        <p v-if="boundsError" class="col-span-2" role="alert">
          {{ boundsError }}
        </p>
        <button class="primary col-span-2">Применить</button>
      </form>
    </dialog>
  </div>
</template>
