<script setup>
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
import { api, roles } from "../lib/client.js";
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
  () => request("/api/view", { query: route.query }),
  { watch: [() => route.fullPath] },
);
const viewer = computed(() => page.value?.viewer);
const tab = ref("map");
const dialog = ref(null);
const help = ref(null);
const notice = ref("");
const authError = ref("");
const busy = ref(false);
watch(page, () => {
  notice.value = "";
});
async function navigate(key) {
  if (key === "map" && tab.value !== "map") await refresh();
  tab.value = key;
  notice.value = "";
}
async function auth(event) {
  if (!viewer.value.user && !event) {
    authError.value = "";
    dialog.value.showModal();
    return;
  }
  busy.value = true;
  try {
    if (event)
      await api("login", Object.fromEntries(new FormData(event.currentTarget)));
    else await api("logout", {});
    location.reload();
  } catch (e) {
    if (event) authError.value = e.message;
    else notice.value = e.message;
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
        v-if="['admin', 'operator'].includes(viewer.role)"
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
          v-if="viewer.role === 'operator'"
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
          @click="help.showModal()"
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
      <LayerVersions
        v-if="tab === 'jobs'"
        :initial-layer="page.layer"
        @error="notice = $event"
      />
      <AdminPanel v-if="tab === 'admin'" @error="notice = $event" />
    </main>
    <dialog ref="dialog" aria-labelledby="authTitle">
      <button class="close" aria-label="Закрыть" @click="dialog.close()">
        <X />
      </button>
      <form id="auth" class="grid gap-4" @submit.prevent="auth">
        <h2 id="authTitle">Вход в геопортал</h2>
        <label
          >Логин<input
            id="login"
            name="name"
            autocomplete="username"
            required
            autofocus
        /></label>
        <label
          >Пароль<input
            id="password"
            type="password"
            name="password"
            autocomplete="current-password"
            required
        /></label>
        <p class="muted">
          Учебные записи — analyst, operator, admin и guest. К логину добавьте
          -8, например operator-8.
        </p>
        <p v-if="authError" role="alert">{{ authError }}</p>
        <button class="primary" :disabled="busy">Войти</button>
      </form>
    </dialog>
    <dialog ref="help" aria-labelledby="helpTitle">
      <button class="close" aria-label="Закрыть справку" @click="help.close()">
        <X />
      </button>
      <h2 id="helpTitle">Как работать с картой</h2>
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
        администратор — посмотреть журнал и изменить роль гостя.
      </p>
      <button class="primary" @click="help.close()">Понятно</button>
    </dialog>
  </div>
  <main v-else class="panel">
    <h1>Не удалось загрузить каталог</h1>
    <button @click="refresh()">Повторить</button>
  </main>
</template>
