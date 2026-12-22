import { defineNuxtConfig } from "nuxt/config";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const legacy = [
  "catalog",
  "features",
  "export",
  "login",
  "logout",
  "import",
  "publish",
  "jobs",
  "report",
  "admin",
  "role",
];
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  srcDir: "src/",
  serverDir: "src/server",
  ssr: true,
  devtools: { enabled: false },
  telemetry: false,
  app: {
    head: {
      htmlAttrs: { lang: "ru" },
      title: "Геопортал Москвы",
      meta: [
        {
          name: "description",
          content: "Парки, сады и библиотеки Москвы на интерактивной карте",
        },
      ],
      link: [{ rel: "icon", href: "/mark.svg" }],
    },
  },
  css: [
    "@fontsource-variable/inter/index.css",
    "~/assets/tailwind.css",
    "~/assets/main.scss",
  ],
  vite: { plugins: [tailwindcss()] },
  nitro: {
    preset: "node-server",
    compressPublicAssets: false,
    handlers: legacy.map((name) => ({
      route: "/" + name,
      handler: fileURLToPath(
        new URL("./src/server/api/[operation].js", import.meta.url),
      ).replaceAll("\\", "/"),
    })),
  },
});
