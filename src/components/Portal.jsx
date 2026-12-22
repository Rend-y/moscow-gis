"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { api, roles } from "../lib/client";
import MapView from "./MapView";
import Versions from "./Versions";
import Admin from "./Admin";

const titles = {
  map: "Карта объектов",
  jobs: "Версии и загрузка",
  admin: "Управление",
};
export default function Portal({ viewer, layer, q, bbox, result, message }) {
  const router = useRouter();
  const [tab, setTab] = useState("map");
  const [error, setError] = useState(message);
  const [authError, setAuthError] = useState("");
  const dialog = useRef(null);
  const tabs = ["map"];
  if (viewer.role === "operator") tabs.push("jobs");
  if (viewer.role === "admin") tabs.push("admin");
  function navigate(key) {
    setError("");
    if (key === "map" && tab === "jobs") router.refresh();
    setTab(key);
  }
  async function exit() {
    if (!viewer.user) {
      dialog.current.showModal();
      return;
    }
    try {
      await api("logout", {});
      location.reload();
    } catch (e) {
      setError(e.message);
    }
  }
  async function login(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api("login", values);
      location.reload();
    } catch (e) {
      setAuthError(e.message);
    }
  }
  return (
    <>
      <header>
        <strong>
          <svg width="26" height="28" viewBox="0 0 26 28" aria-hidden="true">
            <path fill="#8adbb6" d="M1 7 13 1 25 7 13 13Z" />
            <path
              stroke="#8adbb6"
              strokeWidth="2.5"
              fill="none"
              d="M1 13 13 19 25 13 M1 19 13 25 25 19"
            />
          </svg>
          Геопортал
        </strong>
        <nav>
          {tabs.map((k) => (
            <button
              key={k}
              id={k + "Tab"}
              className={tab === k ? "active" : ""}
              onClick={() => navigate(k)}
            >
              {k === "map" ? "Карта" : titles[k]}
            </button>
          ))}
        </nav>
        <span id="user">
          {roles[viewer.role]}
          {viewer.user ? " · " + viewer.user : ""}
        </span>
        <button id="enter" onClick={exit}>
          {viewer.user ? "Выйти" : "Войти"}
        </button>
      </header>
      <main>
        <h1>{titles[tab]}</h1>
        <div className="muted">Москва · Парки, сады и библиотеки</div>
        <div id="notice" role="alert">
          {error}
        </div>
        {tab === "map" && (
          <MapView {...{ viewer, layer, q, bbox, result, setError }} />
        )}
        {tab === "jobs" && (
          <Versions initialLayer={layer} setError={setError} />
        )}
        {tab === "admin" && <Admin setError={setError} />}
      </main>
      <dialog id="dialog" ref={dialog}>
        <form id="auth" onSubmit={login}>
          <h2>Вход в учебную систему</h2>
          <label>
            Логин
            <input id="login" name="name" required autoComplete="username" />
          </label>
          <label>
            Пароль
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <p className="muted">
            Логины: analyst, operator, admin, guest. Пароль — логин с окончанием
            -8, например operator-8.
          </p>
          <div className="row">
            <button className="primary">Войти</button>
            <button type="button" onClick={() => dialog.current.close()}>
              Отмена
            </button>
          </div>
          <p className="error" role="alert">
            {authError}
          </p>
        </form>
      </dialog>
    </>
  );
}
