import type { RouterAdapter } from "./router.js";

export const mockRouter: RouterAdapter = {
  async readRouter() {
    return { reachable: true, health: "healthy" };
  },
  async readMesh() {
    return { nodesOnline: 2, nodesTotal: 3 };
  },
  async readDevices() {
    return [
      { connectionState: "connected" },
      { connectionState: "connected" },
      { connectionState: "disconnected" },
      { connectionState: "unknown" },
    ];
  },
};
