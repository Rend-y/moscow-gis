<script setup lang="ts">
import { onMounted, ref } from "vue";
import { FileUp, FileCheck2, History } from "@lucide/vue";
import { api } from "../lib/client.ts";
import type { Layer, JobSummary, Job } from "../shared/types.ts";
const props = defineProps({ initialLayer: { type: Number, required: true } });
const emit = defineEmits(["error"]);
const layer = ref(props.initialLayer),
  layers = ref<Layer[]>([]),
  rows = ref<JobSummary[]>([]),
  file = ref<HTMLInputElement | null>(null);
const report = ref(""),
  busy = ref(true);
async function run(fn: () => Promise<void>) {
  busy.value = true;
  emit("error", "");
  try {
    await fn();
  } catch (e) {
    emit("error", e instanceof Error ? e.message : "Ошибка запроса");
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  const [catalog, history] = await Promise.all([
    api.catalog(),
    api.jobs(layer.value),
  ]);
  layers.value = catalog.layers;
  rows.value = history;
}
onMounted(() => run(refresh));
function describe(job: Job) {
  const errors = job.issues.filter((i) => !i.warning).length;
  report.value = [
    "Задание № " +
      job.id +
      " · " +
      job.status +
      " · Ошибок: " +
      errors +
      " · Предупреждений: " +
      (job.issues.length - errors),
    ...job.issues.map(
      (i) => "№ " + i.row + " · " + (i.warning ? "Замечание: " : "") + i.msg,
    ),
  ].join("\n");
}
async function upload() {
  const f = file.value?.files?.[0];
  if (!f || f.size > 4194304) throw Error("Выберите файл размером до 4 МиБ");
  let data;
  try {
    data = JSON.parse(await f.text());
  } catch {
    throw Error("Ошибка JSON");
  }
  describe(await api.importLayer(layer.value, data));
  await refresh();
}
async function publish(version: number | null) {
  if (
    !confirm(
      version
        ? "Опубликовать версию " + version + "?"
        : "Снять слой с публикации?",
    )
  )
    return;
  await api.publish(layer.value, version);
  await refresh();
  report.value = version ? "На карте версия " + version : "Слой скрыт с карты";
}
</script>
<template>
  <div id="jobs" class="panel">
    <h2>Учебные данные</h2>
    <section>
      <h2 class="flex items-center gap-2">
        <FileUp />Обновить один учебный слой
      </h2>
      <p class="muted">
        Выберите точечный GeoJSON до 4 МиБ. Изменения касаются только выбранного
        учебного слоя. Основная карта сохранится.
      </p>
      <div class="row">
        <label
          >Слой<select
            id="layer"
            v-model="layer"
            :disabled="busy"
            @change="
              if (file) file.value = '';
              report = '';
              rows = [];
              run(refresh);
            "
          >
            <option v-for="l in layers" :key="l.id" :value="l.id">
              {{ l.title }} · {{ l.current ? "v" + l.current : "скрыт" }}
            </option>
          </select></label
        >
        <label
          >Файл<input id="file" ref="file" type="file" accept=".geojson,.json"
        /></label>
        <button
          id="upload"
          :disabled="busy"
          class="primary"
          @click="run(upload)"
        >
          <FileCheck2 />Проверить и сохранить
        </button>
      </div>
      <div
        v-if="report"
        id="protocol"
        role="status"
        :class="{ rejected: /REJECTED|FAILED/.test(report) }"
      >
        {{ report }}
      </div>
    </section>
    <section>
      <div class="flex flex-wrap justify-between items-center gap-2 mb-4">
        <h2 class="flex gap-2 items-center"><History />История загрузок</h2>
        <button
          id="hide"
          class="danger"
          :disabled="busy"
          @click="run(() => publish(null))"
        >
          Снять публикацию
        </button>
      </div>
      <div class="scroll">
        <table id="history">
          <thead>
            <tr>
              <th
                v-for="h in [
                  '№',
                  'Время UTC',
                  'Объектов',
                  'Итог',
                  'Версия',
                  'Действия',
                ]"
                :key="h"
              >
                {{ h }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id">
              <td>{{ r.id }}</td>
              <td>{{ r.stamp }}</td>
              <td>{{ r.total }}</td>
              <td>
                <span
                  class="code"
                  :class="{ rejected: r.status !== 'SAVED' }"
                  >{{ r.status }}</span
                >
              </td>
              <td>{{ r.version || "—" }}</td>
              <td>
                <button
                  :disabled="busy"
                  @click="run(async () => describe(await api.job(r.id)))"
                >
                  Протокол
                </button>
                <button
                  v-if="r.version"
                  :disabled="busy"
                  @click="run(() => publish(r.version))"
                >
                  Опубликовать
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
