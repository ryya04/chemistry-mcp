import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { ChemError } from "./chem.js";
import { createPubChem } from "./pubchem.js";
import { createShaper } from "./shaper.js";
import { META_KEY, moleculeShape, showMolecule } from "./tools.js";
import MOLECULE_HTML from "./ui/molecule-html.js";

const { version: VERSION } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
export const UI_MIME_TYPE = "text/html;profile=mcp-app";

// Hosts keep a page by its address, so the address changes with the page.
const hash = createHash("sha256").update(MOLECULE_HTML).digest("hex").slice(0, 8);
export const RESOURCE_URI = `ui://chemistry-mcp/molecule-${hash}.html`;

function failed(error, otherwise) {
  if (!(error instanceof ChemError)) console.error(error);
  return { content: [{ type: "text", text: error instanceof ChemError ? error.message : otherwise }], isError: true };
}

export function createServer({ lookup = createPubChem(), shape = createShaper(), html = MOLECULE_HTML } = {}) {
  const server = new McpServer(
    { name: "chemistry-mcp", version: VERSION },
    { instructions: "Draws chemical structures in the chat. Use show_molecule instead of writing your own HTML or SVG for a molecule." },
  );
  server.registerTool(
    showMolecule.name,
    {
      title: showMolecule.title,
      description: showMolecule.description,
      inputSchema: showMolecule.inputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: { ui: { resourceUri: RESOURCE_URI }, "ui/resourceUri": RESOURCE_URI },
    },
    async (input) => {
      try {
        const { value, meta } = await showMolecule.call(input, { lookup });
        // The drawing's data goes in _meta: the page needs it, the assistant does not.
        return { content: [{ type: "text", text: JSON.stringify(value) }], _meta: { [META_KEY]: meta } };
      } catch (error) {
        return failed(error, "The structure could not be drawn because of an internal error.");
      }
    },
  );
  server.registerTool(
    moleculeShape.name,
    {
      title: moleculeShape.title,
      description: moleculeShape.description,
      inputSchema: moleculeShape.inputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      // Only the page calls this one, so the assistant is not offered it.
      _meta: { ui: { visibility: ["app"] } },
    },
    async (input) => {
      try {
        const found = await moleculeShape.call(input, { shape });
        return { content: [{ type: "text", text: `${found.atoms.length} atoms placed in 3D.` }], structuredContent: found };
      } catch (error) {
        return failed(error, "The 3D shape could not be worked out because of an internal error.");
      }
    },
  );
  // The page loads nothing, so it asks for no exceptions to the host's policy.
  const about = { title: "Molecule", description: "2D structure and 3D model shown by show_molecule.", mimeType: UI_MIME_TYPE };
  const page = async (uri) => ({ contents: [{ uri: uri.href, mimeType: UI_MIME_TYPE, text: html, _meta: { ui: { prefersBorder: false } } }] });
  server.registerResource("molecule", RESOURCE_URI, about, page);
  // A host may still ask for an earlier page's address: it gets the current page.
  server.registerResource("molecule-earlier", new ResourceTemplate("ui://chemistry-mcp/molecule-{hash}.html", { list: undefined }), about, page);
  return server;
}

// A (Request) => Response handler for MCP over Streamable HTTP. Stateless.
export function createMcpHandler(options = {}) {
  const shared = { lookup: createPubChem(), shape: createShaper(), ...options };
  return async function handleMcp(request) {
    const server = createServer(shared);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await server.connect(transport);
      return await transport.handleRequest(request);
    } catch (error) {
      console.error(error);
      return Response.json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null }, { status: 500 });
    } finally {
      await server.close().catch(() => {});
    }
  };
}
