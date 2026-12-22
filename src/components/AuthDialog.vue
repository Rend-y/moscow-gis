<script setup lang="ts">
import { ref, nextTick } from "vue";
import { X, ShieldCheck, ArrowRight } from "@lucide/vue";
import { api } from "../lib/client.ts";
defineProps<{ setupNeeded: boolean }>();
const titles = {
  login: "Вход в геопортал",
  register: "Регистрация",
  setup: "Первый администратор",
};
type Mode = keyof typeof titles;
const dialog = ref<HTMLDialogElement | null>(null),
  field = ref<HTMLInputElement | null>(null);
const mode = ref<Mode>("login"),
  login = ref(""),
  password = ref(""),
  confirm = ref(""),
  code = ref(""),
  message = ref(""),
  busy = ref(false);
function clear() {
  password.value = confirm.value = code.value = message.value = "";
}
function switchTo(next: Mode) {
  clear();
  mode.value = next;
  nextTick(() => field.value?.focus());
}
defineExpose({
  open() {
    switchTo("login");
    dialog.value?.showModal();
  },
});
async function submit() {
  if (busy.value) return;
  if (mode.value !== "login" && password.value !== confirm.value) {
    message.value = "Пароли не совпадают";
    return;
  }
  busy.value = true;
  try {
    const data = { login: login.value, password: password.value };
    if (mode.value === "setup")
      await api.setup({ ...data, code: code.value.trim() });
    else await api[mode.value](data);
    location.reload();
  } catch (e) {
    message.value = e instanceof Error ? e.message : "Не удалось войти";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <dialog
    ref="dialog"
    aria-labelledby="authTitle"
    @close="clear"
    @cancel="busy && $event.preventDefault()"
  >
    <button
      class="close"
      aria-label="Закрыть"
      :disabled="busy"
      @click="dialog?.close()"
    >
      <X />
    </button>
    <form id="auth" class="grid gap-4" @submit.prevent="submit">
      <h2 id="authTitle">{{ titles[mode] }}</h2>
      <p v-if="mode === 'register'" class="muted">
        После регистрации вы войдёте как посетитель. Дополнительные права
        назначает администратор.
      </p>
      <label v-if="mode === 'setup'"
        >Одноразовый код из окна сервера<input
          id="code"
          v-model="code"
          autocomplete="one-time-code"
          required
      /></label>
      <label
        >Логин<input
          id="login"
          ref="field"
          v-model.trim="login"
          autocomplete="username"
          minlength="3"
          maxlength="32"
          required
          autofocus
          :placeholder="mode === 'login' ? 'Ваш логин' : 'От 3 до 32 знаков'"
      /></label>
      <label
        >Пароль<input
          id="password"
          v-model="password"
          type="password"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          minlength="10"
          maxlength="128"
          required
          :placeholder="mode === 'login' ? 'Ваш пароль' : 'Не менее 10 знаков'"
      /></label>
      <label v-if="mode !== 'login'"
        >Повторите пароль<input
          id="confirm"
          v-model="confirm"
          type="password"
          autocomplete="new-password"
          required
      /></label>
      <p v-if="message" role="alert">{{ message }}</p>
      <button class="primary" :disabled="busy">
        {{
          busy
            ? "Подождите…"
            : mode === "login"
              ? "Войти"
              : mode === "setup"
                ? "Создать администратора"
                : "Зарегистрироваться"
        }}
        <ArrowRight />
      </button>
      <button
        v-if="mode === 'login'"
        id="register"
        type="button"
        :disabled="busy"
        @click="switchTo('register')"
      >
        Создать аккаунт
      </button>
      <button v-else type="button" :disabled="busy" @click="switchTo('login')">
        Вернуться ко входу
      </button>
      <button
        v-if="setupNeeded && mode === 'login'"
        id="setup"
        type="button"
        :disabled="busy"
        @click="switchTo('setup')"
      >
        <ShieldCheck />Создать администратора
      </button>
    </form>
  </dialog>
</template>
<style scoped lang="scss">
#auth {
  min-width: 0;
  label {
    display: grid;
    gap: 6px;
  }
  h2 {
    padding-right: 28px;
  }
  p {
    margin: 0;
  }
  input {
    width: 100%;
    min-width: 0;
  }
  #setup {
    border: 0;
    color: #315097;
    font-size: 14px;
  }
}
</style>
