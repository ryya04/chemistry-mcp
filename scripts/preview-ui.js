#!/usr/bin/env node
// Shows the page in a small chat-like host: npm run ui:preview, then
// http://127.0.0.1:4173/?smiles=CCO&title=Ethanol&theme=dark&width=360
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createNodeServer } from "../lib/node-http.js";
import { createMcpHandler } from "../lib/server.js";
import { buildPage } from "./build-ui.js";

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>chemistry-mcp preview</title><style>
html{color-scheme:light;background:#fff;color:#1a1a18;font:15px/1.5 system-ui,sans-serif}
html[data-theme=dark]{color-scheme:dark;background:#1f1e1d;color:#f3f2ee}
body{margin:0;padding:16px}#stage{max-width:100%}iframe{display:block;width:100%;height:0;border:0}
pre{font-size:11px;opacity:.6;white-space:pre-wrap;max-width:720px}</style></head><body>
<div id="stage"><iframe id="frame" sandbox="allow-scripts" title="Molecule"></iframe></div><pre id="log"></pre>
<script type="module" src="/host.js"></script></body></html>`;

const port = Number(process.env.PORT ?? 4173);
createNodeServer(async (request) => {
  const { pathname } = new URL(request.url);
  if (pathname === "/mcp") return createMcpHandler({ html: await buildPage() })(request);
  if (pathname === "/host.js") {
    const out = await build({ entryPoints: [fileURLToPath(new URL("preview-host.js", import.meta.url))], bundle: true, format: "esm", target: "es2022", write: false });
    return new Response(out.outputFiles[0].text, { headers: { "content-type": "text/javascript" } });
  }
  if (pathname === "/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
  return new Response("Not Found", { status: 404 });
}).listen(port, "127.0.0.1", () => console.error(`Preview on http://127.0.0.1:${port}/`));
