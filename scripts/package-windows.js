"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");

assert(
  process.platform === "win32" && process.arch === "x64",
  "Нужна Windows x64",
);
const runtime = path.resolve(process.argv[2] || "runtime");
const node = path.join(runtime, "node.exe");
assert(
  fs.existsSync(path.join(runtime, "LICENSE")),
  "В папке с node.exe нужен файл LICENSE",
);
assert.match(
  execFileSync(node, ["-p", "process.arch+' '+process.version"], {
    encoding: "utf8",
  }),
  /^x64 v24\./,
);
execFileSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build", "--webpack"],
  {
    stdio: "inherit",
    env: { ...process.env, GIS_STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" },
  },
);
fs.mkdirSync("dist", { recursive: true });
const parent = fs.mkdtempSync(path.resolve("dist", "build-"));
const out = path.join(parent, "moscow-gis");
const zip = path.join(parent, "moscow-gis-windows-x64.zip");
const copy = (from, to = from) =>
  fs.cpSync(from, path.join(out, to), { recursive: true, dereference: true });
copy(".next/standalone", ".");
copy(".next/static");
for (const file of [
  "public/moscow.json",
  "src/server/store.js",
  "src/server/validation.js",
  "tests/portal.test.js",
  "scripts/launch.js",
  "scripts/benchmark.js",
  "START.cmd",
  "TEST.cmd",
  "docs/guide.txt",
  "docs/MAP.txt",
  "docs/models.drawio",
  "docs/measurements.txt",
  "docs/moscow.png",
  "README.md",
])
  copy(file);
for (const file of ["node.exe", "LICENSE"])
  copy(path.join(runtime, file), path.join("runtime", file));
for (const file of fs.readdirSync("node_modules", { recursive: true })) {
  if (/^licen[cs]e(\..*)?$/i.test(path.basename(file))) {
    const source = path.join("node_modules", file);
    if (fs.existsSync(path.join(out, path.dirname(source)))) copy(source);
  }
}

// Next records the build machine's absolute paths in its server manifests.
// Keep client module IDs consistent between the bundle and its manifest.
const escaped = JSON.stringify(process.cwd()).slice(1, -1);
for (const file of fs.readdirSync(out, { recursive: true })) {
  const dest = path.join(out, file);
  assert(!/^\.env|\.sqlite($|-)|\.db$/i.test(path.basename(file)), file);
  if (!/\.(js|json)$/.test(file) || file.startsWith("node_modules")) continue;
  const raw = fs.readFileSync(dest, "utf8");
  let value = raw;
  if (file === "server.js")
    value = value.replaceAll(JSON.stringify(process.cwd()), "__dirname");
  value = value
    .replaceAll(JSON.stringify(escaped).slice(1, -1), ".")
    .replaceAll(escaped, ".")
    .replaceAll(process.cwd().replaceAll("\\", "/"), ".");
  if (value !== raw) fs.writeFileSync(dest, value);
}
execFileSync(path.join(out, "runtime", "node.exe"), ["tests/portal.test.js"], {
  cwd: out,
  stdio: "inherit",
});
execFileSync("tar.exe", ["-a", "-cf", zip, "-C", parent, "moscow-gis"], {
  stdio: "inherit",
});
console.log(zip);
