import { isRecord, type ToolResult } from "@mcp-cli/core";
import type { RoutedPath } from "./routes";
import { object, records, text, type Input } from "./web-common";

const TS = /^\d{10,}\.\d{6}$/;
const CHANNEL = /^[CGD][A-Z0-9]{8,}$/;
const PERMALINK =
  /https:\/\/[\w.-]+\.slack\.com\/archives\/([CGD][A-Z0-9]{8,})\/p(\d{10,})(\d{6})(?:\?[^\s"'`<>|)\\]*)?/g;

type Message = { ts: string; user?: string; user_name: string; lines: string[] };

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

const author = (label: string): Pick<Message, "user" | "user_name"> => {
  const match = /^(.*?)\s*\(([A-Z][A-Z0-9]{6,})\)$/.exec(label.trim());
  return match ? { user: match[2], user_name: match[1] ?? "" } : { user_name: label.trim() };
};

const readMessages = (path: "channel read" | "thread read", input: Input, body: Input) => {
  if (typeof body.messages !== "string") return undefined;
  const header =
    path === "channel read"
      ? /^=== Message from (.*) at \d{4}-\d{2}-\d{2} .*===\s*$/
      : /^From: (.*)$/;
  const messages: Message[] = [];
  let channel = "";
  let hasParent = false;
  for (const line of body.messages.split("\n")) {
    const current = messages.at(-1);
    // Slack quotes every body line, so a quoted header is message text.
    if (current && line.startsWith(">")) {
      current.lines.push(line.replace(/^> ?/, ""));
      continue;
    }
    const started = header.exec(line);
    if (started) {
      messages.push({ ts: "", ...author(started[1] ?? ""), lines: [] });
      continue;
    }
    if (current && !current.ts && line.startsWith("Message TS: ")) {
      current.ts = line.slice("Message TS: ".length).trim();
      continue;
    }
    if (!current && line.startsWith("Channel: ")) {
      channel = /\(([CGD][A-Z0-9]{8,})\)\s*$/.exec(line)?.[1] ?? "";
      continue;
    }
    if (line.startsWith("=== THREAD PARENT MESSAGE")) {
      hasParent = true;
      continue;
    }
    if (
      !line.trim() ||
      /^(=== THREAD REPLIES|--- Reply \d|Participants: |Time: |No messages\b)/.test(line)
    )
      continue;
    if (!current?.ts) return undefined;
    current.lines.push(line);
  }
  if (messages.some((message) => !TS.test(message.ts))) return undefined;
  if (!messages.length && !channel && !/^No messages\b/m.test(body.messages)) return undefined;
  const cursor = /cursor:?\s*`([^`]+)`/i.exec(text(body, "pagination_info"))?.[1] ?? null;
  return {
    channel: channel || text(input, "channel_id"),
    ...(path === "thread read" && {
      ts: (hasParent && messages[0]?.ts) || text(input, "message_ts"),
    }),
    items: messages.map(({ lines, ...message }) => ({ ...message, text: lines.join("\n") })),
    next_cursor: cursor,
    partial: cursor !== null,
  };
};

const readReactions = (input: Input, body: Input) => {
  if (typeof body.result !== "string") return undefined;
  const lines = body.result.split("\n").filter((line) => line.startsWith(":"));
  if (!lines.length && !/^No reactions\b/m.test(body.result)) return undefined;
  const reactions = [];
  for (const line of lines) {
    const match = /^:(.+): [×x] (\d+)(?: — (.*))?$/.exec(line.trim());
    if (!match) return undefined;
    reactions.push({
      name: match[1],
      count: Number(match[2]),
      users: [...(match[3] ?? "").matchAll(/\(([UWB][A-Z0-9]{6,})\)(?=,|\s|$)/g)].map(
        (user) => user[1],
      ),
    });
  }
  return { channel: text(input, "channel_id"), ts: text(input, "message_ts"), reactions };
};

const findString = (value: unknown, keys: string[], pattern: RegExp): string | undefined => {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findString(item, keys, pattern);
      if (found) return found;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  for (const key of keys) {
    const item = value[key];
    if (typeof item === "string" && pattern.test(item)) return item;
  }
  return findString(Object.values(value), keys, pattern);
};

const sentMessage = (input: Input, raw: string, body: unknown) => {
  const requested = text(input, "channel_id");
  const named = findString(
    body,
    ["message_link", "permalink", "link", "message_url", "url"],
    /^https:\/\/[^/]+\.slack\.com\/archives\//,
  );
  const links = [...(named ?? raw).matchAll(PERMALINK)];
  // Several links mean the reply echoes message text, so none is trusted.
  const only = new Set(links.map((link) => link[0])).size === 1 ? links[0] : undefined;
  const link = only && (!CHANNEL.test(requested) || only[1] === requested) ? only : undefined;
  const ts =
    findString(body, ["message_ts", "ts"], TS) ?? (link ? `${link[2]}.${link[3]}` : undefined);
  if (!ts) return undefined;
  return {
    channel: findString(body, ["channel_id", "channel"], CHANNEL) ?? link?.[1] ?? requested,
    ts,
    ...(link && { link: link[0] }),
  };
};

const parseMcp = (path: RoutedPath, input: Input, raw: string): Input | undefined => {
  const body = parseJson(raw);
  switch (path) {
    case "channel read":
    case "thread read":
      return readMessages(path, input, object(body));
    case "reaction list":
      return readReactions(input, object(body));
    case "message send":
      return sentMessage(input, raw, body);
    case "reaction add":
      return {
        channel: text(input, "channel_id"),
        ts: text(input, "message_ts"),
        name: text(input, "emoji").replace(/^:|:$/g, ""),
      };
  }
};

/** Adds the shared result shape next to the untouched MCP content. */
export const normalizeMcp = (path: RoutedPath, input: Input, result: ToolResult): ToolResult => {
  if (result.isError) return result;
  const raw = result.content
    .map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : ""))
    .join("\n");
  const parsed = parseMcp(path, input, raw);
  return {
    ...result,
    structuredContent: {
      ok: true,
      via: "mcp",
      ...(parsed ?? { normalized: false, raw }),
    },
  };
};

/** Converts a Web API command result to the shared result shape. */
export const normalizeWeb = (path: RoutedPath, input: Input, data: Input): Input => {
  if (data.dry_run === true) return { ...data, via: "web" };
  const base = { ok: true, via: "web", channel: text(data, "channel") || text(input, "channel") };
  const ts = text(input, "ts");
  switch (path) {
    case "channel read":
      return { ...data, ...base };
    case "thread read":
      return { ...data, ...base, ts: text(input, "thread_ts") || ts };
    case "message send":
      return { ...base, ts: text(data, "ts") };
    case "reaction add":
      return { ...base, ts, name: text(input, "name") };
    case "reaction list":
      return {
        ...base,
        ts,
        reactions: records(object(data.message).reactions).map(({ name, count, users }) => ({
          name,
          count,
          users: Array.isArray(users) ? users : [],
        })),
      };
  }
};
