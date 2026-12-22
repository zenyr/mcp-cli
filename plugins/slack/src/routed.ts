import {
  CallNotStartedError,
  UnknownToolError,
  UsageError,
  type ExtensionCommand,
  type ExtensionContext,
  type ToolResult,
} from "@mcp-cli/core";
import { normalizeMcp, normalizeWeb } from "./results";
import { routedPaths, routedSchema, routeSpec, type Route, type RoutedPath } from "./routes";
import { summarizeMessages } from "./summary";
import { executeWeb } from "./web";
import { channel, messageUrl, output, SlackFailure, text, type Input } from "./web-common";

const flag = (key: string): string => `--${key.replaceAll("_", "-")}`;

const isRead = (path: RoutedPath): boolean => path.endsWith(" read");

const selectRoute = (path: RoutedPath, input: Input): { route: Route; fields: Input } => {
  const { mcp, web, ...fields } = input;
  if (mcp === true && web === true) throw new UsageError("Use only one of --mcp and --web");
  if (mcp === false && web === false) throw new UsageError("Select --mcp or --web");
  const route: Route = mcp === true || web === false ? "mcp" : "web";
  for (const key of Object.keys(fields)) {
    const owner = routeSpec(path).fields[key]?.route;
    if (owner && owner !== route)
      throw new UsageError(
        owner === "web"
          ? `${flag(key)} works with --web only; remove it or --mcp`
          : `${flag(key)} requires --mcp`,
      );
  }
  return { route, fields };
};

const expandUrl = (path: RoutedPath, input: Input): Input => {
  if (!text(input, "channel_id").startsWith("https:")) return input;
  if (path === "channel read")
    throw new UsageError("channel read takes a channel; use thread read for a message URL");
  const key = path === "message send" ? "thread_ts" : "message_ts";
  if (input[key] !== undefined) throw new UsageError(`${flag(key)} conflicts with the message URL`);
  const ref = messageUrl(text(input, "channel_id"));
  return {
    ...input,
    channel_id: ref.channel,
    [key]: path.startsWith("reaction ") ? ref.ts : (ref.thread_ts ?? ref.ts),
  };
};

const requireFields = (path: RoutedPath, route: Route, input: Input): void => {
  const inPayload = (key: string): boolean =>
    route === "web" &&
    path === "message send" &&
    (input.payload !== undefined || (key === "message" && input.blocks !== undefined));
  for (const key of routeSpec(path).required)
    if (input[key] === undefined && !inPayload(key))
      throw new UsageError(`Missing argument: ${flag(key)}`);
};

const runMcp = async (
  path: RoutedPath,
  input: Input,
  context: ExtensionContext,
): Promise<ToolResult> => {
  try {
    const result = await context.callTool(routeSpec(path).tool, input);
    return result.isError ? result : normalizeMcp(path, input, result);
  } catch (error) {
    if (error instanceof CallNotStartedError && error.cause instanceof UnknownToolError)
      throw new UsageError(
        `The Slack MCP catalog has no ${routeSpec(path).tool}; add its token scope and run mcp-cli generate slack, or omit --mcp`,
        { cause: error },
      );
    throw error;
  }
};

const runWeb = async (
  path: RoutedPath,
  input: Input,
  context: ExtensionContext,
): Promise<ToolResult> => {
  const id = text(input, "channel_id");
  if (/^[UW][A-Z0-9]{8,}$/.test(id))
    throw new UsageError(
      "The Web API route does not accept a user ID; add --mcp or use the DM channel ID (D...)",
    );
  const { fields, web } = routeSpec(path);
  const request: Input = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      fields[key]?.web ?? key.replaceAll("_", "-"),
      value,
    ]),
  );
  try {
    if (id) request.channel = await channel(context, id);
    const data = await executeWeb(web, request, context);
    const normalized = normalizeWeb(path, { ...request, name: request.emoji }, data);
    const result = output(normalized);
    return context.json || !isRead(path)
      ? result
      : { ...result, content: output(summarizeMessages(normalized)).content };
  } catch (error) {
    if (error instanceof SlackFailure) return error.result;
    throw error;
  }
};

const command = (path: RoutedPath): ExtensionCommand => {
  const { tool, method, summary, examples } = routeSpec(path);
  return {
    path: path.split(" "),
    kind: "workflow",
    summary,
    details: [
      `--web (default): ${method}. --mcp: ${tool}. A failed call never switches to the other.`,
      "With --json, structuredContent has the same fields for both.",
      isRead(path) && "Without --json, --web prints a summary; --json keeps every Slack field.",
      path === "message send" &&
        "--message is Slack mrkdwn with --web and standard Markdown with --mcp.",
    ]
      .filter(Boolean)
      .join("\n"),
    examples,
    inputSchema: routedSchema(path),
    run: async (raw, context) => {
      const { route, fields } = selectRoute(path, raw);
      const input = expandUrl(path, fields);
      requireFields(path, route, input);
      if (typeof input.emoji === "string") input.emoji = input.emoji.replace(/^:|:$/g, "");
      return { result: await (route === "web" ? runWeb : runMcp)(path, input, context) };
    },
  };
};
export const routedCommands: ExtensionCommand[] = routedPaths.map(command);
