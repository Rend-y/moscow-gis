import js from "@eslint/js";
import vue from "eslint-plugin-vue";
import globals from "globals";
import prettier from "eslint-config-prettier";

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/.nuxt/**",
      "**/.output/**",
      "**/dist/**",
      "**/.next/**",
      "coverage/**",
      "runtime/**",
    ],
  },
  js.configs.recommended,
  ...vue.configs["flat/recommended"],
  {
    files: ["**/*.{js,mjs,vue}"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    rules: {
      "no-unused-vars": ["error", { caughtErrors: "none" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
    },
  },
  {
    files: ["src/**/*.vue", "src/map/**/*.js", "src/lib/**/*.js"],
    languageOptions: { globals: globals.browser },
    rules: { "vue/no-v-html": "error", "vue/require-explicit-emits": "error" },
  },
  {
    files: ["src/app.vue", "src/pages/**/*.vue"],
    rules: { "vue/multi-word-component-names": "off" },
  },
  {
    files: ["src/server/**/*.js", "*.mjs", "tests/**/*.js", "scripts/**/*.js"],
    languageOptions: { globals: globals.node },
  },
  { files: ["tests/**", "scripts/**"], rules: { "no-console": "off" } },
  prettier,
];
