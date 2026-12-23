import ts from "typescript-eslint";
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
      "**/.ingest/**",
      "**/dist/**",
      "**/.next/**",
      "coverage/**",
      "runtime/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs["flat/recommended"],
  {
    files: ["**/*.{js,mjs,vue,ts}"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    rules: {
      "no-unused-vars": ["error", { caughtErrors: "none" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
    },
  },
  {
    files: ["src/**/*.vue", "src/map/**/*.ts", "src/lib/**/*.ts"],
    languageOptions: { globals: globals.browser },
    rules: { "vue/no-v-html": "error", "vue/require-explicit-emits": "error" },
  },
  {
    files: ["src/app.vue", "src/pages/**/*.vue"],
    rules: { "vue/multi-word-component-names": "off" },
  },
  {
    files: ["src/server/**/*.ts", "*.mjs", "tests/**/*.js", "scripts/**/*.js"],
    languageOptions: { globals: globals.node },
  },
  { files: ["tests/**", "scripts/**"], rules: { "no-console": "off" } },
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: ts.parser } },
  },
  {
    files: ["**/*.{ts,vue}"],
    rules: {
      "no-undef": "off",
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": "error",
    },
  },
  prettier,
];
