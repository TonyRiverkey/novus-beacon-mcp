# Novus Beacon MCP

A local, read-only MCP server for evaluating a [Novus Nokia WiFi Beacon 6](https://www.novusnow.ca/support/b6-product-guide/) integration. **This release uses synthetic fixtures only.** It does not connect to a router, request credentials, or change settings.

## Quickstart

With [Node.js 24 LTS](https://nodejs.org/) and Git, build the pinned release and launch it from an absolute path:

```sh
git clone --branch v0.1.0 --depth 1 https://github.com/TonyRiverkey/novus-beacon-mcp.git &&
  cd novus-beacon-mcp && npm ci && npm run build && node "$PWD/dist/server.js"
```

The last command waits for MCP messages on stdin; it is not an interactive shell. Press Ctrl-C to stop it. From the built checkout, run `npm run smoke` to have an SDK client start the server, discover the tools, and call them in mock mode. Run `npm test` for the build and full fixture test suite.

### Register in your client

Use the local **stdio** transport, the absolute path to your Node 24 binary as the command (`command -v node` on macOS/Linux), and the absolute path to `<checkout>/dist/server.js` as its sole argument. No environment variables are needed. If desired, set `NOVUS_BEACON_MODE=mock` explicitly; every other value is rejected rather than silently falling back to fixtures.

Copy this prompt into the client or its setup agent:

> Register this local stdio MCP server for this client without changing my router. Use my Node 24 executable and built `dist/server.js`, both by absolute path. List its tools and call `router_status` in mock mode.

| Surface | Setup guide | Tool discovery and mock read |
|---|---|---|
| MCP SDK subprocess | `npm run smoke` | Verified with SDK 1.32.2 on Node.js 24.22.3 |
| Claude Code | [Add a local stdio server](https://code.claude.com/docs/en/mcp) | Unverified |
| Claude Desktop | [Connect to local servers](https://modelcontextprotocol.io/docs/develop/connect-local-servers) | Unverified |
| Codex CLI and desktop | [Configure MCP in Codex](https://developers.openai.com/codex/mcp) | Both unverified |
| GitHub Copilot CLI | [Add an MCP server](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers) | Unverified |
| GitHub Copilot app | [Customize > MCP > add a custom server](https://docs.github.com/en/copilot/how-tos/github-copilot-app/customize-github-copilot-app#configuring-mcp-servers) | Unverified |

GitHub documents that servers configured in Copilot CLI or a repository are also available in the Copilot app. Registration is client-owned; this project does not install a client plugin or write personal client settings. A hosted client cannot launch a process that exists only on your computer.

## Router passwords

Mock mode needs no router address, username, or password. Do not enter any of them during MCP registration.

For **manual administration only**, connect to your trusted home network and open the Novus-documented default gateway, `http://192.168.1.1/`, or the gateway you configured. Use your current router admin credentials. If they have not been changed, use the factory login on the label underneath your Beacon 6. Use `admin` only if it matches your label or setup; there is no shared default password in this project. Replace the factory admin password through the router's own UI and save the new one in a password manager.

Enter the password directly in the router's login page, not in an agent prompt, MCP arguments, client configuration, shell commands, or repository files. HTTP does not encrypt the connection: use vendor-supported HTTPS if available, and do not expose the admin UI to the internet. A future live adapter should use a local browser sign-in or an OS credential store, with no automatic fallback to factory credentials.

## Tools and limits

All successes return `source: "mock"` in both structured content and the JSON text fallback.

| Tool | Inputs | Result | Live Beacon 6 |
|---|---|---|---|
| `router_status` | None | `reachable`, `health` | Unverified; not implemented |
| `mesh_status` | None | `nodesOnline`, `nodesTotal` | Unverified; not implemented |
| `list_connected_devices` | `offset` (0-based, default 0); `limit` (1–25, default 10) | `devices` with opaque `label` and `connectionState`; `nextOffset` or `null` | Unverified; not implemented |
| Guest Wi-Fi and root reboot | No tools exposed | No preview or execution | Unverified and unavailable |

Device labels are unique within the synthetic list and repeat across pages within the same process, but are not persistent identifiers. The typed adapter exposes only the three reads. The server validates adapter data against allowlists, omits network identifiers, bounds reads to five seconds, and returns explicit tool errors (rather than success-shaped fallbacks). It opens no network listener and does not access the LAN or internet at runtime. Local stdio does **not** prevent your client from forwarding tool output to its model provider.

The Novus guide documents ordinary web administration, not a local management API. The signed-in page content and installed firmware capabilities were not verified. Any future live adapter would require an authorized local admin session and a verified interface; this release has neither. Any future guest Wi-Fi or reboot operation would also require separate local human approval outside MCP, bound to the exact action and state, expiring and single-use, with no automatic write retries.

Related public projects: [homeassistant-nokia-beacon](https://github.com/flip555/homeassistant-nokia-beacon) (MIT, tested on Beacon 19.1, not Novus B6) and [nokia-router-api](https://github.com/joewis/nokia-router-api) (Beacon 2). Neither was used as a backend. No matching Novus Beacon 6 MCP server was found in the prior search.
