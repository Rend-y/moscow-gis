<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from "vue";
import { Upload, Layers, Eye, Check, Map, AlertCircle } from "@lucide/vue";
import type { Dataset } from "../shared/atlas.ts";
const props = defineProps<{ datasets: Dataset[]; publishing: boolean }>();
const emit = defineEmits<{
  refresh: [];
  error: [message: string];
  open: [d: Dataset];
  publish: [d: Dataset];
}>();
const picker = ref<HTMLInputElement>();
const uploading = ref(false),
  percent = ref(0),
  lastUpload = ref<number>();
const reading = computed(() =>
  props.datasets.find((d) => d.state === "reading"),
);
const fmt = (n: number) => n.toLocaleString("ru-RU");
let poll: ReturnType<typeof setInterval> | undefined;
watch(
  reading,
  (job) => {
    if (!job) {
      clearInterval(poll);
      poll = undefined;
    } else if (!poll && import.meta.client)
      poll = setInterval(() => emit("refresh"), 1500);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearInterval(poll));
async function upload(file?: File) {
  if (!file || uploading.value || reading.value) return;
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
    lastUpload.value = result.id;
    emit("refresh");
  } catch (e) {
    emit("error", e instanceof Error ? e.message : "Не удалось загрузить файл");
  } finally {
    if (picker.value) picker.value.value = "";
    uploading.value = false;
  }
}
</script>
<template>
  <div class="panel versions">
    <h1>Версии и загрузка</h1>
    <section
      class="drop-file"
      @dragover.prevent
      @drop.prevent="upload($event.dataTransfer?.files[0])"
    >
      <div>
        <h2 class="flex items-center gap-2"><Upload />Загрузить карту</h2>
        <p class="muted">
          Перетащите файл OSM PBF, OSM XML или GeoJSON до 8 ГиБ. После загрузки
          проверьте слои и опубликуйте версию, чтобы она появилась на карте у
          всех.
        </p>
        <div v-if="uploading || reading" role="status">
          <strong>{{
            uploading ? "Передача файла · " + percent + " %" : reading?.progress
          }}</strong>
          <progress v-if="uploading" :value="percent" max="100" /><progress
            v-else
          />
        </div>
      </div>
      <input
        id="atlasFile"
        ref="picker"
        hidden
        type="file"
        accept=".pbf,.geojson,.json,.osm,.xml"
        @change="upload(picker?.files?.[0])"
      />
      <button
        id="pickAtlas"
        class="primary"
        :disabled="uploading || !!reading"
        @click="picker?.click()"
      >
        <Upload />Выбрать файл
      </button>
    </section>
    <section>
      <h2 class="flex items-center gap-2"><Layers />Версии карты</h2>
      <p v-if="!datasets.length" class="muted">
        Здесь появятся загруженные файлы. Пока на карте доступны учебные слои.
      </p>
      <article
        v-for="d in datasets"
        :key="d.id"
        :data-version="d.id"
        :class="{ recent: d.id === lastUpload }"
      >
        <div>
          <strong>№ {{ d.id }} · {{ d.name }}</strong>
          <span v-if="d.published" class="is-live"
            ><Check :size="16" />На карте</span
          >
          <span v-else-if="d.state === 'ready'" class="muted">
            · Не опубликовано</span
          >
          <small
            >{{ d.stamp }} UTC<template v-if="d.summary">
              · {{ fmt(d.summary.total) }} объектов ·
              {{ fmt(d.summary.layers.length) }} слоёв · Пропущено
              {{ fmt(d.summary.skipped) }}</template
            ></small
          >
          <small v-if="d.state === 'failed'" role="alert" class="failed"
            ><AlertCircle :size="16" /> {{ d.progress }}</small
          >
          <small v-if="d.state === 'reading'">{{ d.progress }}</small>
        </div>
        <div v-if="d.state === 'ready'" class="version-actions">
          <button @click="emit('open', d)">
            <Map v-if="d.published" /><Eye v-else />{{
              d.published ? "Открыть карту" : "Предпросмотр"
            }}
          </button>
          <button
            v-if="!d.published"
            class="primary"
            :disabled="publishing"
            @click="emit('publish', d)"
          >
            Опубликовать
          </button>
        </div>
      </article>
    </section>
  </div>
</template>
<style scoped lang="scss">
.versions {
  padding-bottom: 0;
  .drop-file,
  article,
  .version-actions {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .drop-file,
  article {
    justify-content: space-between;
  }
  .drop-file {
    border: 2px dashed #b6c8ed;
    background: #f8fbff;
  }
  .drop-file > div,
  article > div:first-child {
    flex: 1 1 360px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .drop-file p {
    margin-bottom: 0;
    max-width: 70ch;
  }
  progress {
    display: block;
    width: 100%;
    margin-top: 8px;
    accent-color: #2554cf;
  }
  article {
    border-top: 1px solid #dce4ef;
    padding: 18px 0;
  }
  article:first-of-type {
    margin-top: 18px;
  }
  article:last-child {
    padding-bottom: 0;
  }
  small {
    display: block;
    color: #50627a;
    margin-top: 6px;
    line-height: 1.55;
  }
  .recent strong {
    color: #244fc5;
  }
  .is-live,
  .failed {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 13px;
    font-weight: 600;
  }
  .is-live {
    background: #def6ec;
    color: #087257;
    border-radius: 20px;
    padding: 4px 10px;
    margin-left: 8px;
  }
  .failed {
    color: #9e2f26;
  }
  @media (max-width: 600px) {
    padding: 20px 12px 0;
    section {
      padding: 16px;
    }
    .version-actions button {
      width: 100%;
    }
  }
}
</style>
