export type Tags = Record<string, unknown>;
export type Box = [number, number, number, number];
export interface LayerInfo {
  id: number;
  category: string;
  title: string;
  color: string;
  icon: string;
  count: number;
}
export interface Summary {
  total: number;
  duplicates: number;
  skipped: number;
  messages: string[];
  bounds: Box;
  layers: LayerInfo[];
}
export interface Dataset {
  id: number;
  name: string;
  state: "reading" | "ready" | "failed";
  published: number;
  progress: string;
  summary: Summary | null;
  stamp: string;
}
export interface AtlasQuery {
  bbox: Box;
  layers: number[] | null;
  q: string;
  tag: string;
  offset: number;
}
export interface AtlasFeature {
  id: string;
  name: string;
  layer: number;
  tags: Tags;
  geometry: GeoJSON.Geometry;
}
export interface Cluster {
  x: number;
  y: number;
  n: number;
  bounds: Box;
}
export interface MapResult {
  count: number;
  clusters: Cluster[];
  items: AtlasFeature[];
}
export interface Osm {
  type: "node" | "way" | "relation";
  id: number;
  tags: Tags;
  lon?: number;
  lat?: number;
  refs: number[];
  members: { type: string; ref: number; role: string }[];
}
