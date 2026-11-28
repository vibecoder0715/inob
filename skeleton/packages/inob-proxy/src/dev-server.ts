#!/usr/bin/env node
// Local dev proxy (Requirement 59): the same handler on a Node http server. Reads ./.env.
import { createServer, type Server } from "node:http";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createHandler, type HandlerOptions } from "./handler.js";
import { loadEnvFile } from "./env.js";
import type { Env } from "./keys.js";

export interface DevProxy { server: Server; port: number; close(): Promise<void> }

export async function startDevProxy(opts: Partial<HandlerOptions> & { port?: number; envFile?: string } = {}): Promise<DevProxy> {
  const env: Env = opts.env ?? { ...loadEnvFile(opts.envFile ?? path.resolve(".env")), ...process.env };
  const handler = createHandler({ ...opts, env, hosted: opts.hosted ?? false });   // dev allows local providers (59.3)
  const server = createServer(async (r, w) => {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of r) { size += (c as Buffer).length; if (size > 256 * 1024) break; chunks.push(c as Buffer); }
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(r.headers)) headers[k] = Array.isArray(v) ? v.join(",") : v;
      const res = await handler({
        method: r.method ?? "GET", path: (r.url ?? "/").split("?")[0] ?? "/", headers,
        body: new Uint8Array(Buffer.concat(chunks)), ip: r.socket.remoteAddress ?? "127.0.0.1",
      });
      w.writeHead(res.status, res.headers);
      if (res.sse) {
        let closed = false;
        w.on("close", () => { closed = true; });
        for await (const chunk of res.sse) { if (closed) break; w.write(chunk); }
        w.end();
      } else if (res.bytes) w.end(Buffer.from(res.bytes));
      else w.end(res.body ?? "");
    } catch (e) {
      if (!w.headersSent) w.writeHead(500, { "content-type": "application/json" });
      w.end(JSON.stringify({ kind: "internal_error" }));
      console.error("[inob-proxy]", e);
    }
  });
  const port = opts.port ?? Number(env["INOB_PROXY_PORT"] ?? 8787);
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const addr = server.address();
  const actual = typeof addr === "object" && addr ? addr.port : port;
  return { server, port: actual, close: () => new Promise((res) => server.close(() => res())) };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const p = await startDevProxy();
  const keys = (process.env["INOB_ALLOWED_KEY_NAMES"] ?? "").length ? "" : " (no INOB_ALLOWED_KEY_NAMES: local providers only)";
  console.log(`[inob-proxy] dev proxy on http://127.0.0.1:${p.port}${keys}`);
}
