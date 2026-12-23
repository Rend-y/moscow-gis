import { ingest } from "./import.ts";
import { lookup } from "./query.ts";
import type { AtlasQuery } from "../shared/atlas.ts";
// The parent closes IPC after consuming the final result.
process.on(
  "message",
  async ({
    path,
    format,
    query,
  }: {
    path: string;
    format?: string;
    query?: AtlasQuery;
  }) => {
    try {
      const result = query
        ? lookup(path, query)
        : await ingest(path, format!, (progress) =>
            process.send?.({ progress }),
          );
      process.send?.({ result });
    } catch (e) {
      process.send?.({
        error: e instanceof Error ? e.message : "Не удалось обработать данные",
      });
    }
  },
);
