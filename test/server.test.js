import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { fileURLToPath } from "node:url";
import { createHandler } from "../lib/handler.js";
import { createNodeServer } from "../lib/node-http.js";
import { createMcpHandler } from "../lib/server.js";
import { asModule, buildPage, OUTPUT } from "../scripts/build-ui.js";

async function overHttp(t) {
  const server = createNodeServer(createHandler({ getSecret: () => "s3cret", mcp: createMcpHandler() }));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/api/mcp/s3cret`)));
  t.after(async () => { await client.close(); server.close(); });
  return { client, base };
}

test("a name becomes a drawing, and the assistant reads only the facts", async (t) => {
  const { client } = await overHttp(t);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name), ["show_molecule"]);
  const page = await client.readResource({ uri: tools[0]._meta.ui.resourceUri });
  assert.equal(page.contents[0].mimeType, "text/html;profile=mcp-app");
  const result = await client.callTool({ name: "show_molecule", arguments: { name: "caffeine" } });
  const value = JSON.parse(result.content[0].text);
  assert.equal(value.formula, "C8H10N4O2");
  assert.equal(value.source, "PubChem CID 2519");
  assert.equal(result._meta["chemistry-mcp/molecule"].lookedUp, true);
  assert.equal(value.atoms, undefined);
  assert.ok(result.content[0].text.length < 500);
  assert.equal(result._meta["chemistry-mcp/molecule"].atoms.length, 14);
});

test("a wrong secret is a 404", async (t) => {
  const { base } = await overHttp(t);
  assert.equal((await fetch(`${base}/api/mcp/wrong`, { method: "POST" })).status, 404);
  const closed = createHandler({ getSecret: () => undefined, mcp: () => assert.fail() });
  assert.equal((await closed(new Request("http://x/api/mcp/undefined"))).status, 404);
});

test("an unknown name says what to do next", async (t) => {
  const { client } = await overHttp(t);
  const result = await client.callTool({ name: "show_molecule", arguments: { name: "flibbertium" } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /"flibbertium" is not in the built-in table.*smiles/);
});

test("runs over stdio", async (t) => {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("../bin/chemistry-mcp.js", import.meta.url))] }));
  t.after(() => client.close());
  const result = await client.callTool({ name: "show_molecule", arguments: { smiles: "CCO", title: "Ethanol" } });
  const value = JSON.parse(result.content[0].text);
  assert.equal(value.formula, "C2H6O");
  assert.equal(value.smiles, "CCO");
  assert.match(value.source, /not looked up/);
  assert.equal(result._meta["chemistry-mcp/molecule"].lookedUp, false);
});

test("the built page is up to date", async () => {
  assert.equal(readFileSync(OUTPUT, "utf8"), asModule(await buildPage()));
});
