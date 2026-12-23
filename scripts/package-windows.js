import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

assert(
  process.platform === "win32" && process.arch === "x64",
  "Нужна Windows x64",
);
const runtime = path.resolve(process.argv[2] || "runtime");
const node = path.join(runtime, "node.exe");
assert(
  fs.existsSync(path.join(runtime, "LICENSE")),
  "Поместите LICENSE рядом с node.exe",
);
assert.match(
  execFileSync(node, ["-p", "process.arch+' '+process.version"], {
    encoding: "utf8",
  }),
  /^x64 v24\./,
);
for (const cmd of ["lint", "typecheck", "build"])
  execFileSync(process.execPath, [process.env.npm_execpath, "run", cmd], {
    stdio: "inherit",
  });

fs.mkdirSync("dist", { recursive: true });
const parent = fs.mkdtempSync(path.resolve("dist", "build-"));
const out = path.join(parent, "GIS");
const zip = path.join(parent, "moscow-gis-windows-x64.zip");
const copy = (from, to = from) =>
  fs.cpSync(from, path.join(out, to), { recursive: true, dereference: true });
for (const file of [
  "package.json",
  "package-lock.json",
  "nuxt.config.ts",
  "tsconfig.json",
  "docs/API.md",
  ".ingest/worker.cjs",
  "data/rules.json",
  "docs/IMPORT.md",
  "eslint.config.mjs",
  "START.cmd",
  "TEST.cmd",
  "README.md",
  "public/mark.svg",
  "public/moscow.json",
  "public/overview.json",
  "docs/guide.txt",
  "docs/MAP.txt",
  "docs/measurements.txt",
  "docs/models.drawio",
  "docs/moscow.png",
  "docs/atlas.png",
  "docs/versions.png",
  "docs/published.png",
  ".output",
])
  copy(file);
for (const folder of ["src", "scripts", "tests", "data"]) {
  for (const file of fs.readdirSync(folder, { recursive: true })) {
    if (/\.(vue|ts|js|sql|css|scss|osm|pbf|geojson)$/.test(file))
      copy(path.join(folder, file));
  }
}
for (const file of ["node.exe", "LICENSE"])
  copy(path.join(runtime, file), path.join("runtime", file));
const modules = new Set([
  ...Object.keys(
    JSON.parse(fs.readFileSync("package.json", "utf8")).dependencies,
  ),
  "tailwindcss",
  "nitropack",
  "stream-chain",
  "xmlchars",
  "protocol-buffers-schema",
]);
for (const file of fs.readdirSync(".output/server/node_modules", {
  recursive: true,
})) {
  if (path.basename(file) === "package.json") modules.add(path.dirname(file));
}
for (const name of modules) {
  const folder = path.join("node_modules", name);
  if (!fs.existsSync(folder)) continue;
  for (const file of fs.readdirSync(folder)) {
    if (/^licen[cs]e(\..*)?$/i.test(file))
      copy(path.join(folder, file), path.join("licenses", name, file));
  }
}
for (const file of fs.readdirSync(out, { recursive: true })) {
  assert(!/^\.env|\.sqlite($|-)|\.db$/i.test(path.basename(file)), file);
}
execFileSync(path.join(out, "runtime/node.exe"), ["tests/portal.test.js"], {
  cwd: out,
  stdio: "inherit",
});
execFileSync("tar.exe", ["-a", "-cf", zip, "-C", parent, "GIS"], {
  stdio: "inherit",
});
console.log(zip);
