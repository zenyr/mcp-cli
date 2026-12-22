import { apiCommands, webTools } from "./web-methods";
import { webExtensions } from "./web";
import { routedCommands } from "./routed";
import { postPolicy, requireAttachment } from "./web-payload";
import { definePlugin } from "@mcp-cli/core";
import { commands, groups, quickstart, skill } from "./commands";
import { sanitizeTools } from "./sanitize";
import { createSlackAuth } from "./auth-support";
import { authFields } from "./auth-fields";
export default definePlugin({
  name: "slack",
  workspaces: { credentialEnv: ["SLACK_MCP_TOKEN", "SLACK_MCP_BOT_TOKEN"] },
  summary: "Slack channels, threads, messages and reactions",
  commands,
  apiCommands,
  extensions: {
    ...webExtensions,
    commands: [...webExtensions.commands, ...routedCommands],
  },
  beforeCall: async (command, input) => {
    if (["web.files.info", "web.download"].includes(command.name)) requireAttachment();
    if (command.name === "web.chat.postMessage" && typeof input.channel === "string")
      postPolicy(input.channel);
    if (
      ["slack_send_message", "slack_schedule_message"].includes(command.name) &&
      typeof input.channel_id === "string"
    )
      postPolicy(input.channel_id);
  },
  groups,
  quickstart,
  skill,
  sanitizeTools,
  authSupport: { ...createSlackAuth(), fields: authFields },
  // Keeps the existing token route while authSupport handles explicitly configured browser login.
  auth: {
    type: "apiKey",
    env: "SLACK_MCP_TOKEN",
    alternates: [
      { flag: "xoxp", base: true, env: "SLACK_MCP_TOKEN", summary: "Act as the user token (xoxp)" },
      { flag: "xoxb", env: "SLACK_MCP_BOT_TOKEN", summary: "Act as the bot token (xoxb)" },
    ],
  },
  connection: (env) => ({
    type: "http",
    url: env.SLACK_MCP_URL ?? "https://mcp.slack.com/mcp",
    webApi: {
      url: "https://slack.com/api/",
      tools: webTools,
      downloadHosts: ["files.slack.com", "slack-files.com"],
    },
  }),
});
