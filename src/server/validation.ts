import type { Issue, PointRow } from "../shared/types.ts";
export class Problem extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export function isObject(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
function check(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new Problem(message, status);
}
const inside = (a: unknown, b: number) =>
  typeof a === "number" && Number.isFinite(a) && Math.abs(a) <= b;
const valid = (s: unknown, max: number): s is string =>
  typeof s === "string" && !!s.trim() && s.length <= max;
function validate(data: unknown) {
  check(isObject(data), "Нужен GeoJSON");
  const rows = data?.features;
  check(
    data?.type === "FeatureCollection" &&
      Array.isArray(rows) &&
      rows.length > 0 &&
      rows.length <= 10000,
    "Требуется от 1 до 10 000 объектов",
  );
  check(!("crs" in data), "Удалите crs после перевода данных в WGS 84");
  const points: Omit<PointRow, "id">[] = [];
  const seen = new Set<string>(),
    issues: Issue[] = [];
  rows.forEach((x: unknown, i) => {
    const f = isObject(x) ? x : {};
    const g = isObject(f.geometry) ? f.geometry : {},
      c = g?.coordinates,
      p = isObject(f.properties) ? f.properties : {};
    const add = (msg: string, warning = false) =>
      issues.push({ row: i + 1, msg, warning });
    if (f?.type !== "Feature") add("Ожидается Feature");
    const validPoint =
      Array.isArray(c) &&
      c.length === 2 &&
      inside(c[0], 180) &&
      inside(c[1], 90);
    if (g?.type !== "Point" || !validPoint)
      add("Нужна точка с допустимыми координатами");
    if (!valid(p?.code, 32)) add("Не указан код или длина больше 32");
    else if (seen.has(p.code.trim())) add("Повтор кода");
    else seen.add(p.code.trim());
    if (!valid(p?.name, 100)) add("Нужно название до 100 знаков");
    if (p?.note != null && (typeof p.note !== "string" || p.note.length > 300))
      add("Описание должно быть строкой до 300 знаков");
    else if (!p?.note?.trim()) add("Нет описания", true);
    if (validPoint && valid(p.code, 32) && valid(p.name, 100)) {
      points.push({
        code: p.code.trim(),
        name: p.name.trim(),
        note: typeof p.note === "string" ? p.note.trim() : "",
        x: c[0],
        y: c[1],
      });
    }
  });
  return { issues, points, total: rows.length };
}
function bounds(s?: string | null) {
  if (s == null || s === "") return [-180, -90, 180, 90];
  const a = s.split(","),
    b = a.map(Number);
  check(
    a.length === 4 &&
      a.every((x) => x.trim()) &&
      b.every((v, i) => inside(v, i % 2 ? 90 : 180)) &&
      b[0] <= b[2] &&
      b[1] <= b[3],
    "Проверьте границы области",
  );
  return b;
}
export { check, validate, bounds };
