import fs from "node:fs";
import { inflateSync } from "node:zlib";
import Pbf from "pbf";
import type { Osm, Tags } from "../shared/atlas.ts";
// A block owns its string table and delta accumulators. No ids cross blocks.
function fields(buf: Uint8Array, read: (tag: number, p: Pbf) => void) {
  new Pbf(buf).readFields((tag, _, p) => read(tag, p), null);
}
function decodeBlock(buf: Uint8Array, emit: (item: Osm) => void) {
  const strings: string[] = [],
    groups: Uint8Array[] = [];
  let gran = 100,
    latOffset = 0,
    lonOffset = 0;
  fields(buf, (t, p) => {
    if (t === 1)
      fields(p.readBytes(), (k, v) => {
        if (k === 1) strings.push(v.readString());
      });
    if (t === 2) groups.push(p.readBytes());
    if (t === 17) gran = p.readVarint();
    if (t === 19) latOffset = p.readVarint64();
    if (t === 20) lonOffset = p.readVarint64();
  });
  const lon = (v: number) => (lonOffset + v * gran) / 1e9,
    lat = (v: number) => (latOffset + v * gran) / 1e9;
  for (const group of groups)
    fields(group, (kind, reader) => {
      if (kind < 1 || kind > 4) return;
      const data = reader.readBytes();
      if (kind === 2) {
        const ids: number[] = [],
          xs: number[] = [],
          ys: number[] = [],
          kv: number[] = [];
        fields(data, (t, p) => {
          if (t === 1) p.readPackedSVarint(ids);
          if (t === 8) p.readPackedSVarint(ys);
          if (t === 9) p.readPackedSVarint(xs);
          if (t === 10) p.readPackedVarint(kv);
        });
        if (ids.length !== xs.length || ids.length !== ys.length)
          throw Error("Повреждены координаты PBF");
        let id = 0,
          x = 0,
          y = 0,
          k = 0;
        for (let i = 0; i < ids.length; i++) {
          id += ids[i];
          x += xs[i];
          y += ys[i];
          const tags: Tags = Object.create(null);
          while (k < kv.length && kv[k])
            tags[strings[kv[k++]]] = strings[kv[k++]];
          k++;
          emit({
            type: "node",
            id,
            tags,
            lon: lon(x),
            lat: lat(y),
            refs: [],
            members: [],
          });
        }
        return;
      }
      const item: Osm = {
        type: kind === 1 ? "node" : kind === 3 ? "way" : "relation",
        id: 0,
        refs: [],
        members: [],
        tags: Object.create(null),
      };
      const keys: number[] = [],
        values: number[] = [],
        roles: number[] = [],
        types: number[] = [],
        refs: number[] = [];
      fields(data, (t, p) => {
        if (t === 1) item.id = kind === 1 ? p.readSVarint() : p.readVarint64();
        if (t === 2) p.readPackedVarint(keys);
        if (t === 3) p.readPackedVarint(values);
        if (kind === 1) {
          if (t === 8) item.lat = lat(p.readSVarint());
          if (t === 9) item.lon = lon(p.readSVarint());
        } else {
          if (t === 8 && kind === 4) p.readPackedVarint(roles);
          if (t === (kind === 3 ? 8 : 9)) p.readPackedSVarint(refs);
          if (t === 10 && kind === 4) p.readPackedVarint(types);
        }
      });
      keys.forEach((v, i) => (item.tags[strings[v]] = strings[values[i]]));
      let ref = 0;
      refs.forEach((v, i) => {
        ref += v;
        if (kind === 3) item.refs.push(ref);
        else
          item.members.push({
            ref,
            type: ["node", "way", "relation"][types[i]],
            role: strings[roles[i]],
          });
      });
      emit(item);
    });
}
export function readPbf(file: string, emit: (item: Osm) => void) {
  const fd = fs.openSync(file, "r");
  const read = (n: number) => {
    if (n <= 0 || n > 33554432) throw Error("Недопустимый размер блока PBF");
    const b = Buffer.allocUnsafe(n);
    if (fs.readSync(fd, b, 0, n, null) !== n) throw Error("Неполный блок PBF");
    return b;
  };
  let header = false;
  try {
    const size = fs.fstatSync(fd).size;
    for (let offset = 0; offset < size;) {
      const len = read(4).readUInt32BE();
      if (len > 65536) throw Error("Неверный заголовок PBF");
      let type = "",
        n = 0;
      fields(read(len), (t, p) => {
        if (t === 1) type = p.readString();
        if (t === 3) n = p.readVarint();
      });
      const blob = read(n);
      offset += 4 + len + n;
      let data: Uint8Array = new Uint8Array();
      fields(blob, (t, p) => {
        if (t === 1) data = p.readBytes();
        if (t === 3)
          data = inflateSync(p.readBytes(), { maxOutputLength: 33554432 });
      });
      if (!data.length) throw Error("Поддерживается PBF без сжатия или с zlib");
      if (type === "OSMHeader") {
        header = true;
        fields(data, (tag, p) => {
          if (
            tag === 4 &&
            !["OsmSchema-V0.6", "DenseNodes", "LocationsOnWays"].includes(
              p.readString(),
            )
          )
            throw Error("Нужен обычный снимок OSM PBF");
        });
      } else if (type === "OSMData" && header) decodeBlock(data, emit);
      else throw Error("Ожидается снимок OSM PBF");
    }
  } finally {
    fs.closeSync(fd);
  }
}
