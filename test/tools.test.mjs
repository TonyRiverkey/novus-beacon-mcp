import assert from "node:assert/strict";
import test from "node:test";
import { mockRouter } from "../dist/mock-router.js";
import { RouterReadError } from "../dist/router.js";
import { createToolHandler } from "../dist/tools.js";

test("projects only allowed fields into structured and text results", async () => {
  const sensitive = {
    hostname: "synthetic-router.invalid",
    ssid: "synthetic-private-network",
    address: "192.0.2.41",
    mac: "02:00:00:00:00:41",
    id: "synthetic-router-id",
  };
  const call = createToolHandler({
    async readRouter() {
      return { reachable: true, health: "healthy", ...sensitive };
    },
    async readMesh() {
      return { nodesOnline: 1, nodesTotal: 2, ...sensitive };
    },
    async readDevices() {
      return [{ connectionState: "connected", label: sensitive.hostname, ...sensitive }];
    },
  });

  const router = await call("router_status");
  assert.deepEqual(router.structuredContent, { reachable: true, health: "healthy", source: "mock" });
  const mesh = await call("mesh_status");
  assert.deepEqual(mesh.structuredContent, { nodesOnline: 1, nodesTotal: 2, source: "mock" });
  const device = await call("list_connected_devices");
  assert.deepEqual(Object.keys(device.structuredContent.devices[0]).sort(), ["connectionState", "label"]);
  assert.match(device.structuredContent.devices[0].label, /^device-[a-f0-9]{24}$/);
  for (const result of [router, mesh, device]) {
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    for (const value of Object.values(sensitive)) {
      assert.ok(!JSON.stringify(result).includes(value));
    }
  }
});

test("device pages enforce the default and maximum sizes without losing records", async () => {
  const call = createToolHandler({
    ...mockRouter,
    async readDevices() {
      return Array.from({ length: 28 }, () => ({ connectionState: "connected" }));
    },
  });

  const { structuredContent: defaults } = await call("list_connected_devices");
  assert.equal(defaults.devices.length, 10);
  assert.equal(defaults.nextOffset, 10);
  const { structuredContent: first } = await call("list_connected_devices", { limit: 25 });
  assert.equal(first.devices.length, 25);
  assert.equal(first.nextOffset, 25);
  assert.deepEqual(first.devices.slice(0, 10), defaults.devices);
  const { structuredContent: last } = await call("list_connected_devices", { offset: first.nextOffset });
  assert.equal(last.devices.length, 3);
  assert.equal(last.nextOffset, null);
  assert.equal(new Set([...first.devices, ...last.devices].map(({ label }) => label)).size, 28);
  const { structuredContent: empty } = await call("list_connected_devices", { offset: 100 });
  assert.deepEqual(empty, { source: "mock", devices: [], nextOffset: null });
});

test("read failures return explicit errors without adapter details or mock success", async () => {
  const secret = "synthetic-private-adapter-detail";
  for (const [error, expected] of [
    [new RouterReadError("AUTH_EXPIRED"), "AUTH_EXPIRED"],
    [new RouterReadError("UNREACHABLE"), "UNREACHABLE"],
    [new RouterReadError("UNSUPPORTED"), "UNSUPPORTED"],
    [new Error(secret), "INTERNAL"],
  ]) {
    const call = createToolHandler({
      ...mockRouter,
      async readRouter() {
        throw error;
      },
    });
    const result = await call("router_status");
    assert.equal(result.isError, true);
    assert.ok(result.content[0].text.startsWith(`${expected}: `));
    assert.equal(result.structuredContent, undefined);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  const call = createToolHandler({
    ...mockRouter,
    async readMesh() {
      return { nodesOnline: 3, nodesTotal: 2 };
    },
    async readDevices() {
      return [{ connectionState: secret }];
    },
  });
  for (const tool of ["mesh_status", "list_connected_devices"]) {
    const result = await call(tool);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /^INVALID_DATA: /);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
});

test("a stalled adapter is aborted and returns TIMEOUT", { timeout: 1_000 }, async () => {
  let observedSignal;
  const call = createToolHandler({
    ...mockRouter,
    readRouter(signal) {
      observedSignal = signal;
      return new Promise(() => {});
    },
  }, 10);
  const result = await call("router_status");
  assert.equal(observedSignal.aborted, true);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /^TIMEOUT: /);
});
