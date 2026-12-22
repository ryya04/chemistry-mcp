import { createHandler } from "../../lib/handler.js";
import { createMcpHandler } from "../../lib/server.js";

const handle = createHandler({ getSecret: () => process.env.MCP_SECRET, mcp: createMcpHandler() });

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
