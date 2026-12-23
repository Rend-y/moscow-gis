import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  AtlasQuery,
  AtlasFeature,
  Cluster,
  MapResult,
} from "../shared/atlas.ts";
function selection(query: AtlasQuery, countsOnly = false) {
  const [w, s, e, n] = query.bbox;
  const args: SQLInputValue[] = [w, e, s, n];
  // The R-tree already contains every bounding box. Full-map counts do not need geometry or tags.
  const join =
    countsOnly && !query.layers && !query.tag && !query.q
      ? ""
      : " CROSS JOIN features f ON f.id=b.id";
  let from =
    " FROM boxes b" + join + " WHERE b.e>=? AND b.w<=? AND b.n>=? AND b.s<=?";
  if (query.layers) {
    from += " AND f.layer IN (SELECT value FROM json_each(?))";
    args.push(JSON.stringify(query.layers));
  }
  if (query.q) {
    from += " AND instr(f.search,?)>0";
    args.push(query.q.toLowerCase());
  }
  if (query.tag) {
    const [key, ...other] = query.tag.split("=");
    from += " AND EXISTS (SELECT 1 FROM json_each(f.tags) j WHERE j.key=?";
    args.push(key.trim());
    if (other.length) {
      from += " AND CAST(j.value AS TEXT)=?";
      args.push(other.join("=").trim());
    }
    from += ")";
  }
  return { from, args };
}
function* features(
  db: DatabaseSync,
  query: AtlasQuery,
  limit: number,
): Generator<AtlasFeature> {
  const { from, args } = selection(query);
  for (const row of db
    .prepare(
      "SELECT f.code,f.name,f.layer,f.tags,f.shape" +
        from +
        " LIMIT ? OFFSET ?",
    )
    .iterate(...args, limit, limit === -1 ? 0 : query.offset)) {
    yield {
      id: String(row.code),
      name: String(row.name),
      layer: Number(row.layer),
      tags: JSON.parse(String(row.tags)),
      geometry: JSON.parse(String(row.shape)),
    };
  }
}
export function lookup(path: string, q: AtlasQuery): MapResult {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const { from, args } = selection(q, true);
    const [w, s, e, n] = q.bbox;
    const dx = (e - w) / 15,
      dy = (n - s) / 11;
    const enough = Number(
      db
        .prepare("SELECT count(*) n FROM (SELECT 1" + from + " LIMIT 1201)")
        .get(...args)?.n,
    );
    if (enough <= 1200)
      return {
        count: enough,
        clusters: [],
        items: [...features(db, { ...q, offset: 0 }, 1200)],
      };
    const x = "min(?,max(?,(b.e+b.w)/2))",
      y = "min(?,max(?,(b.n+b.s)/2))";
    const sql =
      "SELECT count(*) n,avg(x) x,avg(y) y,min(w) west,min(s) south,max(e) east,max(n) north FROM (SELECT b.w,b.s,b.n,b.e," +
      x +
      " x," +
      y +
      " y" +
      from +
      ") GROUP BY CAST((x-?)/? AS INTEGER),CAST((y-?)/? AS INTEGER)";
    const clusters: Cluster[] = db
      .prepare(sql)
      .all(e, w, n, s, ...args, w, dx, s, dy)
      .map((c) => ({
        x: Number(c.x),
        y: Number(c.y),
        n: Number(c.n),
        bounds: [
          Number(c.west),
          Number(c.south),
          Number(c.east),
          Number(c.north),
        ],
      }));
    return {
      count: clusters.reduce((sum, c) => sum + c.n, 0),
      clusters,
      items: [...features(db, q, 40)],
    };
  } finally {
    db.close();
  }
}
export async function* exportFeatures(path: string, q: AtlasQuery) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    yield '{"type":"FeatureCollection","features":[';
    let buf = "",
      sep = "";
    for (const f of features(db, q, -1)) {
      buf +=
        sep +
        JSON.stringify({
          type: "Feature",
          id: f.id,
          properties: f.tags,
          geometry: f.geometry,
        });
      sep = ",";
      if (buf.length > 65536) {
        yield buf;
        buf = "";
        await new Promise((r) => setImmediate(r));
      }
    }
    yield buf + "]}";
  } finally {
    db.close();
  }
}
