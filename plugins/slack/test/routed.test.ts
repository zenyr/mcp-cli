import { afterEach, expect, test } from "bun:test";
import { isRecord, type ToolResult } from "@mcp-cli/core";
import { runService } from "@mcp-cli/runtime";
import { recordingPorts } from "@mcp-cli/runtime/testing";
import slack from "../src";
import { manifest } from "../src/generated";

const C = "C0123456789",
  D = "D0123456789",
  U = "U0123456789",
  TS = "1700000000.123456";
const url = `https://test.slack.com/archives/${C}/p1700000000123456`;
const reply = `${url}?thread_ts=1600000000.000001&cid=${C}`;
const json = (value: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
});
const web = (data: Record<string, unknown>): ToolResult => ({
  ...json(data),
  structuredContent: { ok: true, ...data },
});
const messages = [{ ts: TS, user: U, text: "hi" }];
const responses: Record<string, ToolResult> = {
  slack_read_channel: json({
    messages: `Channel: #general (${C})\n\n=== Message from Alice (${U}) at 2026-12-21 12:45:24 KST === \nMessage TS: ${TS}\n> hi\n`,
    pagination_info: "",
  }),
  slack_read_thread: json({
    messages: `Channel: #general (${C})\n\n=== THREAD PARENT MESSAGE ===\nFrom: Alice (${U})\nTime: 2026-12-21 12:45:24 KST\nMessage TS: ${TS}\n> hi\n`,
    pagination_info: "",
  }),
  slack_send_message: json({ channel_id: C, message_ts: TS }),
  slack_add_reaction: json({ result: "ok" }),
  slack_get_reactions: json({ result: `Reactions on message:\n\n:eyes: × 1 — Alice (${U})` }),
  "web.conversations.history": web({ messages }),
  "web.conversations.replies": web({ messages }),
  "web.conversations.list": web({ channels: [{ id: C, name: "general" }] }),
  "web.chat.postMessage": web({ channel: C, ts: TS }),
  "web.reactions.add": web({}),
  "web.reactions.get": web({ message: { reactions: [{ name: "eyes", count: 1, users: [U] }] } }),
};
const run = async (args: string[], tools = manifest.tools) => {
  const f = recordingPorts();
  const session = await f.ports.open();
  const code = await runService(slack, { ...manifest, tools }, [...args, "--json"], {
    ...f.ports,
    open: async () => ({
      ...session,
      callTool: async (name, input) => {
        f.calls.push({ name, input });
        return responses[name] ?? json({});
      },
    }),
  });
  const result: unknown = JSON.parse(f.output.at(-1) ?? "{}");
  const data =
    isRecord(result) && isRecord(result.structuredContent) ? result.structuredContent : {};
  return { code, calls: f.calls, data };
};
const policies = ["SLACK_MCP_POST_CHANNEL_ALLOWLIST", "SLACK_MCP_POST_CHANNEL_DENYLIST"];
afterEach(() => {
  for (const name of policies) delete process.env[name];
});

const at = ["--channel-id", C, "--message-ts", TS];
const cases: Array<[string, string[], string, Record<string, unknown>, string, object]> = [
  [
    "channel read",
    ["--channel-id", C, "--limit", "5"],
    "slack_read_channel",
    { channel_id: C, limit: 5 },
    "web.conversations.history",
    { channel: C, limit: 5 },
  ],
  [
    "thread read",
    at,
    "slack_read_thread",
    { channel_id: C, message_ts: TS },
    "web.conversations.replies",
    { channel: C, ts: TS },
  ],
  [
    "message send",
    ["--channel-id", C, "--message", "hi", "--thread-ts", TS],
    "slack_send_message",
    { channel_id: C, message: "hi", thread_ts: TS },
    "web.chat.postMessage",
    { channel: C, text: "hi", thread_ts: TS },
  ],
  [
    "reaction add",
    [...at, "--emoji", ":eyes:"],
    "slack_add_reaction",
    { channel_id: C, message_ts: TS, emoji: "eyes" },
    "web.reactions.add",
    { channel: C, timestamp: TS, name: "eyes" },
  ],
  [
    "reaction list",
    at,
    "slack_get_reactions",
    { channel_id: C, message_ts: TS },
    "web.reactions.get",
    { channel: C, timestamp: TS },
  ],
];
for (const [path, args, tool, input, method, request] of cases)
  test(`${path} serves both backends with one result shape`, async () => {
    const words = path.split(" ");
    const viaMcp = await run([...words, "--mcp", ...args]);
    expect(viaMcp.calls).toEqual([{ name: tool, input }]);
    const viaWeb = await run([...words, ...args]);
    expect((await run([...words, "--web", ...args])).calls).toEqual(viaWeb.calls);
    expect(viaWeb.calls).toHaveLength(1);
    expect(viaWeb.calls[0]).toMatchObject({ name: method, input: request });
    expect(viaMcp.data).toMatchObject({ ok: true, via: "mcp", channel: C });
    expect(viaWeb.data).toMatchObject({ ok: true, via: "web", channel: C });
    expect(viaMcp.data).not.toHaveProperty("normalized");
    for (const [key, value] of Object.entries(viaMcp.data)) {
      if (key === "via") continue;
      if (key === "items")
        expect(viaWeb.data.items).toMatchObject([{ ts: TS, user: U, text: "hi" }]);
      else expect(viaWeb.data[key]).toEqual(value);
    }
  });

test("a message URL targets the same message on both backends", async () => {
  for (const [path, tool, key, value] of [
    ["thread read", "slack_read_thread", "message_ts", "1600000000.000001"],
    ["reaction list", "slack_get_reactions", "message_ts", TS],
    ["message send --message hi", "slack_send_message", "thread_ts", "1600000000.000001"],
  ] as const) {
    const args = [...path.split(" "), "--channel-id", reply];
    expect((await run([...args, "--mcp"])).calls).toMatchObject([
      { name: tool, input: { channel_id: C, [key]: value } },
    ]);
    const { input } = (await run(args)).calls[0] ?? { input: {} };
    expect(Object.values(input)).toContain(value);
  }
});

test("invalid route and option combinations stop before any call", async () => {
  const send = ["message", "send", "--channel-id", C];
  for (const [args, reason] of [
    [[...send, "--message", "hi", "--mcp", "--web"], "only one of --mcp and --web"],
    [[...send, "--message", "hi", "--mcp", "--dry-run"], "--dry-run works with --web only"],
    [[...send, "--mcp", "--blocks", "[]"], "--blocks works with --web only"],
    [[...send, "--message", "hi", "--draft-id", "D1"], "--draft-id requires --mcp"],
    [send, "Missing argument: --message"],
    [[...send, "--mcp"], "Missing argument: --message"],
    [["thread", "read", "--channel-id", C], "Missing argument: --message-ts"],
    [["channel", "read", "--channel-id", U], "does not accept a user ID"],
    [
      ["reaction", "list", "--channel-id", url, "--message-ts", TS],
      "conflicts with the message URL",
    ],
  ] as const) {
    let calls = 0;
    const attempt = run([...args]).then((result) => {
      calls = result.calls.length;
    });
    await expect(attempt).rejects.toThrow(reason);
    expect(calls).toBe(0);
  }
});

test("the default route resolves channel names and accepts a payload without other fields", async () => {
  const named = await run(["channel", "read", "--channel-id", "#general"]);
  expect(named.data.channel).toBe(C);
  const payload = JSON.stringify({ channel: C, text: "hi" });
  const dry = await run(["message", "send", "--payload", payload, "--dry-run"]);
  expect(dry.calls).toHaveLength(0);
  expect(dry.data).toMatchObject({
    dry_run: true,
    via: "web",
    payload: { channel: C, text: "hi" },
  });
});

test("a missing MCP tool points to the default route, which still works", async () => {
  const args = ["channel", "read", "--channel-id", C];
  await expect(run([...args, "--mcp"], [])).rejects.toThrow("or omit --mcp");
  expect((await run(args, [])).code).toBe(0);
});

test("the post policy covers MCP sends, schedules and direct tool calls", async () => {
  process.env.SLACK_MCP_POST_CHANNEL_DENYLIST = C;
  const message = ["--message", "hi"];
  for (const args of [
    ["message", "send", "--channel-id", C, ...message],
    ["message", "send", "--mcp", "--channel-id", C, ...message],
    ["message", "schedule", "--channel-id", C, ...message, "--post-at", "1900000000"],
    ["call", "slack_send_message", "--channel-id", C, ...message],
  ])
    await expect(run(args)).rejects.toThrow("blocked by the Slack post policy");
  const direct = ["message", "send", "--mcp", "--channel-id", U, ...message];
  expect((await run(direct)).calls).toHaveLength(1);
  process.env.SLACK_MCP_POST_CHANNEL_DENYLIST = `${C},${D}`;
  await expect(run(direct)).rejects.toThrow("use its channel ID");
});
