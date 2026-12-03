import { spawn } from "node:child_process";
import http from "node:http";

const publicPort = Number(process.env.PORT || 10000);
const apiPort = 4000;
const webPort = 3001;

let shuttingDown = false;

function start(command, args, cwd, port) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, PORT: String(port) },
    stdio: "inherit",
  });
  child.on("exit", (code) => {
    if (shuttingDown) return;
    shuttingDown = true;
    process.exit(code ?? 1);
  });
  return child;
}

start("node", ["--experimental-strip-types", "src/server.ts"], "backend", apiPort);
start("node", ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(webPort)], "website", webPort);

const proxy = http.createServer((request, response) => {
  const api = (request.url || "").startsWith("/api/");
  const port = api ? apiPort : webPort;
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port,
      path: request.url,
      method: request.method,
      headers: { ...request.headers, host: `127.0.0.1:${port}` },
    },
    (incoming) => {
      response.writeHead(incoming.statusCode ?? 502, incoming.headers);
      incoming.pipe(response);
    },
  );
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502);
    response.end("upstream_down");
  });
  request.pipe(upstream);
});

proxy.requestTimeout = 0;
proxy.headersTimeout = 120000;
proxy.listen(publicPort, "0.0.0.0");
