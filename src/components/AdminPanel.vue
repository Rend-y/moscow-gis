<script setup>
import { ref, onMounted } from "vue";
import { UserCog, ListFilter } from "@lucide/vue";
import { roles, api } from "../lib/client.js";
const emit = defineEmits(["error"]);
const form = ref(null),
  rows = ref([]),
  role = ref("visitor"),
  busy = ref(true);
async function refresh(assign = false) {
  busy.value = true;
  emit("error", "");
  try {
    const params = new URLSearchParams(new FormData(form.value));
    const from = params.get("from"),
      to = params.get("to");
    if (from && to && from > to) throw Error("Начало периода позже конца");
    if (assign) await api("role", { role: role.value });
    const data = await api("admin?" + params);
    role.value = data.users.find((u) => u.login === "guest").role;
    rows.value = data.log;
  } catch (e) {
    emit("error", e.message);
  } finally {
    busy.value = false;
  }
}
onMounted(() => refresh());
</script>
<template>
  <div id="admin" class="panel">
    <h1>Управление</h1>
    <section class="flex flex-wrap items-center justify-between gap-4">
      <h2 class="flex gap-2 items-center">
        <UserCog />Права пользователя guest
      </h2>
      <div class="row">
        <select id="role" v-model="role" aria-label="Роль" :disabled="busy">
          <option
            v-for="key in ['visitor', 'operator', 'analyst']"
            :key="key"
            :value="key"
          >
            {{ roles[key] }}
          </option>
        </select>
        <button
          id="assign"
          class="primary"
          :disabled="busy"
          @click="refresh(true)"
        >
          Назначить роль
        </button>
      </div>
    </section>
    <section>
      <h2 class="flex items-center gap-2"><ListFilter />Журнал событий</h2>
      <form id="period" ref="form" class="row my-4" @submit.prevent="refresh()">
        <label>Начало периода<input name="from" type="date" /></label
        ><label>Конец периода<input name="to" type="date" /></label>
        <label
          >Действие<input name="action" placeholder="Часть названия"
        /></label>
        <button :disabled="busy" class="primary">Применить</button>
      </form>
      <div class="scroll">
        <table id="log">
          <thead>
            <tr>
              <th>Время UTC</th>
              <th>Пользователь</th>
              <th>Действие</th>
              <th>Подробности</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id">
              <td>{{ r.stamp }}</td>
              <td>{{ r.actor }}</td>
              <td>{{ r.action }}</td>
              <td>{{ r.detail }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="!busy && !rows.length">Записи не найдены</p>
      </div>
    </section>
  </div>
</template>
