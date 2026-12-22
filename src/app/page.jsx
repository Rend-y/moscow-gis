import { cookies } from "next/headers";
import Portal from "../components/Portal";
import { database } from "../server/database";
import { catalog } from "../server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Home({ searchParams }) {
  const [params, jar] = await Promise.all([searchParams, cookies()]);
  const db = database();
  const viewer = catalog(db, jar.get("sid")?.value);
  const layer =
    viewer.layers.find((row) => row.id === Number(params.layer)) ||
    viewer.layers[0];
  const q = typeof params.q === "string" ? params.q : "";
  let bbox = typeof params.bbox === "string" ? params.bbox : "";
  let result = { features: [], version: null },
    message = "";
  if (layer?.current) {
    try {
      result = db.search(layer.id, q, bbox);
    } catch (e) {
      if (e.status !== 400) throw e;
      message = e.message;
      bbox = "";
      result = db.search(layer.id, q, "");
    }
  }
  return (
    <Portal
      viewer={viewer}
      layer={layer?.id || 0}
      q={q}
      bbox={bbox}
      result={result}
      message={message}
      key={JSON.stringify([layer?.id, q, bbox, viewer.user, result.version])}
    />
  );
}
