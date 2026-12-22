import { createHash, timingSafeEqual } from "node:crypto";

// Compares in constant time; hashing first makes the lengths equal.
export function secretMatches(given, expected) {
  if (typeof expected !== "string" || expected.length === 0 || typeof given !== "string") return false;
  const digest = (s) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

// Serves MCP only at an address that ends in the secret; anything else is a 404.
export function createHandler({ getSecret, mcp }) {
  return async function handle(request) {
    const url = new URL(request.url);
    if (!secretMatches(url.pathname.split("/").pop(), getSecret())) return new Response("Not Found", { status: 404 });
    url.pathname = "/mcp";
    url.search = "";
    return mcp(new Request(url, request));
  };
}
