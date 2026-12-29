// The browser half of `npm run ui:preview`: a small MCP Apps host built on the
// official AppBridge, under the strict policy a chat client applies.
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { AppBridge, PostMessageTransport, getToolUiResourceUri } from "@modelcontextprotocol/ext-apps/app-bridge";

const query = new URLSearchParams(location.search);
const theme = query.get("theme") ?? "light";
const frame = document.getElementById("frame");
document.documentElement.dataset.theme = theme;
document.getElementById("stage").style.width = `${query.get("width") ?? 720}px`;

const client = new Client({ name: "preview", version: "0.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", location.href)));
const tool = (await client.listTools()).tools.find((t) => t.name === "show_molecule");
const page = (await client.readResource({ uri: getToolUiResourceUri(tool) })).contents[0];
const args = Object.fromEntries(["name", "smiles", "title"].flatMap((k) => (query.get(k) ? [[k, query.get(k)]] : [])));

const bridge = new AppBridge(client, { name: "preview", version: "0.0.0" }, { serverTools: {} }, {
  hostContext: { theme, displayMode: "inline", availableDisplayModes: ["inline"], platform: "web" },
});
bridge.oncalltool = (params) => client.callTool(params);
bridge.onsizechange = ({ height }) => height && (frame.style.height = `${height}px`);
bridge.oninitialized = async () => {
  await bridge.sendToolInput({ arguments: args });
  const result = await client.callTool({ name: "show_molecule", arguments: args });
  document.getElementById("log").textContent = result.content?.[0]?.text;
  await bridge.sendToolResult(result);
  setTimeout(() => (document.body.dataset.ready = "true"), 150);
};
await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'">`;
frame.srcdoc = page.text.replace("<head>", `<head>${csp}`);
