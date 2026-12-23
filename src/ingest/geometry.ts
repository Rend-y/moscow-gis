import type { Geometry, Position } from "geojson";
import type { Box, Osm, Tags } from "../shared/atlas.ts";
export const pointOK = (a: unknown): a is Position =>
  Array.isArray(a) &&
  a.length >= 2 &&
  a.every(Number.isFinite) &&
  Math.abs(a[0]) <= 180 &&
  Math.abs(a[1]) <= 90;
export const empty = (): Box => [180, 90, -180, -90];
export function expand(b: Box, [x, y]: Position) {
  b[0] = Math.min(b[0], x);
  b[1] = Math.min(b[1], y);
  b[2] = Math.max(b[2], x);
  b[3] = Math.max(b[3], y);
}
export function geometryBounds(g: Geometry, b = empty()): Box | null {
  function seq(a: unknown, level: number, min: number, ring = false): boolean {
    if (level === 0) {
      if (!pointOK(a)) return false;
      expand(b, a);
      return true;
    }
    if (
      !Array.isArray(a) ||
      a.length < (level === 1 ? min : 1) ||
      !a.every((v) => seq(v, level - 1, min, ring))
    )
      return false;
    return !ring || level !== 1 || same(a[0], a.at(-1));
  }
  if (!g) return null;
  let ok = false;
  switch (g.type) {
    case "Point":
      ok = seq(g.coordinates, 0, 1);
      break;
    case "MultiPoint":
      ok = seq(g.coordinates, 1, 1);
      break;
    case "LineString":
      ok = seq(g.coordinates, 1, 2);
      break;
    case "MultiLineString":
      ok = seq(g.coordinates, 2, 2);
      break;
    case "Polygon":
      ok = seq(g.coordinates, 2, 4, true);
      break;
    case "MultiPolygon":
      ok = seq(g.coordinates, 3, 4, true);
      break;
    case "GeometryCollection":
      ok =
        Array.isArray(g.geometries) &&
        !!g.geometries.length &&
        g.geometries.every((x) => geometryBounds(x, b));
      break;
  }
  return ok ? b : null;
}
function same(a: Position, b: Position) {
  return a[0] === b[0] && a[1] === b[1];
}
export function way(line: Position[], tags: Tags): Geometry {
  const area =
    tags.area !== "no" &&
    (tags.area === "yes" ||
      [
        "building",
        "landuse",
        "amenity",
        "leisure",
        "shop",
        "tourism",
        "area:highway",
        "water",
      ].some((k) => tags[k] && tags[k] !== "no") ||
      [
        "wood",
        "water",
        "grassland",
        "scrub",
        "beach",
        "wetland",
        "heath",
      ].includes(String(tags.natural)));
  return area && line.length >= 4 && same(line[0], line[line.length - 1])
    ? { type: "Polygon", coordinates: [line] }
    : { type: "LineString", coordinates: line };
}
function rings(parts: Position[][]) {
  const result: Position[][] = [];
  while (parts.length) {
    const chain = parts.pop()!.slice();
    while (!same(chain[0], chain[chain.length - 1])) {
      const tail = chain[chain.length - 1];
      const i = parts.findIndex(
        (p) => same(p[0], tail) || same(p[p.length - 1], tail),
      );
      if (i < 0) return [];
      const next = parts.splice(i, 1)[0].slice();
      if (!same(next[0], tail)) next.reverse();
      for (let j = 1; j < next.length; j++) chain.push(next[j]);
    }
    result.push(chain);
  }
  return result;
}
function inside([x, y]: Position, r: Position[]) {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i],
      [c, d] = r[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}
export function relation(
  item: Osm,
  get: (type: string, id: number) => Geometry | undefined,
): Geometry | null {
  const polygon = ["multipolygon", "boundary"].includes(String(item.tags.type));
  const outer: Position[][] = [],
    inner: Position[][] = [],
    geometries: Geometry[] = [];
  for (const m of item.members) {
    if (polygon && m.type === "node") continue;
    const g = get(m.type, m.ref);
    if (!g) return null;
    if (!polygon) {
      geometries.push(g);
      continue;
    }
    const bucket = m.role === "inner" ? inner : outer;
    if (g.type === "LineString") bucket.push(g.coordinates);
    else if (g.type === "Polygon") bucket.push(g.coordinates[0]);
    else return null;
  }
  if (!polygon) return { type: "GeometryCollection", geometries };
  const polygons = rings(outer).map((r) => [r]);
  if (!polygons.length) return null;
  if (inner.length) {
    const holes = rings(inner);
    if (!holes.length) return null;
    for (const hole of holes) {
      const parent = polygons.find((p) => inside(hole[0], p[0]));
      if (!parent) return null;
      parent.push(hole);
    }
  }
  return { type: "MultiPolygon", coordinates: polygons };
}
