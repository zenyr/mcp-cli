import { fileURLToPath } from "node:url";
import { definePlugin } from "@mcp-cli/core";
import { normalizeArgv } from "./argv";
import { commands } from "./commands";
import { UPSTREAM } from "./upstream";

declare const MCP_CLI_BUNDLED: boolean;
const packaged = typeof MCP_CLI_BUNDLED !== "undefined" && MCP_CLI_BUNDLED;

export default definePlugin({
  name: "mantine",
  summary: "Search and read Mantine UI documentation, props and hook signatures",
  // The upstream server is bundled with the plugin and runs on the host's own Bun runtime.
  connection: () => ({
    type: "stdio",
    command: process.execPath,
    args: packaged
      ? ["--plugin-runtime", fileURLToPath(new URL("./server.mjs", import.meta.url))]
      : [fileURLToPath(new URL("./server.ts", import.meta.url))],
  }),
  extensions: { commands, normalizeArgv },
  quickstart: [
    {
      command: 'search --query "validate a form with zod" --package @mantine/form',
      summary: "Find the section that answers a question",
    },
    { command: "get --ref Button", summary: "Read an outline with props in one call" },
    { command: "get --ref form-schema-validation#zod", summary: "Open one section from search" },
    { command: "list --kind hook", summary: "Browse hooks" },
  ],
  // Upstream declares no annotations, and every tool only reads published documentation.
  sanitizeTools: (tools) =>
    tools.map((tool) => ({ ...tool, annotations: { ...tool.annotations, readOnlyHint: true } })),
  skill: `mantine wraps the official @mantine/mcp-server ${UPSTREAM.version}; no account or API key.
Answer a question: mantine search "<question>" [--package @mantine/form] [--kind component|hook|guide|faq].
Rows read "rank. id#section  Name › heading  [kind]"; the best section is often not rank 1, so pick from the list.
Open a result: mantine get <id#section>, or add --read <rank> to the search to print that body in the same call.
Know the name: mantine get Button | useForm | core-button loading-state. The outline lists section slugs and, for components and hooks, props or the signature.
Use --props for props only and --full for a whole page; whole pages can be large.
A "note:" line means upstream resolved your ref to a different item; check it before relying on the answer.
mantine list filters the catalog by --kind, --group, --category, --package or text.
--json returns the raw upstream payloads keyed by tool name; mantine call <tool> reaches the five upstream tools directly.
Start the mcp-cli daemon or desktop app to keep one server and its downloaded index between calls.`,
});
