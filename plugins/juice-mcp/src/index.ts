import { definePlugin } from "@mcp-cli/core";
import { commands, groups, quickstart, skill } from "./commands";
import { withIdempotencyKey } from "./idempotency";

export default definePlugin({
  name: "juice-mcp",
  workspaces: { credentialEnv: ["JUICE_API_KEY"] },
  summary: "Juice design generations: one designed HTML page per brief",
  commands,
  groups,
  quickstart,
  skill,
  auth: { type: "oauth" },
  // An explicit JUICE_API_KEY (ms_live_...) takes precedence over credentials stored by `mcp-cli login juice-mcp`.
  connection: (env) => {
    const url = env.JUICE_MCP_URL ?? "https://api.tryjuice.ai/mcp";
    const token = env.JUICE_API_KEY;
    if (!token) return { type: "http", url };
    return { type: "http", url, authorize: async () => ({ Authorization: `Bearer ${token}` }) };
  },
  beforeCall: async (command, input) => withIdempotencyKey(command.name, input, Date.now()),
});
