<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { UserCog, ListFilter } from "@lucide/vue";
import { roles, api } from "../lib/client.ts";
import type { Account, Role, AuditEntry } from "../shared/types.ts";
const props = defineProps<{ actor: string | null }>();
const emit = defineEmits<{ error: [message: string] }>();
const users = ref<Account[]>([]),
  target = ref(""),
  rows = ref<AuditEntry[]>([]),
  role = ref<Role>("visitor"),
  busy = ref(true),
  feedback = ref("");
const current = computed(() =>
  users.value.find((u) => u.login === target.value),
);
const filters = ref({ from: "", to: "", action: "" });
watch(target, () => {
  role.value = current.value?.role ?? "visitor";
  feedback.value = "";
});
async function refresh(assign = false) {
  busy.value = true;
  emit("error", "");
  try {
    if (assign) {
      const updated = await api.assign(target.value, role.value);
      feedback.value =
        "Роль пользователя " +
        updated.login +
        " изменена на «" +
        roles[updated.role] +
        "»";
    }
    users.value = (await api.users()).filter((u) => u.login !== props.actor);
    if (!current.value) target.value = users.value[0]?.login ?? "";
    role.value = current.value?.role ?? "visitor";
    rows.value = await api.audit(new URLSearchParams(filters.value));
  } catch (e) {
    emit("error", e instanceof Error ? e.message : "Ошибка запроса");
  } finally {
    busy.value = false;
  }
}
onMounted(() => refresh());
</script>
<template>
  <div id="admin" class="panel">
    <h1>Управление</h1>
    <section>
      <h2 class="flex gap-2 items-center"><UserCog />Права пользователей</h2>
      <div v-if="users.length" class="row mt-4">
        <label
          >Пользователь<select
            id="userSelect"
            v-model="target"
            :disabled="busy"
          >
            <option v-for="u in users" :key="u.login" :value="u.login">
              {{ u.login }} · {{ roles[u.role] }}
            </option>
          </select></label
        >
        <label
          >Новая роль<select id="role" v-model="role" :disabled="busy">
            <option v-for="(label, key) in roles" :key="key" :value="key">
              {{ label }}
            </option>
          </select></label
        >
        <button
          id="assign"
          class="primary"
          :disabled="busy || role === current?.role"
          @click="refresh(true)"
        >
          Назначить роль
        </button>
      </div>
      <p v-else-if="!busy" class="muted">
        Других пользователей пока нет. После регистрации они появятся здесь.
      </p>
      <p v-if="feedback" role="status" class="mt-4">{{ feedback }}</p>
    </section>
    <section>
      <h2 class="flex items-center gap-2"><ListFilter />Журнал событий</h2>
      <form id="period" class="row my-4" @submit.prevent="refresh()">
        <label
          >Начало периода<input
            v-model="filters.from"
            name="from"
            type="date" /></label
        ><label
          >Конец периода<input v-model="filters.to" name="to" type="date"
        /></label>
        <label
          >Действие<input
            v-model="filters.action"
            name="action"
            placeholder="Часть названия"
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
