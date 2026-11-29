import { readFileSync } from "node:fs";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { mockRouter } from "./mock-router.js";
import { createToolHandler, tools } from "./tools.js";

async function main() {
  const mode = process.env.NOVUS_BEACON_MODE ?? "mock";
  if (mode !== "mock") {
    console.error("UNSUPPORTED_MODE: Only mock mode is implemented; no router was contacted.");
    process.exitCode = 1;
    return;
  }

  const metadata = z.object({ name: z.string(), version: z.string() }).parse(
    JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")),
  );
  const server = new Server(metadata, { capabilities: { tools: {} } });
  const handleTool = createToolHandler(mockRouter);

  server.onerror = () => console.error("MCP_ERROR: The server could not process a protocol message.");
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    handleTool(params.name, params.arguments));
  await server.connect(new StdioServerTransport());
}

main().catch(() => {
  console.error("STARTUP_ERROR: Could not start the MCP server.");
  process.exitCode = 1;
});
