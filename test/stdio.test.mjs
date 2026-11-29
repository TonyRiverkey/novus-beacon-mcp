import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const script = fileURLToPath(new URL("../dist/server.js", import.meta.url));

test("SDK client initializes, discovers, and calls the read-only fixture tools over stdio",
  { timeout: 10_000 }, async (t) => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [script],
      stderr: "pipe",
    });
    const client = new Client({ name: "novus-sdk-smoke", version: "1.0.0" });
    t.after(() => client.close());
    let stderr = "";
    transport.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

    await client.connect(transport);
    assert.equal(client.getServerVersion()?.name, "novus-beacon-mcp");
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(({ name }) => name).sort(),
      ["list_connected_devices", "mesh_status", "router_status"]);
    assert.ok(tools.every(({ annotations }) => annotations?.readOnlyHint === true));
    const pageTool = tools.find(({ name }) => name === "list_connected_devices");
    assert.deepEqual(pageTool.inputSchema.required ?? [], []);

    const call = (name, args) => client.callTool({ name, arguments: args });
    const router = await call("router_status");
    assert.deepEqual(router.structuredContent, { reachable: true, health: "healthy", source: "mock" });
    const mesh = await call("mesh_status");
    assert.deepEqual(mesh.structuredContent, { nodesOnline: 2, nodesTotal: 3, source: "mock" });
    const { structuredContent: first } = await call("list_connected_devices", { limit: 3 });
    assert.equal(first.source, "mock");
    assert.equal(first.devices.length, 3);
    assert.equal(first.nextOffset, 3);
    const { structuredContent: last } = await call("list_connected_devices", { offset: first.nextOffset });
    assert.equal(last.devices.length, 1);
    assert.equal(last.nextOffset, null);
    assert.equal(new Set([...first.devices, ...last.devices].map(({ label }) => label)).size, 4);

    for (const [name, args] of [
      ["list_connected_devices", { limit: 26 }],
      ["list_connected_devices", { limit: 0 }],
      ["list_connected_devices", { offset: -1 }],
      ["list_connected_devices", { offset: 1.5 }],
      ["router_status", { "synthetic-private-key": "synthetic-private-value" }],
    ]) {
      const error = await call(name, args);
      assert.equal(error.isError, true);
      assert.match(error.content[0].text, /^INVALID_ARGUMENTS: /);
      assert.ok(!JSON.stringify(error).includes("synthetic-private"));
    }
    const unknown = await call("reboot_root", {});
    assert.equal(unknown.isError, true);
    assert.match(unknown.content[0].text, /^UNKNOWN_TOOL: /);
    assert.equal(stderr, "");
  });

test("unsupported modes fail startup without emitting stdout or echoing configuration", () => {
  for (const mode of ["live", "synthetic-private-config-value"]) {
    const child = spawnSync(process.execPath, [script], {
      env: { ...process.env, NOVUS_BEACON_MODE: mode },
      encoding: "utf8",
      timeout: 5_000,
    });
    assert.ifError(child.error);
    assert.equal(child.status, 1);
    assert.equal(child.stdout, "");
    assert.match(child.stderr, /^UNSUPPORTED_MODE: Only mock mode is implemented/);
    assert.ok(!child.stderr.includes("synthetic-private"));
  }
});
