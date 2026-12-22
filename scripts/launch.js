import fs from "node:fs";
import { spawn } from "node:child_process";
import net from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

async function launch(env = {}) {
  const host = "127.0.0.1";
  const probe = net.createServer().listen(0, host);
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const args = [".output/server/index.mjs"];
  if (!fs.existsSync(args[0])) throw Error("Сначала выполните npm run build");
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      ...env,
      PORT: String(port),
      HOST: host,
      NITRO_HOST: host,
      NITRO_PORT: String(port),
      NODE_ENV: "production",
      NUXT_TELEMETRY_DISABLED: "1",
    },
  });
  const url = "http://" + host + ":" + port;
  const exit = once(child, "exit");
  const close = async () => {
    if (child.exitCode === null && !child.signalCode) child.kill();
    await exit;
  };
  try {
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) throw Error("Сервер остановлен");
      const r = await fetch(url + "/api/catalog", {
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
      if (r?.ok) {
        await r.json();
        return { url, child, close };
      }
      if (r) throw Error("Ошибка запуска API: " + r.status);
      await delay(150);
    }
    throw Error("Сервер не ответил вовремя");
  } catch (e) {
    await close();
    throw e;
  }
}
export { launch };
if (import.meta.main) {
  launch()
    .then(({ url, child }) => {
      console.log(url, "\nCtrl+C — остановить сервер");
      if (process.argv.includes("--open") && process.platform === "win32")
        spawn("explorer.exe", [url]);
      process.once("SIGINT", () => child.kill());
      process.once("SIGTERM", () => child.kill());
    })
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
