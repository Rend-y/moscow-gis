const fs = require("node:fs");
const { spawn } = require("node:child_process");
const net = require("node:net");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");

async function launch(env = {}) {
  const host = "127.0.0.1";
  const probe = net.createServer().listen(0, host);
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const standalone = fs.existsSync("server.js");
  if (!standalone && !fs.existsSync(".next/BUILD_ID"))
    throw Error("Сначала выполните npm run build");
  const args = standalone
    ? ["server.js"]
    : [
        require.resolve("next/dist/bin/next"),
        "start",
        "-H",
        host,
        "-p",
        String(port),
      ];
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      ...env,
      PORT: String(port),
      HOSTNAME: host,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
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
module.exports = { launch };
if (require.main === module) {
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
