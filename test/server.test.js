import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { fileURLToPath } from "node:url";
import { createHandler } from "../lib/handler.js";
import { createNodeServer } from "../lib/node-http.js";
import { createPubChem } from "../lib/pubchem.js";
import { createMcpHandler } from "../lib/server.js";
import { asModule, buildPage, OUTPUT } from "../scripts/build-ui.js";

const reply = (body, status = 200) => async () => Response.json(body, { status });
const CAFFEINE = { PropertyTable: { Properties: [{ CID: 2519, Title: "Caffeine", SMILES: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", IUPACName: "1,3,7-trimethylpurine-2,6-dione" }] } };

async function overHttp(t, lookup) {
  const server = createNodeServer(createHandler({ getSecret: () => "s3cret", mcp: createMcpHandler({ lookup }) }));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/api/mcp/s3cret`)));
  t.after(async () => { await client.close(); server.close(); });
  return { client, base };
}

test("a name becomes a drawing, and the assistant reads only the facts", async (t) => {
  const { client } = await overHttp(t, createPubChem({ fetch: reply(CAFFEINE) }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name), ["show_molecule", "molecule_shape"]);
  assert.deepEqual(tools[1]._meta.ui.visibility, ["app"]);
  const page = await client.readResource({ uri: tools[0]._meta.ui.resourceUri });
  assert.equal(page.contents[0].mimeType, "text/html;profile=mcp-app");
  const result = await client.callTool({ name: "show_molecule", arguments: { name: "caffeine" } });
  const value = JSON.parse(result.content[0].text);
  assert.equal(value.formula, "C8H10N4O2");
  assert.equal(value.source, "PubChem CID 2519");
  assert.equal(value.atoms, undefined);
  assert.ok(result.content[0].text.length < 500);
  assert.equal(result._meta["chemistry-mcp/molecule"].atoms.length, 14);
});

test("the page gets a 3D shape for the molecule it was given", async (t) => {
  const { client } = await overHttp(t);
  const drawn = await client.callTool({ name: "show_molecule", arguments: { smiles: "OCC" } });
  const { smiles } = drawn._meta["chemistry-mcp/molecule"];
  const result = await client.callTool({ name: "molecule_shape", arguments: { smiles } });
  assert.equal(result.structuredContent.atoms.length, 9);
  assert.equal(result.structuredContent.bonds.length, 8);
  assert.ok(result.content[0].text.length < 100);
  const bad = await client.callTool({ name: "molecule_shape", arguments: { smiles: "C1CC1(" } });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /Invalid SMILES/);
});

test("a wrong secret is a 404", async (t) => {
  const { base } = await overHttp(t);
  assert.equal((await fetch(`${base}/api/mcp/wrong`, { method: "POST" })).status, 404);
  const closed = createHandler({ getSecret: () => undefined, mcp: () => assert.fail() });
  assert.equal((await closed(new Request("http://x/api/mcp/undefined"))).status, 404);
});

test("lookup failures say what to do next", async (t) => {
  for (const [fetch, why] of [
    [reply({}, 404), /no compound named "zzz".*smiles/],
    [reply({}, 503), /could not be reached.*503/],
    [async () => { throw new TypeError("fetch failed"); }, /network error/],
    [(_, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason))), /too long/],
  ]) {
    const hold = setTimeout(() => {}, 1000); // the lookup's own timer does not keep Node alive
    await assert.rejects(createPubChem({ fetch, timeoutMs: 20 })("zzz"), why);
    clearTimeout(hold);
  }
  const { client } = await overHttp(t, createPubChem({ fetch: reply({}, 404) }));
  const result = await client.callTool({ name: "show_molecule", arguments: { name: "zzz" } });
  assert.equal(result.isError, true);
});

test("runs over stdio", async (t) => {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("../bin/chemistry-mcp.js", import.meta.url))] }));
  t.after(() => client.close());
  const result = await client.callTool({ name: "show_molecule", arguments: { smiles: "CCO", title: "Ethanol" } });
  assert.equal(JSON.parse(result.content[0].text).formula, "C2H6O");
});

test("the built page is up to date", async () => {
  assert.equal(readFileSync(OUTPUT, "utf8"), asModule(await buildPage()));
});
