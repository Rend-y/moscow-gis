import fs from "node:fs";
import type { Tags } from "../shared/atlas.ts";

const rules: [string, string, string, string, string][] = JSON.parse(
  fs.readFileSync("data/rules.json", "utf8"),
);
interface Rule {
  order: number;
  expected: string;
  category: string;
  label: string;
  color: string;
  icon: string;
}
// Inspect only keys present on the feature, preserving the global rule order.
const byKey = new Map<string, Rule[]>();
rules.forEach(([condition, category, label, color, icon], order) => {
  const [key, expected] = condition.split("=");
  const bucket = byKey.get(key) ?? [];
  bucket.push({ order, expected, category, label, color, icon });
  byKey.set(key, bucket);
});
const scalar = (v: unknown) =>
  ["string", "number", "boolean"].includes(typeof v) ? String(v).trim() : "";
const metadata =
  /^(?:(?:alt_|old_|official_|short_|local_|int_)?name|note|id|code|description|source|addr|ref|access|wheelchair|opening_hours|contact|website|phone|email|operator|wikidata|wikipedia|level|height|width|length|layer|material|colour|surface|fixme|check_date|start_date|brand|postal_code|inscription|ele|incline|depth|direction|lit|area|building:levels|roof:height|designation|url|@.*)(:|$)/i;
const lifecycle =
  /^(disused|abandoned|demolished|removed|was|construction|proposed):(.+)$/;
function extra(category: string, title: string) {
  return { category, title, color: "#586b87", icon: "pin" };
}
function fallback(tags: Tags, geometry: string) {
  const keys = Object.keys(tags)
    .filter((k) => scalar(tags[k]))
    .sort();
  const status = keys.find(
    (k) => lifecycle.test(k) && byKey.has(k.slice(k.indexOf(":") + 1)),
  );
  if (status)
    return extra("Состояние объектов", status + " = " + scalar(tags[status]));
  const key = keys.find((k) => !metadata.test(k));
  if (!key && keys.some((k) => k.startsWith("addr:")))
    return extra(
      "Адреса",
      tags["addr:housenumber"] ? "Номера домов" : "Адресные сведения",
    );
  if (key) {
    const value = scalar(tags[key]);
    return extra("Дополнительные признаки", key + " = " + value);
  }
  if (tags.fixme) return extra("Картографические заметки", "Требуют уточнения");
  if (tags.note || tags.description)
    return extra("Картографические заметки", "Примечания и описания");
  if (tags.postal_code) return extra("Адреса", "Почтовые индексы");
  if (tags.level !== undefined)
    return extra("Внутри зданий", "Отметки уровней");
  if (tags.ref) return extra("Справочные объекты", "Обозначения");
  if (tags.name || tags["name:ru"])
    return extra("Справочные объекты", "Именованные " + shape(geometry));
  if (keys.some((k) => k.startsWith("source")))
    return extra("Картографические заметки", "Источники данных");
  if (tags.access) return extra("Доступная среда", "Условия доступа");
  if (tags.surface) return extra("Дороги", "Сведения о покрытии");
  return extra("Справочные объекты", "Только атрибуты · " + shape(geometry));
}
function shape(geometry: string) {
  if (geometry.includes("Point")) return "точки";
  if (geometry.includes("Line")) return "линии";
  if (geometry.includes("Polygon")) return "контуры";
  return "объекты";
}
export function classify(tags: Tags, geometry = "") {
  let best: Rule | undefined;
  let title = "";
  for (const key of Object.keys(tags)) {
    const bucket = byKey.get(key);
    if (!bucket || (best && best.order < bucket[0].order)) continue;
    const values = scalar(tags[key])
      .toLowerCase()
      .split(";")
      .map((v) => v.trim())
      .filter(Boolean);
    if (!values.length) continue;
    for (const rule of bucket) {
      if (best && rule.order >= best.order) break;
      if (rule.expected === "*" || values.includes(rule.expected)) {
        best = rule;
        title = rule.label === "*" ? values[0] : rule.label;
        break;
      }
    }
  }
  if (!best) return fallback(tags, geometry);
  return { category: best.category, title, color: best.color, icon: best.icon };
}
