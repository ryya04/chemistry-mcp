#!/usr/bin/env node
//   chemistry-mcp          MCP over stdio, for local clients
//   chemistry-mcp --http   MCP over HTTP at /mcp/<MCP_SECRET>, on PORT (default 3000)
if (process.argv.includes("--http")) {
  const { createHandler } = await import("../lib/handler.js");
  const { createMcpHandler } = await import("../lib/server.js");
  const { createNodeServer } = await import("../lib/node-http.js");
  if (!process.env.MCP_SECRET) {
    console.error("MCP_SECRET is not set. Generate one with: openssl rand -hex 32");
    process.exit(1);
  }
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "127.0.0.1";
  const handle = createHandler({ getSecret: () => process.env.MCP_SECRET, mcp: createMcpHandler() });
  createNodeServer(handle).listen(port, host, () => console.error(`chemistry-mcp on http://${host}:${port}/mcp/<MCP_SECRET>`));
} else {
  // stdout carries the protocol, so anything printed goes to stderr.
  console.log = console.info = console.error;
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const { createServer } = await import("../lib/server.js");
  await createServer().connect(new StdioServerTransport());
}
