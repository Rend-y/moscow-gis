<script setup lang="ts">
import type { PortalView, Viewer } from "../shared/types.ts";
import type { Dataset } from "../shared/atlas.ts";
import { Layers, Upload } from "@lucide/vue";
import AtlasView from "../components/AtlasView.vue";
import AuthDialog from "../components/AuthDialog.vue";
import { ref, computed, watch } from "vue";
import { useAsyncData, useRequestFetch, useRoute } from "#imports";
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
const { data: datasets, refresh: refreshAtlas } = await useAsyncData(
  "atlas",
  () => request<Dataset[]>("/api/atlas"),
);
const canUpload = computed(() =>
  ["operator", "admin"].includes(viewer.value.role),
);
const tab = ref(
  datasets.value?.some((d) => d.published) && !route.fullPath.includes("?")
    ? "atlas"
    : "map",
);
const dialog = ref<InstanceType<typeof AuthDialog> | null>(null);
const help = ref<HTMLDialogElement | null>(null);
const notice = ref("");

const busy = ref(false);
watch(page, () => {
  notice.value = "";
});
async function navigate(key: string) {
  if (key === "map" && tab.value !== "map") await refresh();
  tab.value = key;
  notice.value = "";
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
          id="atlasTab"
          :class="{ active: tab === 'atlas' }"
          @click="navigate('atlas')"
        >
          <Layers />Слои по тегам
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
    <p v-if="notice || page.message || error" id="notice" role="alert">
      {{ notice || page.message || "Не удалось обновить страницу" }}
    </p>
    <main id="content" :class="{ workspace: tab === 'map' }">
      <MapView
        v-if="tab === 'map'"
        :page="page"
        :pending="status === 'pending'"
        @error="notice = $event"
        @reload="refresh()"
      />
      <AtlasView
        v-if="tab === 'atlas'"
        :datasets="datasets || []"
        :role="viewer.role"
        @refresh="refreshAtlas()"
        @error="notice = $event"
      />
      <div v-if="tab === 'jobs'" class="open-atlas">
        <button class="primary" @click="navigate('atlas')">
          <Upload />Загрузить один файл по тегам
        </button>
      </div>
      <LayerVersions
        v-if="tab === 'jobs'"
        :initial-layer="page.layer"
        @error="notice = $event"
      />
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
        Для общего файла выберите «Слои по тегам». Оператор загружает снимок,
        проверяет группы и публикует его. Включайте слои флажками, приближайте
        группы точек и фильтруйте объекты по тегам.
      </p>
      <p>
        Выберите парки или библиотеки. Введите часть названия и нажмите Enter.
        Откройте объект из списка или нажмите на его номер на карте.
      </p>
      <p>
        Чтобы сузить поиск, нажмите «Выделить область» и протяните рамку. Можно
        также ввести границы кнопкой справа от неё. «Весь слой» сбрасывает поиск
        и область.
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
.open-atlas {
  max-width: 1190px;
  margin: 24px auto 0;
  padding: 0 24px;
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
