import type * as Leaflet from "leaflet";
import { loadAtlas, drawTile, parseAtlas } from "./canvas.ts";
export async function basemap(L: typeof Leaflet, map: Leaflet.Map) {
  const [local, wide] = await Promise.all([
    loadAtlas(),
    fetch("/overview.json")
      .then((res) => res.json())
      .then(parseAtlas),
  ]);
  const atlas = {
    tiles: [...wide.tiles, ...local.tiles],
    labels: [...wide.labels, ...local.labels],
  };
  const options = {
    attribution: "© OpenStreetMap · OpenFreeMap",
    noWrap: true,
    keepBuffer: 1,
  };
  class BaseTiles extends L.GridLayer {
    protected override createTile(tile: Leaflet.Coords) {
      const canvas = document.createElement("canvas");
      const scale = window.devicePixelRatio > 1 ? 2 : 1;
      canvas.width = canvas.height = 256 * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.scale(scale, scale);
      ctx.fillStyle = "#edf1f4";
      ctx.fillRect(0, 0, 256, 256);
      const k = 256 * 2 ** (tile.z - 12);
      for (const t of atlas.tiles) {
        const x = t.x * k - tile.x * 256,
          y = t.y * k - tile.y * 256,
          size = t.size * k;
        if (x > 256 || x + size < 0 || y > 256 || y + size < 0) continue;
        if (t.size < 1 && k <= 135) continue;
        drawTile(ctx, k, t, x, y, size);
      }
      ctx.textAlign = "center";
      ctx.font = "600 12px Arial";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffffffeb";
      ctx.fillStyle = "#526584";
      const used: number[][] = [];
      for (const label of atlas.labels) {
        if (k < 110 && !["city", "town"].includes(label.kind)) continue;
        const x = label.pos[0] * k - 256 * tile.x,
          y = label.pos[1] * k - 256 * tile.y;
        const w = ctx.measureText(label.name).width / 2;
        if (
          x < w ||
          y < 12 ||
          x > 256 - w ||
          y > 250 ||
          used.some(([a, b]) => Math.abs(a - x) < 100 && Math.abs(b - y) < 22)
        )
          continue;
        ctx.strokeText(label.name, x, y);
        ctx.fillText(label.name, x, y);
        used.push([x, y]);
      }
      return canvas;
    }
  }
  new BaseTiles(options).addTo(map);
}
