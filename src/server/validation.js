function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
const inside = (a, b) => Number.isFinite(a) && Math.abs(a) <= b;
const valid = (s, max) => typeof s === "string" && s.trim() && s.length <= max;
function validate(data) {
  const rows = data?.features;
  check(
    data?.type === "FeatureCollection" &&
      Array.isArray(rows) &&
      rows.length > 0 &&
      rows.length <= 10000,
    "Требуется от 1 до 10 000 объектов",
  );
  check(!("crs" in data), "Удалите crs после перевода данных в WGS 84");
  const seen = new Set(),
    issues = [];
  rows.forEach((f, i) => {
    const g = f?.geometry,
      c = g?.coordinates,
      p = f?.properties;
    const add = (msg, warning = false) =>
      issues.push({ row: i + 1, msg, warning });
    if (f?.type !== "Feature") add("Ожидается Feature");
    if (
      g?.type !== "Point" ||
      !Array.isArray(c) ||
      c.length !== 2 ||
      !inside(c[0], 180) ||
      !inside(c[1], 90)
    )
      add("Нужна точка с допустимыми координатами");
    if (!valid(p?.code, 32)) add("Не указан код или длина больше 32");
    else if (seen.has(p.code.trim())) add("Повтор кода");
    else seen.add(p.code.trim());
    if (!valid(p?.name, 100)) add("Нужно название до 100 знаков");
    if (p?.note != null && (typeof p.note !== "string" || p.note.length > 300))
      add("Описание должно быть строкой до 300 знаков");
    else if (!p?.note?.trim()) add("Нет описания", true);
  });
  return issues;
}
function bounds(s) {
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
module.exports = { check, validate, bounds };
