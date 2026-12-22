import type { Position, PointFeature } from "../shared/types.ts";
type Layers = Record<string, string>;
interface Tile {
  x: number;
  y: number;
  size: number;
  layers: Layers;
  paths: Record<string, Path2D>;
}
interface Label {
  kind: string;
  name: string;
  pos: Position;
}
type Camera = { x: number; y: number; k: number; local: boolean };
type Atlas = {
  tiles: [number, number, number, Layers][];
  labels: [string, string, number, number][];
};

// Система координат тайлов Web Mercator. Полная ширина мира — 4096 тайлов.
const rad = Math.PI / 180;
function project([lon, lat]: number[]): Position {
  const phi = Math.min(89.999999, Math.max(-89.999999, lat)) * rad;
  return [
    ((lon + 180) / 360) * 4096,
    (1 - Math.asinh(Math.tan(phi)) / Math.PI) * 2048,
  ];
}
function reverse([x, y]: Position): Position {
  return [
    Math.max(-180, Math.min(180, (x * 360) / 4096 - 180)),
    Math.atan(Math.sinh(Math.PI * (1 - y / 2048))) / rad,
  ];
}
let atlas: Promise<ReturnType<typeof parseAtlas>> | null;
async function loadAtlas() {
  if (!atlas)
    atlas = fetch("/moscow.json")
      .then((res) => {
        if (!res.ok) throw Error("Не удалось загрузить карту");
        return res.json();
      })
      .then(parseAtlas)
      .catch((error) => {
        atlas = null;
        throw error;
      });
  return atlas;
}
function parseAtlas(data: Atlas) {
  const tiles: Tile[] = [],
    labels: Label[] = [];
  for (const [z, x, y, layers] of data.tiles) {
    const size = 2 ** (12 - z);
    tiles.push({ x: x * size, y: y * size, size, layers, paths: {} });
  }
  for (const [kind, name, lon, lat] of data.labels)
    labels.push({ kind, name, pos: project([lon, lat]) });
  labels.sort((a, b) => a.kind.localeCompare(b.kind));
  return { tiles, labels };
}
export function attachMap(
  root: HTMLElement,
  points: PointFeature[],
  area: string,
  choose: (i: number) => void,
  select: (box: string) => void,
  onError: (msg: string) => void,
) {
  const $ = (id: string) => root.querySelector<HTMLElement>("#" + id)!;
  const say = (id: string, s: string) => ($(id).textContent = s);
  let tiles: Tile[] = [],
    labels: Label[] = [],
    selected: number | null = null,
    disposed = false;
  const c = $("canvas") as HTMLCanvasElement,
    ctx = c.getContext("2d")!;

  let showLabels = true,
    camera: Camera,
    fitted = false,
    targets: { x: number; y: number; i: number }[] = [],
    drag: {
      x: number;
      y: number;
      X: number;
      Y: number;
      origin: Camera;
      id: number;
    } | null = null,
    mode = false,
    frame = 0;
  function fit() {
    const coords = points.map((f) => project(f.geometry.coordinates));
    const box = area ? area.split(",").map(Number) : null;
    if (box) coords.push(project(box.slice(0, 2)), project(box.slice(2)));
    else coords.push(project([37.548, 55.715]), project([37.693, 55.801]));
    const xs = coords.map((a) => a[0]),
      ys = coords.map((a) => a[1]);
    const a = Math.min(...xs),
      b = Math.max(...xs),
      d = Math.min(...ys),
      e = Math.max(...ys);
    const k = Math.min(
      2000,
      (c.clientWidth - 76) / Math.max(0.0001, b - a),
      (c.clientHeight - 137) / Math.max(0.0001, e - d),
    );
    fitted = true;
    camera = {
      x: (a + b) / 2,
      y: (d + e) / 2 - 14 / Math.max(0.01, k),
      k: Math.max(0.01, k),
      local: a >= 2473 && b <= 2479 && d >= 1278 && e <= 1283,
    };
  }
  function pixel([x, y]: Position): Position {
    return [
      (x - camera.x) * camera.k + c.clientWidth / 2,
      (y - camera.y) * camera.k + c.clientHeight / 2,
    ];
  }
  function world(x: number, y: number): Position {
    return [
      camera.x + (x - c.clientWidth / 2) / camera.k,
      camera.y + (y - c.clientHeight / 2) / camera.k,
    ];
  }
  function drawTile(tile: Tile, X: number, Y: number, size: number) {
    const k = size / 4096;
    ctx.save();
    ctx.translate(X, Y);
    ctx.beginPath();
    ctx.rect(-0.4, -0.4, size + 0.8, size + 0.8);
    ctx.clip();
    ctx.fillStyle = "#f3f4f3";
    ctx.fillRect(-1, -1, size + 2, size + 2);
    ctx.scale(k, k);
    function paint(name: string, color: string, width = 0) {
      if (!tile.layers[name]) return;
      const path = (tile.paths[name] ??= new Path2D(tile.layers[name]));
      if (width) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width / k;
        ctx.stroke(path);
      } else {
        ctx.fillStyle = color;
        ctx.fill(path);
      }
    }
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    paint("land", "#e7ebf0");
    paint("school", "#ede7e5");
    paint("green", "#c3e7d0");
    paint("wood", "#a0d9b6");
    if (camera.k > 450) paint("building", "#dcdfe7");
    paint("river", "#98cff9", 1.8);
    paint("water", "#98cff9");
    const scale = Math.min(2.4, Math.max(0.65, Math.sqrt(camera.k / 220)));
    paint("rail", "#c6cbd4", 1.4 * scale);
    if (camera.k > 550) paint("path", "#f8f6ed", 1.1 * scale);
    if (camera.k > 280) paint("service", "#fff", 1.2 * scale);
    paint("minor", "#ffffff", 1.6 * scale);
    paint("tertiary", "#ffffff", 2 * scale);
    paint("secondary", "#ded7c9", 3.3 * scale);
    paint("secondary", "#fff", 2.45 * scale);
    for (const l of ["primary", "trunk"]) {
      paint(l, "#d5d9de", (l === "trunk" ? 4 : 3.35) * scale);
      paint(l, "#fffdf9", (l === "trunk" ? 3 : 2.5) * scale);
    }
    ctx.restore();
  }
  function draw() {
    const w = c.clientWidth,
      h = c.clientHeight;
    if (!w || !h || !tiles.length) return;
    if (!fitted) fit();
    if (camera.local) {
      const padX = w / (2 * camera.k),
        padY = h / (2 * camera.k);
      camera.x = Math.max(2473, Math.min(2479, camera.x));
      camera.y = Math.max(1278, Math.min(1283, camera.y));
      if (padX <= 3)
        camera.x = Math.max(2473 + padX, Math.min(2479 - padX, camera.x));
      if (padY <= 2.5)
        camera.y = Math.max(1278 + padY, Math.min(1283 - padY, camera.y));
    }
    const d = Math.min(devicePixelRatio, 2);
    c.width = w * d;
    c.height = h * d;
    ctx.scale(d, d);
    ctx.fillStyle = "#e3e9e9";
    ctx.fillRect(0, 0, w, h);
    for (const tile of tiles) {
      const [X, Y] = pixel([tile.x, tile.y]),
        size = camera.k * tile.size;
      if (X > w || Y > h || X + size < 0 || Y + size < 0) continue;
      if (
        tile.size === 1 &&
        camera.k > 135 &&
        tile.x >= 2475 &&
        tile.x <= 2476 &&
        tile.y >= 1279 &&
        tile.y <= 1281
      )
        continue;
      if (tile.size < 1 && camera.k <= 135) continue;
      drawTile(tile, X, Y, size);
    }
    if (area) {
      const v = area.split(",").map(Number);
      const [x, y] = pixel(project(v.slice(0, 2))),
        [a, b] = pixel(project(v.slice(2)));
      ctx.strokeStyle = "#08796e";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 3]);
      ctx.strokeRect(x, y, a - x, b - y);
      ctx.setLineDash([]);
    }
    targets = points.map((p, i) => {
      const [x, y] = pixel(project(p.geometry.coordinates));
      return { x, y, i };
    });
    if (selected !== null && targets[selected])
      root.classList.toggle("card-top", targets[selected].y > h * 0.55);
    const busy = targets.map(({ x, y }) => [x - 17, y - 18, x + 17, y + 18]);
    busy.push(
      [0, 0, 394, 74],
      [w - 76, h / 2 - 112, w, h / 2 + 122],
      [0, h - 36, w, h],
    );
    function label(name: string, x: number, y: number, type: string) {
      const city = type === "city",
        pin = type === "pin",
        metro = type === "railway";
      ctx.font = city
        ? "700 21px Segoe UI"
        : pin
          ? "600 13px Segoe UI"
          : metro
            ? "12px Segoe UI"
            : "600 12px Segoe UI";
      const a = ctx.measureText(name).width / 2 + 4,
        b = city ? 15 : 10;
      if (
        x < a ||
        y < b ||
        x + a > w ||
        y + b > h ||
        busy.some(
          ([l, t, r, u]) => x + a > l && x - a < r && y + b > t && y - b < u,
        )
      )
        return false;
      busy.push([x - a - 4, y - b - 3, x + a + 4, y + b + 3]);
      ctx.lineJoin = "round";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#fffffff2";
      ctx.fillStyle = city
        ? "#233856"
        : pin
          ? "#203956"
          : metro
            ? "#455b82"
            : "#657079";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeText(name, x, y);
      ctx.fillText(name, x, y);
      return true;
    }
    if (showLabels && camera.k < 490) {
      const [x, y] = pixel(project([37.61749, 55.75054]));
      label("Москва", x, y - 52, "city");
    }
    for (const { x, y, i } of targets) {
      if (!showLabels || points.length > 32) break;
      const p = points[i].properties;
      const name = p.name
        .replace("Ботанический сад МГУ ", "")
        .replace(
          "Государственная публичная историческая библиотека России",
          "Историческая библиотека",
        );
      if (name.length > 40) continue;
      const a = name.length * 3.8 + 23;
      const dir = x > w * 0.52 ? 1 : -1;
      for (const [dx, dy] of [
        [a * dir, 0],
        [-a * dir, 0],
        [0, -30],
        [0, 30],
      ])
        if (label(name, x + dx, y + dy, "pin")) break;
    }
    for (const { kind, name, pos } of showLabels ? labels : []) {
      if (kind === "city" || (kind === "railway" && camera.k < 420)) continue;
      const [x, y] = pixel(pos);
      label(kind === "railway" ? "Ⓜ " + name : name.toUpperCase(), x, y, kind);
    }
    for (const { x, y, i } of targets) {
      const on = i === selected;
      ctx.beginPath();
      if (on) {
        ctx.fillStyle = "#0b80642b";
        ctx.arc(x, y, 27, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
      }
      ctx.save();
      ctx.shadowColor = "#142e6552";
      ctx.shadowOffsetY = 3;
      ctx.shadowBlur = 8;
      ctx.arc(x, y, on ? 18 : 15, 0, Math.PI * 2);
      ctx.fillStyle = on ? "#0b8064" : "#2856da";
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "white";
      ctx.lineWidth = 2.7;
      ctx.stroke();
      if (points.length <= 99) {
        ctx.fillStyle = "white";
        ctx.font = "bold 13px Segoe UI";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(i + 1), x, y);
      }
    }
    if (drag && mode) {
      const { x, y, X, Y } = drag;
      ctx.fillStyle = "#16707233";
      ctx.fillRect(x, y, X - x, Y - y);
      ctx.strokeStyle = "#157065";
      ctx.strokeRect(x, y, X - x, Y - y);
    }
    const m =
      (40075016.686 * Math.cos(reverse([camera.x, camera.y])[1] * rad)) /
      (4096 * camera.k);
    const length =
      [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find(
        (v) => v / m < 110,
      ) || 10;
    $("scale").style.width = length / m + "px";
    say("scale", length >= 1000 ? length / 1000 + " км" : length + " м");
    say(
      "out",
      camera.x < 2473 || camera.x >= 2479 || camera.y < 1278 || camera.y >= 1283
        ? "За пределами карты Москвы"
        : "",
    );
  }
  function redraw() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  function zoom(f: number, x = c.clientWidth / 2, y = c.clientHeight / 2) {
    if (!fitted) return;
    const [a, b] = world(x, y);
    camera.k = Math.max(Math.min(135, camera.k), Math.min(2400, camera.k * f));
    const [u, v] = world(x, y);
    camera.x += a - u;
    camera.y += b - v;
    redraw();
  }
  function selectMode(value: boolean) {
    mode = value;
    c.style.cursor = mode ? "crosshair" : "grab";
    $("selectArea").classList.toggle("primary", mode);
    $("selectArea").setAttribute("aria-pressed", String(mode));
    say("modeText", mode ? "Отменить выделение" : "Выделить область");
  }
  const observer = new ResizeObserver(() => {
    fitted = false;
    redraw();
  });
  observer.observe(c);
  $("plus").onclick = () => zoom(1.5);
  $("minus").onclick = () => zoom(1 / 1.5);
  $("selectArea").onclick = () => selectMode(!mode);
  c.onwheel = (e) => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY);
  };
  c.onpointerdown = (e) => {
    if (!fitted || drag) return;
    c.setPointerCapture(e.pointerId);
    drag = {
      x: e.offsetX,
      y: e.offsetY,
      X: e.offsetX,
      Y: e.offsetY,
      origin: { ...camera },
      id: e.pointerId,
    };
  };
  c.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag.X = e.offsetX;
    drag.Y = e.offsetY;
    if (!mode) {
      camera.x = drag.origin.x + (drag.x - drag.X) / camera.k;
      camera.y = drag.origin.y + (drag.y - drag.Y) / camera.k;
    }
    redraw();
  };
  c.onpointercancel = () => {
    drag = null;
    redraw();
  };
  c.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const { x, y } = drag,
      X = e.offsetX,
      Y = e.offsetY;
    drag = null;
    if (mode && Math.abs(x - X) > 7 && Math.abs(y - Y) > 7) {
      const nextArea = [
        ...reverse(world(Math.min(x, X), Math.max(y, Y))),
        ...reverse(world(Math.max(x, X), Math.min(y, Y))),
      ].join(",");
      selectMode(false);
      select(nextArea);
    } else if (Math.hypot(x - X, y - Y) < 6) {
      const t = targets.find((t) => Math.hypot(X - t.x, Y - t.y) < 22);
      if (t) choose(t.i);
    }
    redraw();
  };

  selectMode(false);
  loadAtlas()
    .then((data) => {
      if (disposed) return;
      tiles = data.tiles;
      labels = data.labels;
      redraw();
    })
    .catch((e) => {
      if (!disposed) onError(e.message);
    });
  return {
    labels(value: boolean) {
      showLabels = value;
      redraw();
    },
    reset() {
      fitted = false;
      selectMode(false);
      redraw();
    },
    highlight(i: number | null) {
      selected = i;
      if (i === null) {
        redraw();
        return;
      }
      const t = targets[i];
      if (
        t &&
        (t.x < 20 ||
          t.y < 20 ||
          t.x > c.clientWidth - 20 ||
          t.y > c.clientHeight - 20)
      ) {
        [camera.x, camera.y] = project(points[i].geometry.coordinates);
      }
      redraw();
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      c.onwheel =
        c.onpointerdown =
        c.onpointermove =
        c.onpointerup =
        c.onpointercancel =
          null;
      $("plus").onclick = $("minus").onclick = $("selectArea").onclick = null;
    },
  };
}
