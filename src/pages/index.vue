<script setup lang="ts">
import type { PortalView, Viewer } from "../shared/types.ts";
import type { Dataset } from "../shared/atlas.ts";
import AtlasVersions from "../components/AtlasVersions.vue";
import { request as post } from "../lib/client.ts";
import AtlasView from "../components/AtlasView.vue";
import AuthDialog from "../components/AuthDialog.vue";
import { ref, computed, watch } from "vue";
import { useAsyncData, useRequestFetch, useRoute, useRouter } from "#imports";
import {
  CircleHelp,
  LogIn,
  LogOut,
  MapPin,
  X,
  Map,
  History,
  Settings,
  UserRound,
} from "@lucide/vue";
import { api, roles } from "../lib/client.ts";
import MapView from "../components/MapView.vue";
import LayerVersions from "../components/LayerVersions.vue";
import AdminPanel from "../components/AdminPanel.vue";

const route = useRoute();
const request = useRequestFetch();
const {
  data: page,
  status,
  refresh,
  error,
} = await useAsyncData(
  "portal",
  () => request<PortalView>("/api/view", { query: route.query }),
  { watch: [() => route.fullPath] },
);
const viewer = computed<Viewer>(
  () =>
    page.value?.viewer ?? { role: "visitor", user: null, setupNeeded: false },
);
const {
  data: datasets,
  refresh: refreshAtlas,
  error: catalogError,
} = await useAsyncData("atlas", () => request<Dataset[]>("/api/atlas"));
const canUpload = computed(() =>
  ["operator", "admin"].includes(viewer.value.role),
);
const router = useRouter();
const tab = ref("map");
const preview = ref<number>();
const publishing = ref(false);
const published = computed(() =>
  datasets.value?.find((d) => d.published && d.state === "ready"),
);
const activeMap = computed(() => {
  if (preview.value && canUpload.value)
    return (
      datasets.value?.find(
        (d) => d.id === preview.value && d.state === "ready",
      ) ?? published.value
    );
  return route.query.layer ? undefined : published.value;
});
const dialog = ref<InstanceType<typeof AuthDialog> | null>(null);
const help = ref<HTMLDialogElement | null>(null);
const notice = ref("");

const busy = ref(false);
watch(page, () => {
  notice.value = "";
});
async function navigate(key: string) {
  notice.value = "";
  if (key === "jobs" || key === "map") await refreshAtlas();
  if (key === "map") {
    if (route.fullPath !== "/") await router.replace("/");
    else if (!published.value) await refresh();
  }
  preview.value = undefined;
  tab.value = key;
}
async function training() {
  notice.value = "";
  preview.value = undefined;
  await router.push({
    path: "/",
    query: { layer: String(page.value?.layer || 1) },
  });
  await refresh();
  tab.value = "map";
}
async function openVersion(d: Dataset) {
  if (d.published) {
    await navigate("map");
    return;
  }
  notice.value = "";
  preview.value = d.id;
  tab.value = "map";
}
async function publish(d: Dataset) {
  if (
    publishing.value ||
    !confirm(
      "Опубликовать «" +
        d.name +
        "» для всех пользователей? Предыдущую версию можно вернуть из истории.",
    )
  )
    return;
  publishing.value = true;
  try {
    await post("atlas/publish", { id: d.id });
    await navigate("map");
  } catch (e) {
    notice.value =
      e instanceof Error ? e.message : "Не удалось опубликовать карту";
  } finally {
    publishing.value = false;
  }
}
async function auth() {
  if (!viewer.value.user) {
    dialog.value?.open();
    return;
  }
  busy.value = true;
  try {
    await api.logout();
    location.reload();
  } catch (e) {
    notice.value = e instanceof Error ? e.message : "Ошибка выхода";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div v-if="page" class="portal">
    <a class="skip" href="#content">Перейти к содержанию</a>
    <header class="top flex items-center justify-between">
      <div class="brand flex items-center">
        <img src="/mark.svg" alt="" width="40" height="40" />Геопортал
        <span class="city inline-flex items-center gap-1.5"
          ><MapPin :size="17" />Москва</span
        >
      </div>
      <nav
        v-if="canUpload || datasets?.length"
        class="flex items-center gap-2"
        aria-label="Разделы"
      >
        <button
          id="mapTab"
          :class="{ active: tab === 'map' }"
          @click="navigate('map')"
        >
          <Map />Карта
        </button>
        <button
          v-if="canUpload"
          id="jobsTab"
          :class="{ active: tab === 'jobs' }"
          @click="navigate('jobs')"
        >
          <History />Версии и загрузка
        </button>
        <button
          v-if="viewer.role === 'admin'"
          id="adminTab"
          :class="{ active: tab === 'admin' }"
          @click="navigate('admin')"
        >
          <Settings />Управление
        </button>
      </nav>
      <div class="actions flex items-center gap-3">
        <button
          class="help"
          aria-label="Справка"
          title="Справка"
          @click="help?.showModal()"
        >
          <CircleHelp /><span>Справка</span>
        </button>
        <span v-if="viewer.user" id="user" class="flex items-center gap-2"
          ><UserRound />{{ roles[viewer.role] }} · {{ viewer.user }}</span
        >
        <button id="enter" class="primary" :disabled="busy" @click="auth()">
          <LogOut v-if="viewer.user" /><LogIn v-else />{{
            viewer.user ? "Выйти" : "Войти"
          }}
        </button>
      </div>
    </header>
    <p
      v-if="
        notice ||
        (tab === 'map' && !activeMap && page.message) ||
        error ||
        catalogError
      "
      id="notice"
      role="alert"
    >
      {{
        notice ||
        (catalogError ? "Не удалось обновить версии карты" : page.message) ||
        "Не удалось обновить страницу"
      }}
    </p>
    <main id="content" :class="{ workspace: tab === 'map' && !activeMap }">
      <AtlasView
        v-if="tab === 'map' && activeMap"
        :key="activeMap.id"
        :snapshot="activeMap"
        :role="viewer.role"
        :publishing="publishing"
        @error="notice = $event"
        @publish="activeMap && publish(activeMap)"
        @back="navigate('jobs')"
        @training="training"
      />
      <MapView
        v-else-if="tab === 'map' && !catalogError"
        :page="page"
        :has-publication="!!published"
        :pending="status === 'pending'"
        @error="notice = $event"
        @reload="refresh()"
        @map="navigate('map')"
      />
      <AtlasVersions
        v-if="canUpload"
        v-show="tab === 'jobs'"
        :datasets="datasets || []"
        :publishing="publishing"
        @open="openVersion"
        @publish="publish"
        @error="notice = $event"
        @refresh="refreshAtlas()"
      />
      <details v-if="tab === 'jobs' && canUpload" class="training-panel">
        <summary>Учебные слои · Парки и библиотеки</summary>
        <button class="secondary" @click="training">
          Открыть учебные слои
        </button>
        <LayerVersions :initial-layer="page.layer" @error="notice = $event" />
      </details>
      <AdminPanel
        v-if="tab === 'admin'"
        :actor="viewer.user"
        @error="notice = $event"
      />
    </main>
    <AuthDialog ref="dialog" :setup-needed="viewer.setupNeeded" />
    <dialog ref="help" aria-labelledby="helpTitle">
      <button class="close" aria-label="Закрыть справку" @click="help?.close()">
        <X />
      </button>
      <h2 id="helpTitle">Как работать с картой</h2>
      <p>
        «Карта» открывает опубликованную версию. Найдите категорию или слой в
        списке, включите нужные флажки и приближайте группы объектов. Поиск по
        названию и фильтр по тегу действуют в пределах видимой области.
      </p>
      <p>
        В разделе «Версии и загрузка» оператор или администратор выбирает файл,
        проверяет предпросмотр и публикует версию. Пока идёт обработка, на карте
        остаётся предыдущая публикация. Вернуться к ней можно из истории.
      </p>
      <p>
        До первой публикации открываются учебные слои парков и библиотек. Позже
        они доступны по кнопке «Учебные слои». У этих двух слоёв своя история и
        поиск по выделенной области.
      </p>
      <p>
        После входа аналитик может скачать GeoJSON, оператор — обновить слои,
        администратор — выполнять обе операции, просматривать журнал и назначать
        роли. После регистрации вы получаете роль посетителя.
      </p>
      <button class="primary" @click="help?.close()">Понятно</button>
    </dialog>
  </div>
  <main v-else class="panel">
    <h1>Не удалось загрузить каталог</h1>
    <button @click="refresh()">Повторить</button>
  </main>
</template>

<style lang="scss">
.training-panel {
  max-width: 1190px;
  margin: 24px auto 0;
  padding: 0 28px 40px;
  summary {
    cursor: pointer;
    font-weight: 600;
    color: #355078;
    padding: 14px 0;
  }
  .panel {
    padding: 0;
  }
  @media (max-width: 600px) {
    padding: 0 12px 32px;
  }
}
@media (max-width: 1530px) {
  .top:has(nav) {
    .city,
    #user,
    .help span {
      display: none;
    }
  }
}
@media (max-width: 1020px) {
  .top:has(nav) {
    flex-wrap: wrap;
    nav {
      order: 3;
      flex: 1 0 100%;
      justify-content: center;
      flex-wrap: wrap;
      button {
        flex: auto;
      }
    }
  }
}
@media (max-width: 540px) {
  .top:has(nav) nav button {
    flex: 1 0 45%;
    font-size: 12px;
    min-height: 38px;
  }
}
</style>
