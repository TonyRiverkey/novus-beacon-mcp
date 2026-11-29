export interface RouterSnapshot {
  reachable: boolean;
  health: "healthy" | "degraded" | "unknown";
}

export interface MeshSnapshot {
  nodesOnline: number;
  nodesTotal: number;
}

export interface ConnectedDevice {
  connectionState: "connected" | "disconnected" | "unknown";
}

export interface RouterAdapter {
  readRouter(signal: AbortSignal): Promise<RouterSnapshot>;
  readMesh(signal: AbortSignal): Promise<MeshSnapshot>;
  readDevices(signal: AbortSignal): Promise<readonly ConnectedDevice[]>;
}

const readErrors = {
  AUTH_EXPIRED: "Router authentication has expired.",
  UNREACHABLE: "The router is unreachable.",
  UNSUPPORTED: "This router capability is not available.",
  TIMEOUT: "The router read timed out.",
  INVALID_DATA: "The router returned data in an unsupported format.",
  INTERNAL: "The router read failed.",
} as const;

export class RouterReadError extends Error {
  constructor(readonly code: keyof typeof readErrors) {
    super(readErrors[code]);
  }
}

export function withReadTimeout<T>(
  read: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new RouterReadError("TIMEOUT"));
      controller.abort();
    }, timeoutMs);

    Promise.resolve()
      .then(() => read(controller.signal))
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}
