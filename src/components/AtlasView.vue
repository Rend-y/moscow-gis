<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, shallowRef } from "vue";
import {
  Layers,
  Eye,
  ArrowLeft,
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
const props = defineProps<{
  snapshot: Dataset;
  role: Role;
  publishing: boolean;
}>();
const emit = defineEmits<{
  error: [msg: string];
  publish: [];
  back: [];
  training: [];
}>();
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
const summary = computed(() => props.snapshot.summary);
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
const layerSearch = ref("");
const pageSize = 80;
const visibleRows = ref<Record<string, number>>({});
const matchingGroups = computed(() => {
  const value = layerSearch.value.trim().toLowerCase();
  return groups.value
    .map((group) => {
      const rows =
        !value || group.category.toLowerCase().includes(value)
          ? group.rows
          : group.rows.filter((row) => row.title.toLowerCase().includes(value));
      return {
        ...group,
        rows,
        count: rows.reduce((n, r) => n + r.count, 0),
        displayed: rows.slice(0, visibleRows.value[group.category] ?? pageSize),
      };
    })
    .filter((g) => g.rows.length);
});
watch(layerSearch, () => {
  visibleRows.value = {};
});
const working = ref(false),
  exporting = ref(false);
const q = ref(""),
  tag = ref(""),
  selected = shallowRef(new Set<number>()),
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
  version = 0;
function all(on: boolean) {
  selected.value = new Set(on ? layers.value.map((l) => l.id) : []);
}
// The parent keys this view by immutable dataset ID. Polling a different import must not reset filters.
all(true);
onBeforeUnmount(() => {
  clearTimeout(timer);
  version++;
});
function args() {
  return {
    id: props.snapshot.id,
    bbox: area.value,
    layers:
      selected.value.size === layers.value.length ? null : [...selected.value],
    q: q.value,
    tag: tag.value,
    offset: offset.value,
  };
}
function refresh(reset = true) {
  if (reset) offset.value = 0;
  clearTimeout(timer);
  const serial = ++version;
  if (!selected.value.size || !area.value || !summary.value) {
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
  selected.value = values;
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
    a.download = "moscow-" + props.snapshot.id + ".geojson";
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
  <div v-if="summary" class="atlas">
    <div class="atlas-tools">
      <h1><Layers />Слои карты</h1>
      <span id="snapshot" :title="snapshot.name"
        >№ {{ snapshot.id }} · {{ snapshot.name }}</span
      >
      <span class="state" :class="{ live: snapshot.published }">
        <Check v-if="snapshot.published" /><Eye v-else />
        {{ snapshot.published ? "Опубликовано" : "Предпросмотр" }}
      </span>
      <button
        v-if="snapshot.published"
        id="training"
        class="secondary"
        @click="emit('training')"
      >
        Учебные слои
      </button>
      <template v-else-if="canEdit">
        <button class="secondary" @click="emit('back')">
          <ArrowLeft />К версиям
        </button>
        <button
          id="publishAtlas"
          class="primary"
          :disabled="publishing"
          @click="emit('publish')"
        >
          Опубликовать
        </button>
      </template>
    </div>
    <div class="explorer">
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
          <div class="field">
            <Search /><input
              id="layerSearch"
              v-model="layerSearch"
              type="search"
              placeholder="Найти слой или категорию"
              aria-label="Найти слой или категорию"
            />
          </div>
          <div class="bulk">
            <button @click="all(true)">Выбрать все</button
            ><button id="clearLayers" @click="all(false)">Снять все</button>
          </div>
          <p v-if="!matchingGroups.length">Слоёв с таким названием нет</p>
          <details
            v-for="(group, i) in matchingGroups"
            :key="group.category"
            :open="Boolean(layerSearch.trim()) || i < 5"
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
                :checked="group.rows.every((l) => selected.has(l.id))"
                :indeterminate="
                  group.rows.some((l) => selected.has(l.id)) &&
                  !group.rows.every((l) => selected.has(l.id))
                "
                @change="
                  toggle(
                    group.rows,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />{{
                layerSearch.trim()
                  ? "Все найденные в категории"
                  : "Вся категория"
              }}</label
            >
            <label v-for="l in group.displayed" :key="l.id"
              ><input
                :checked="selected.has(l.id)"
                type="checkbox"
                :value="l.id"
                @change="
                  toggle([l], ($event.target as HTMLInputElement).checked)
                "
              />{{ l.title }}<span>{{ fmt(l.count) }}</span></label
            >
            <div v-if="group.displayed.length < group.rows.length" class="bulk">
              <button
                @click="
                  visibleRows[group.category] =
                    group.displayed.length + pageSize
                "
              >
                Показать ещё ·
                {{ fmt(group.rows.length - group.displayed.length) }} осталось
              </button>
            </div>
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
            : !selected.size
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
