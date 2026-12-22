export const roles = {
  visitor: "Посетитель",
  operator: "Оператор",
  analyst: "Аналитик",
  admin: "Администратор",
} as const;
export type Role = keyof typeof roles;
export interface Account {
  login: string;
  role: Role;
}
export interface Credentials {
  login: string;
  password: string;
}
export interface Viewer {
  user: string | null;
  role: Role;
  setupNeeded: boolean;
}
export interface Layer {
  id: number;
  title: string;
  current: number | null;
}
export interface Catalog extends Viewer {
  layers: Layer[];
}
export type Position = [number, number];
export interface PointRow {
  id: number;
  name: string;
  code: string;
  note: string;
  x: number;
  y: number;
}
export interface PointFeature {
  type: "Feature";
  id: number;
  properties: Pick<PointRow, "name" | "code" | "note">;
  geometry: { type: "Point"; coordinates: Position };
}
export interface Collection {
  type: "FeatureCollection";
  version: number;
  features: PointFeature[];
}
export interface PortalView {
  viewer: Catalog;
  layer: number;
  q: string;
  bbox: string;
  message: string;
  result: { features: PointFeature[]; version: number | null };
}
export interface Issue {
  row: number;
  msg: string;
  warning: boolean;
}
export interface Job {
  id: number;
  status: "REJECTED" | "SAVED" | "FAILED";
  issues: Issue[];
  version?: number;
}
export interface JobSummary extends Pick<Job, "id" | "status"> {
  total: number;
  stamp: string;
  version: number | null;
}
export interface JobReport extends Omit<Job, "version"> {
  layer: number;
  author: string;
  stamp: string;
  total: number;
}
export interface AuditEntry {
  id: number;
  actor: string;
  action: string;
  detail: string;
  stamp: string;
}
