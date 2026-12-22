import { expect, test } from "bun:test";
import { isRecord } from "@mcp-cli/core";
import { runService } from "@mcp-cli/runtime";
import type { RuntimeDependencies } from "@mcp-cli/runtime";
import { recordingPorts } from "@mcp-cli/runtime/testing";
import slack from "../src";
import { normalizeArgv } from "../src/web-argv";
import { webExtensions } from "../src/web";

const C = "C0123456789";
const U = "U0123456789";
const TS = "1700000000.123456";
const url = `https://test.slack.com/archives/${C}/p1700000000123456`;

const run = async (args: string[]) => {
  const recorded = recordingPorts();
  const session = await recorded.ports.open();
  const ports: RuntimeDependencies = {
    ...recorded.ports,
    open: async () => ({
      ...session,
      callTool: async (name, input) => {
        await session.callTool(name, input);
        const structuredContent = {
          ok: true,
          channels: [],
          messages: name === "web.search.messages" ? { matches: [] } : [{ ts: TS, text: "hi" }],
        };
        return { content: [], structuredContent };
      },
    }),
  };
  await runService(slack, { version: 2, service: "slack", tools: [] }, [...args, "--json"], ports);
  const result: unknown = JSON.parse(recorded.output.join("\n"));
  const data =
    isRecord(result) && isRecord(result.structuredContent) ? result.structuredContent : {};
  return { calls: recorded.calls, data };
};

const pairs: Array<[singular: string[], plural: string[]]> = [
  [
    ["channel", "info", "--channel-id", C],
    ["channels", "info", "--channel", C],
  ],
  [
    ["channel", "search", "gen"],
    ["channels", "search", "gen"],
  ],
  [
    ["message", "search", "hi", "--channel", C],
    ["messages", "search", "hi", "--channel", C],
  ],
  [
    ["message", "context", url],
    ["messages", "context", url],
  ],
  [
    ["message", "update", url, "new"],
    ["messages", "update", url, "new"],
  ],
  [
    [
      "message",
      "update",
      "--channel-id",
      C,
      "--message-ts",
      TS,
      "--message",
      "**new**",
      "--blocks",
    ],
    ["messages", "update", "--channel", C, "--ts", TS, "--text", "**new**", "--blocks"],
  ],
  [
    ["message", "delete", "--input", JSON.stringify({ channel_id: C, message_ts: TS })],
    ["messages", "delete", C, TS],
  ],
  [
    ["message", "reply", url, "--message", "yes"],
    ["messages", "reply", url, "yes"],
  ],
  [
    ["message", "post-ephemeral", C, U, "--message", "psst", "--thread-ts", TS],
    ["messages", "post-ephemeral", C, U, "psst", "--thread-ts", TS],
  ],
  [
    ["reaction", "remove", url, ":eyes:"],
    ["reactions", "remove", url, ":eyes:"],
  ],
];
for (const [singular, plural] of pairs)
  test(`${singular.slice(0, 2).join(" ")} matches ${plural.slice(0, 2).join(" ")}: ${singular.slice(2).join(" ")}`, async () => {
    const actual = await run(singular);
    expect(actual.calls.length).toBeGreaterThan(0);
    const expected = await run(plural);
    if (isRecord(expected.data.messages)) delete expected.data.messages.matches;
    expect(actual).toEqual(expected);
  });

test("message unreads limits retrieval to --channel-id", () => {
  const unreads = webExtensions.commands.find((item) => item.path.join(" ") === "message unreads");
  expect(Object.keys(unreads?.inputSchema.properties ?? {})).toContain("channel_id");
});

test("missing arguments name the canonical field", async () => {
  await expect(run(["message", "delete"])).rejects.toThrow("Missing argument: channel_id");
});

test("plural commands are hidden and every replacement they name is visible", () => {
  const { commands } = webExtensions;
  const hidden = commands.filter((item) => item.hidden);
  expect([...new Set(hidden.map((item) => item.path[0]))].sort()).toEqual([
    "channels",
    "messages",
    "reactions",
  ]);
  const visible = (slack.extensions?.commands ?? [])
    .filter((item) => !item.hidden)
    .map((item) => item.path.join(" "));
  for (const item of hidden) {
    const named = /^Replaced by: slack ([a-z -]+?)(?: --web)?\.$/m.exec(item.details ?? "")?.[1];
    expect(visible).toContain(named ?? "");
  }
});

test("message send gains only the implied --blocks value", () => {
  const send = ["--xoxb", "message", "send", "--channel-id", C, "--reply-broadcast"];
  expect(normalizeArgv([...send, "--blocks", "--web"])).toEqual([
    ...send,
    "--blocks",
    "true",
    "--web",
  ]);
  expect(normalizeArgv([...send, "--blocks", "[]"])).toEqual([...send, "--blocks", "[]"]);
});
