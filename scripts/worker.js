import { buildSync } from "esbuild";
buildSync({
  entryPoints: ["src/ingest/worker.ts"],
  outfile: ".ingest/worker.cjs",
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  legalComments: "eof",
});
