import type { JsonSchema } from "@mcp-cli/core";

export type Route = "mcp" | "web";
type Field = { type: string | string[]; description: string; route?: Route; web?: string };
type RouteSpec = {
  /** MCP tool behind `--mcp`. */
  tool: string;
  /** Web API method behind `--web`, shown in help. */
  method: string;
  /** Web command that implements `--web`. */
  web: string;
  summary: string;
  required: string[];
  fields: Record<string, Field>;
  examples: string[];
};

const field = (type: Field["type"], description: string, web?: string): Field => ({
  type,
  description,
  ...(web && { web }),
});
const only = (route: Route, type: Field["type"], description: string): Field => ({
  type,
  description,
  route,
});
const channel = field(
  "string",
  "Channel or DM ID; --mcp also takes a user ID, --web a channel name",
  "channel",
);
const messageChannel = field(
  "string",
  "Channel or DM ID, or a Slack message URL that also sets the timestamp; --mcp also takes a user ID, --web a channel name",
  "channel",
);
const messageTs = field(
  "string",
  "Message timestamp such as 1234567890.123456; required unless channel_id is a message URL",
  "ts",
);
const history: Record<string, Field> = {
  limit: field("integer", "Maximum messages to return; default 100"),
  cursor: field("string", "next_cursor from an earlier result of the same backend"),
  oldest: field("string", "Start of the time range (Slack timestamp)"),
  latest: field("string", "End of the time range (Slack timestamp)"),
  inclusive: only("web", "boolean", "Include messages at oldest and latest"),
  response_format: only("mcp", "string", "detailed (default) or concise"),
};

export const routes = {
  "channel read": {
    tool: "slack_read_channel",
    method: "conversations.history",
    web: "messages history",
    summary: "Read channel or DM history, newest first",
    required: ["channel_id"],
    fields: { channel_id: channel, ...history },
    examples: [
      "slack channel read --channel-id C0123456789 --limit 20",
      "slack channel read --web --channel-id C0123456789 --limit 20",
    ],
  },
  "thread read": {
    tool: "slack_read_thread",
    method: "conversations.replies",
    web: "messages replies",
    summary: "Read a thread's parent message and replies",
    required: ["channel_id", "message_ts"],
    fields: { channel_id: messageChannel, message_ts: messageTs, ...history },
    examples: ["slack thread read --channel-id C0123456789 --message-ts 1234567890.123456"],
  },
  "message send": {
    tool: "slack_send_message",
    method: "chat.postMessage",
    web: "messages post",
    summary: "Send a message to a channel, a user or a thread",
    required: ["channel_id", "message"],
    fields: {
      channel_id: {
        ...messageChannel,
        description:
          "Channel or DM ID, or a Slack message URL to reply in its thread; --mcp also takes a user ID, --web a channel name",
      },
      message: field(
        "string",
        "Message text: standard Markdown with --mcp, Slack mrkdwn with --web",
        "text",
      ),
      thread_ts: field("string", "Parent message timestamp; sends a thread reply"),
      reply_broadcast: field("boolean", "Also show the thread reply in the channel"),
      draft_id: only("mcp", "string", "Draft to delete after sending"),
      unfurl_app_links: only("mcp", "boolean", "Preview links from installed apps"),
      blocks: only("web", ["string", "array"], "Block Kit JSON, - for stdin, or true to convert"),
      attachments: only("web", ["string", "array"], "Attachment JSON"),
      payload: only("web", ["string", "object"], "chat.postMessage request: JSON, - or @file"),
      dry_run: only("web", "boolean", "Validate and print the request without sending"),
      payload_out: only("web", "string", "New file for the dry-run request"),
      unfurl_links: only("web", "boolean", "Preview text links"),
      unfurl_media: only("web", "boolean", "Preview media links"),
    },
    examples: [
      'slack message send --channel-id C0123456789 --message "Deploy finished"',
      'slack message send --channel-id C0123456789 --thread-ts 1234567890.123456 --message "Done"',
      "slack message send --web --payload @request.json --dry-run",
    ],
  },
  "reaction add": {
    tool: "slack_add_reaction",
    method: "reactions.add",
    web: "reactions add",
    summary: "Add an emoji reaction to a message",
    required: ["channel_id", "message_ts", "emoji"],
    fields: {
      channel_id: messageChannel,
      message_ts: messageTs,
      emoji: field("string", "Emoji name such as eyes"),
    },
    examples: [
      "slack reaction add --channel-id C0123456789 --message-ts 1234567890.123456 --emoji eyes",
    ],
  },
  "reaction list": {
    tool: "slack_get_reactions",
    method: "reactions.get",
    web: "reactions list",
    summary: "List reactions on a message",
    required: ["channel_id", "message_ts"],
    fields: { channel_id: messageChannel, message_ts: messageTs },
    examples: ["slack reaction list --channel-id C0123456789 --message-ts 1234567890.123456"],
  },
} satisfies Record<string, RouteSpec>;

/** Commands that both the Slack MCP server and the Web API can serve. */
export type RoutedPath = keyof typeof routes;
export const routedPaths: RoutedPath[] = [
  "channel read",
  "thread read",
  "message send",
  "reaction add",
  "reaction list",
];
export const routeSpec = (path: RoutedPath): RouteSpec => routes[path];

export const routedSchema = (path: RoutedPath): JsonSchema => ({
  type: "object",
  additionalProperties: false,
  properties: {
    mcp: { type: "boolean", description: "Use the Slack MCP server (default)" },
    web: { type: "boolean", description: "Use the Slack Web API" },
    ...Object.fromEntries(
      Object.entries(routeSpec(path).fields).map(([key, { type, description, route }]) => [
        key,
        {
          type,
          description: route ? `[--${route} only] ${description}` : description,
          ...(type === "integer" && { minimum: 1, maximum: 10000 }),
        },
      ]),
    ),
  },
});
