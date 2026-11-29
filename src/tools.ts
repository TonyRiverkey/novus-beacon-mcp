import { createHmac, randomBytes } from "node:crypto";
import { ToolSchema, type CallToolResult, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { RouterReadError, withReadTimeout, type RouterAdapter } from "./router.js";

const noArgs = z.strictObject({});
const offset = z.number().int().min(0).max(0xffffffff);
const pageArgs = z.strictObject({
  offset: offset.default(0),
  limit: z.number().int().min(1).max(25).default(10),
});

const source = z.literal("mock");
const routerData = z.object({
  reachable: z.boolean(),
  health: z.enum(["healthy", "degraded", "unknown"]),
});
const meshData = z.object({
  nodesOnline: z.number().int().nonnegative(),
  nodesTotal: z.number().int().nonnegative(),
}).refine(({ nodesOnline, nodesTotal }) => nodesOnline <= nodesTotal);
const deviceData = z.object({
  connectionState: z.enum(["connected", "disconnected", "unknown"]),
});

function describe(
  name: string,
  description: string,
  input: z.ZodObject,
  output: z.ZodObject,
): Tool {
  return ToolSchema.parse({
    name,
    description,
    inputSchema: z.toJSONSchema(input, { target: "draft-07", io: "input" }),
    outputSchema: z.toJSONSchema(output, { target: "draft-07" }),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  });
}

export const tools = [
  describe("router_status", "Read synthetic router reachability and health.", noArgs,
    routerData.extend({ source })),
  describe("mesh_status", "Read synthetic online and total mesh node counts.", noArgs,
    meshData.safeExtend({ source })),
  describe("list_connected_devices", "Page through synthetic device connection states using opaque labels.",
    pageArgs, z.object({
      source,
      devices: z.array(deviceData.extend({ label: z.string().regex(/^device-[a-f0-9]{24}$/) })).max(25),
      nextOffset: offset.nullable(),
    })),
];

function success(data: { source: "mock"; [key: string]: unknown }): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function failure(code: string, message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: `${code}: ${message}` }] };
}

class InvalidArgumentsError extends Error {}

function parseArgs<T extends z.ZodType>(schema: T, args: unknown): z.output<T> {
  const parsed = schema.safeParse(args);
  if (!parsed.success) throw new InvalidArgumentsError();
  return parsed.data;
}

export function createToolHandler(adapter: RouterAdapter, timeoutMs = 5_000) {
  // Labels depend only on fixture position and a fresh per-process key, not on network identifiers.
  const labelKey = randomBytes(32);
  const labelFor = (index: number) =>
    `device-${createHmac("sha256", labelKey).update(String(index)).digest("hex").slice(0, 24)}`;

  return async (name: string, args: unknown = {}): Promise<CallToolResult> => {
    try {
      switch (name) {
        case "router_status": {
          parseArgs(noArgs, args);
          const data = await withReadTimeout((signal) => adapter.readRouter(signal), timeoutMs);
          const parsed = routerData.safeParse(data);
          if (!parsed.success) throw new RouterReadError("INVALID_DATA");
          return success({ ...parsed.data, source: "mock" });
        }
        case "mesh_status": {
          parseArgs(noArgs, args);
          const data = await withReadTimeout((signal) => adapter.readMesh(signal), timeoutMs);
          const parsed = meshData.safeParse(data);
          if (!parsed.success) throw new RouterReadError("INVALID_DATA");
          return success({ ...parsed.data, source: "mock" });
        }
        case "list_connected_devices": {
          const { offset, limit } = parseArgs(pageArgs, args);
          const data = await withReadTimeout((signal) => adapter.readDevices(signal), timeoutMs);
          if (!Array.isArray(data)) throw new RouterReadError("INVALID_DATA");
          const end = offset + limit;
          const page = z.array(deviceData).safeParse(data.slice(offset, end));
          if (!page.success) throw new RouterReadError("INVALID_DATA");
          const devices = page.data.map((device, i) => ({ ...device, label: labelFor(offset + i) }));
          return success({ source: "mock", devices, nextOffset: end < data.length ? end : null });
        }
        default:
          return failure("UNKNOWN_TOOL", "This tool is not available.");
      }
    } catch (error) {
      if (error instanceof InvalidArgumentsError) {
        return failure("INVALID_ARGUMENTS", "Arguments do not match the tool input schema.");
      }
      if (error instanceof RouterReadError) {
        return failure(error.code, error.message);
      }
      const internal = new RouterReadError("INTERNAL");
      return failure(internal.code, internal.message);
    }
  };
}
