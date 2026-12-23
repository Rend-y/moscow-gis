import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { Writable } from "node:stream";
import { SaxesParser } from "saxes";
import Json from "stream-json";
import Pick from "stream-json/filters/Pick.js";
import StreamArray from "stream-json/streamers/StreamArray.js";
import type { Osm } from "../shared/atlas.ts";
export async function readGeo(file: string, emit: (v: unknown) => void) {
  const tokens = Json.parser({
    streamStrings: false,
    streamNumbers: false,
    streamKeys: false,
  });
  let depth = 0,
    field = "",
    type = "",
    crs = false;
  tokens.on("data", ({ name, value }) => {
    if (name === "startObject" || name === "startArray") depth++;
    if (name === "endObject" || name === "endArray") depth--;
    if (depth === 1 && name === "keyValue") {
      field = value;
      if (field === "crs") crs = true;
    }
    if (depth === 1 && name === "stringValue" && field === "type") type = value;
  });
  await pipeline(
    fs.createReadStream(file),
    tokens,
    Pick.pick({ filter: "features", once: true }),
    StreamArray.streamArray(),
    new Writable({
      objectMode: true,
      write(item, _, done) {
        try {
          emit(item.value);
          done();
        } catch (e) {
          done(e as Error);
        }
      },
    }),
  );
  if (type !== "FeatureCollection" || crs)
    throw Error("Нужна коллекция FeatureCollection в WGS 84 без поля crs");
}
export async function readXml(file: string, emit: (v: Osm) => void) {
  const parser = new SaxesParser();
  let obj: Osm | undefined,
    root = false;
  parser.on("doctype", () => {
    throw Error("DTD не поддерживается");
  });
  parser.on("opentag", ({ name, attributes: a }) => {
    if (!root) {
      if (name !== "osm") throw Error("Нужен XML с корнем osm");
      root = true;
    }
    if (name === "node" || name === "way" || name === "relation")
      obj = {
        type: name,
        id: Number(a.id),
        lat: Number(a.lat),
        lon: Number(a.lon),
        tags: Object.create(null),
        refs: [],
        members: [],
      };
    if (!obj) return;
    if (name === "tag") obj.tags[a.k] = a.v;
    if (name === "nd") obj.refs.push(Number(a.ref));
    if (name === "member")
      obj.members.push({
        type: a.type,
        ref: Number(a.ref),
        role: a.role || "",
      });
  });
  parser.on("closetag", ({ name }) => {
    if (obj && obj.type === name) {
      emit(obj);
      obj = undefined;
    }
  });
  for await (const part of fs.createReadStream(file, { encoding: "utf8" }))
    parser.write(part);
  parser.close();
}
