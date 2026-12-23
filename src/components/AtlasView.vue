<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, shallowRef } from "vue";
import {
  Upload,
  Layers,
  Eye,
  Check,
  Download,
  Maximize,
  Search,
  ChevronRight,
  MapPin,
  Trees,
  BookOpen,
  Bus,
  School,
  ShoppingBag,
  Building,
  HeartPulse,
  Route,
  Coffee,
  Waves,
  X,
  SlidersHorizontal,
} from "@lucide/vue";
import { AtlasMap } from "#components";
import { request } from "../lib/client.ts";
import type {
  AtlasFeature,
  Dataset,
  Box,
  MapResult,
  LayerInfo,
} from "../shared/atlas.ts";
import type { Role } from "../shared/types.ts";
const props = defineProps<{ datasets: Dataset[]; role: Role }>();
const emit = defineEmits<{ error: [msg: string]; refresh: [] }>();
const icons: Record<string, typeof MapPin> = {
  pin: MapPin,
  trees: Trees,
  book: BookOpen,
  bus: Bus,
  school: School,
  shop: ShoppingBag,
  building: Building,
  health: HeartPulse,
  road: Route,
  coffee: Coffee,
  water: Waves,
};
const canEdit = computed(() => ["operator", "admin"].includes(props.role));
const current = ref(
  props.datasets.find((d) => d.state === "reading")?.id ??
    props.datasets.find((d) => d.published)?.id ??
    props.datasets[0]?.id,
);
const snapshot = computed(() =>
  props.datasets.find((d) => d.id === current.value),
);
const summary = computed(() => snapshot.value?.summary);
const layers = computed(() => summary.value?.layers ?? []);
const groups = computed(() => {
  const map = new Map<string, LayerInfo[]>();
  for (const l of layers.value) {
    if (!map.has(l.category)) map.set(l.category, []);
    map.get(l.category)!.push(l);
  }
  return [...map.entries()].map(([category, rows]) => ({
    category,
    rows,
    count: rows.reduce((s, l) => s + l.count, 0),
  }));
});
const picker = ref<HTMLInputElement>(),
  uploading = ref(false),
  percent = ref(0),
  working = ref(false),
  exporting = ref(false);
const q = ref(""),
  tag = ref(""),
  selected = ref<number[]>([]),
  showList = ref(false),
  offset = ref(0);
const area = ref<Box>(),
  chosen = ref<AtlasFeature>(),
  map = ref<{ focus: (f: AtlasFeature) => void; fit: () => void }>();
function empty(): MapResult {
  return { items: [], clusters: [], count: 0 };
}
const data = shallowRef<MapResult>(empty());
const fmt = (n: number) => n.toLocaleString("ru-RU");
const error = (e: unknown) =>
  emit(
    "error",
    e instanceof Error ? e.message : "Не удалось выполнить операцию",
  );
let timer: ReturnType<typeof setTimeout>,
  poll: ReturnType<typeof setInterval>,
  version = 0;
function all(on: boolean) {
  selected.value = on ? layers.value.map((l) => l.id) : [];
}
watch(current, () => {
  chosen.value = undefined;
  area.value = undefined;
  data.value = empty();
  showList.value = false;
  q.value = tag.value = "";
  emit("error", "");
});
watch(
  () => (summary.value ? current.value : null),
  () => all(true),
  { immediate: true },
);
watch(
  () => props.datasets.some((d) => d.state === "reading"),
  (on) => {
    clearInterval(poll);
    if (on) poll = setInterval(() => emit("refresh"), 1400);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  clearInterval(poll);
  clearTimeout(timer);
  version++;
});
function args() {
  return {
    id: current.value,
    bbox: area.value,
    layers:
      selected.value.length === layers.value.length ? null : selected.value,
    q: q.value,
    tag: tag.value,
    offset: offset.value,
  };
}
function refresh(reset = true) {
  if (reset) offset.value = 0;
  clearTimeout(timer);
  const serial = ++version;
  if (!selected.value.length || !area.value || !summary.value) {
    data.value = empty();
    working.value = false;
    return;
  }
  working.value = true;
  timer = setTimeout(async () => {
    try {
      const result = await request<MapResult>("atlas/query", args());
      if (version === serial) {
        data.value = result;
        emit("error", "");
      }
    } catch (e) {
      if (version === serial) {
        data.value = empty();
        error(e);
      }
    } finally {
      if (version === serial) working.value = false;
    }
  }, 230);
}
watch([q, tag, selected], () => {
  chosen.value = undefined;
  refresh();
});
function move(b: Box) {
  area.value = b;
  refresh();
}
function page(delta: number) {
  offset.value += delta;
  refresh(false);
}
function choose(f: AtlasFeature) {
  chosen.value = f;
  map.value?.focus(f);
}
function toggle(rows: LayerInfo[], on: boolean) {
  const values = new Set(selected.value);
  for (const r of rows)
    if (on) values.add(r.id);
    else values.delete(r.id);
  selected.value = [...values];
}
async function upload(file?: File) {
  if (!file || uploading.value) return;
  if (file.size > 8 * 1024 ** 3) {
    emit("error", "Максимальный размер файла 8 ГиБ");
    return;
  }
  uploading.value = true;
  percent.value = 0;
  emit("error", "");
  try {
    const result = await new Promise<{ id: number }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(
        "POST",
        "/api/atlas/import?name=" + encodeURIComponent(file.name),
      );
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.responseType = "json";
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable)
          percent.value = Math.round((e.loaded / e.total) * 100);
      };
      xhr.onload = () =>
        xhr.status === 202
          ? resolve(xhr.response)
          : reject(Error(xhr.response?.error || "Ошибка загрузки"));
      xhr.onerror = () => reject(Error("Сервер недоступен"));
      xhr.send(file);
    });
    current.value = result.id;
    emit("refresh");
  } catch (e) {
    error(e);
  } finally {
    if (picker.value) picker.value.value = "";
    uploading.value = false;
  }
}
async function publish() {
  if (
    !confirm(
      "Сделать этот снимок доступным всем пользователям? Предыдущую версию можно вернуть из списка.",
    )
  )
    return;
  try {
    await request("atlas/publish", { id: current.value });
    emit("refresh");
  } catch (e) {
    error(e);
  }
}
async function download() {
  exporting.value = true;
  try {
    const res = await fetch("/api/atlas/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args()),
    });
    if (!res.ok) throw Error((await res.json()).error || "Ошибка выгрузки");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = "moscow-" + current.value + ".geojson";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) {
    error(e);
  } finally {
    exporting.value = false;
  }
}
</script>
<template>
  <div
    class="atlas"
    @dragover.prevent
    @drop.prevent="canEdit && upload($event.dataTransfer?.files[0])"
  >
    <input
      v-if="canEdit"
      id="atlasFile"
      ref="picker"
      hidden
      type="file"
      accept=".pbf,.geojson,.json,.osm,.xml"
      @change="upload(picker?.files?.[0])"
    />
    <div class="atlas-tools">
      <h1><Layers />Слои по тегам</h1>
      <select
        v-if="datasets.length"
        id="snapshot"
        v-model="current"
        aria-label="Снимок карты"
      >
        <option v-for="d in datasets" :key="d.id" :value="d.id">
          № {{ d.id }} · {{ d.name }}
          {{
            d.published
              ? " · на карте"
              : d.state === "failed"
                ? " · ошибка"
                : ""
          }}
        </option>
      </select>
      <span v-if="summary" class="state" :class="{ live: snapshot?.published }"
        ><Check v-if="snapshot?.published" /><Eye v-else />{{
          snapshot?.published ? "Опубликовано" : "Предпросмотр"
        }}</span
      >
      <button
        v-if="canEdit && summary"
        id="newAtlas"
        class="secondary"
        :disabled="uploading"
        @click="picker?.click()"
      >
        <Upload />Другой файл
      </button>
      <button
        v-if="canEdit && summary && !snapshot?.published"
        id="publishAtlas"
        class="primary"
        @click="publish"
      >
        Опубликовать
      </button>
    </div>
    <div v-if="!summary || uploading" class="blank">
      <div class="upload-mark"><Upload /></div>
      <template v-if="uploading || snapshot?.state === 'reading'">
        <h2 role="status">
          {{
            uploading
              ? "Передача файла · " + percent + " %"
              : snapshot?.progress
          }}
        </h2>
        <progress v-if="uploading" :value="percent" max="100" /><progress
          v-else
        />
        <p>Файл обрабатывается локально. Оставьте сервер запущенным.</p>
      </template>
      <template v-else>
        <p v-if="snapshot?.state === 'failed'" role="alert">
          {{ snapshot.progress }}
        </p>
        <h2>Один файл для всей карты</h2>
        <p>
          Перетащите сюда GeoJSON, OSM XML или OSM PBF до 8 ГиБ. Система
          определит категории и покажет слои до публикации.
        </p>
        <button id="pickAtlas" class="primary" @click="picker?.click()">
          Выбрать файл
        </button>
        <small>Для примера откройте data/moscow-mixed.geojson</small>
      </template>
    </div>
    <div v-else class="explorer">
      <aside>
        <div class="filters">
          <div class="summary">
            <strong>{{ fmt(summary.total) }} объектов</strong
            ><span>{{ groups.length }} кат. · {{ layers.length }} сл.</span>
          </div>
          <details
            v-if="summary.skipped || summary.duplicates"
            class="problems"
          >
            <summary>
              Пропущено {{ summary.skipped }} · Повторов
              {{ summary.duplicates }}
            </summary>
            <p v-for="(line, i) in summary.messages" :key="i">{{ line }}</p>
          </details>
          <div class="field">
            <Search /><input
              id="atlasSearch"
              v-model="q"
              placeholder="Название или код"
              aria-label="Название или код"
            />
          </div>
          <div class="field">
            <SlidersHorizontal /><input
              id="tagFilter"
              v-model="tag"
              placeholder="Тег, например access=yes"
              aria-label="Ключ или ключ=значение"
            />
          </div>
          <div class="switch">
            <button :class="{ on: !showList }" @click="showList = false">
              Слои</button
            ><button
              id="atlasResults"
              :class="{ on: showList }"
              @click="showList = true"
            >
              В окне · {{ fmt(data.count) }}
            </button>
          </div>
        </div>
        <div v-if="!showList" class="tree">
          <div class="bulk">
            <button @click="all(true)">Выбрать все</button
            ><button id="clearLayers" @click="all(false)">Снять все</button>
          </div>
          <details
            v-for="(group, i) in groups"
            :key="group.category"
            :open="i < 5"
          >
            <summary>
              <ChevronRight /><component
                :is="icons[group.rows[0].icon] || MapPin"
                :style="{ color: group.rows[0].color }"
              /><b>{{ group.category }}</b
              ><span>{{ fmt(group.count) }}</span>
            </summary>
            <label v-if="group.rows.length > 1"
              ><input
                type="checkbox"
                :checked="group.rows.every((l) => selected.includes(l.id))"
                :indeterminate="
                  group.rows.some((l) => selected.includes(l.id)) &&
                  !group.rows.every((l) => selected.includes(l.id))
                "
                @change="
                  toggle(
                    group.rows,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />Вся категория</label
            >
            <label v-for="l in group.rows" :key="l.id"
              ><input v-model="selected" type="checkbox" :value="l.id" />{{
                l.title
              }}<span>{{ fmt(l.count) }}</span></label
            >
          </details>
        </div>
        <div v-else class="tree items">
          <button v-for="f in data.items" :key="f.id" @click="choose(f)">
            <MapPin
              :style="{ color: layers.find((l) => l.id === f.layer)?.color }"
            />{{ f.name }}
          </button>
          <div v-if="data.clusters.length" class="bulk">
            <button :disabled="offset === 0" @click="page(-40)">Назад</button
            ><button :disabled="offset + 40 >= data.count" @click="page(40)">
              Дальше
            </button>
          </div>
        </div>
        <button
          v-if="['admin', 'analyst'].includes(role)"
          id="atlasExport"
          class="primary"
          :disabled="working || !data.count || exporting"
          @click="download"
        >
          <Download />{{
            exporting ? "Подготовка…" : "Выгрузить видимые объекты"
          }}
        </button>
      </aside>
      <div class="scene">
        <ClientOnly
          ><AtlasMap
            :key="current"
            ref="map"
            :bounds="summary.bounds"
            :data="data"
            :layers="layers"
            @move="move"
            @select="chosen = $event"
            @error="emit('error', $event)"
          /> </ClientOnly
        ><button class="fit" @click="map?.fit()"><Maximize />Весь файл</button>
        <span class="counter" role="status">{{
          working
            ? "Обновление…"
            : !selected.length
              ? "Включите слои"
              : data.count
                ? fmt(data.count) + " в окне"
                : "Ничего не найдено"
        }}</span>
        <div v-if="chosen" class="info">
          <button
            aria-label="Закрыть карточку"
            class="close"
            @click="chosen = undefined"
          >
            <X />
          </button>
          <small
            >{{ layers.find((l) => l.id === chosen?.layer)?.title }} ·
            {{ chosen.geometry.type }}</small
          >
          <h2>{{ chosen.name }}</h2>
          <dl>
            <template v-for="(value, key) in chosen.tags" :key="key"
              ><dt>{{ key }}</dt>
              <dd>{{ value }}</dd></template
            >
          </dl>
        </div>
      </div>
    </div>
  </div>
</template>
