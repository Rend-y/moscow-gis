import fs from "node:fs";
import type { Tags } from "../shared/atlas.ts";
const rules: [string, string, string, string, string][] = JSON.parse(
  fs.readFileSync("data/rules.json", "utf8"),
);
const compiled = rules.map(([condition, category, label, color, icon]) => {
  const [key, expected] = condition.split("=");
  return { key, expected, category, label, color, icon };
});
const ignore =
  /^(?:name|note|id|code|description|source|addr|ref|access|wheelchair|opening_hours|contact|website|phone|operator|wikidata|wikipedia|level|height|@.*)(:|$)/i;
const scalar = (v: unknown) =>
  ["string", "number", "boolean"].includes(typeof v) ? String(v).trim() : "";
export function classify(tags: Tags) {
  for (const { key, expected, category, label, color, icon } of compiled) {
    if (!Object.hasOwn(tags, key)) continue;
    const values = scalar(tags[key])
      .split(";")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean);
    if (values.length && (expected === "*" || values.includes(expected)))
      return {
        category,
        title: label === "*" ? values[0] : label,
        color,
        icon,
      };
  }
  const key = Object.keys(tags)
    .sort()
    .find((k) => !ignore.test(k) && scalar(tags[k]));
  const category = key ? "Прочие · " + key : "Прочие объекты";
  const val = key ? scalar(tags[key]) : "";
  return {
    category,
    title: key
      ? val.length <= 45 && !/^\d{5,}$/.test(val)
        ? val
        : "Другие значения"
      : "Без классификатора",
    color: "#586b87",
    icon: "pin",
  };
}
