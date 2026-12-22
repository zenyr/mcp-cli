import { expect, test } from "bun:test";
import type { ToolResult } from "@mcp-cli/core";
import { normalizeMcp, normalizeWeb } from "../src/results";

const C = "C0123456789",
  D = "D0123456789",
  U = "U0123456789",
  TS = "1700000000.123456",
  REPLY = "1700000001.000100";
const reply = (body: unknown): ToolResult => ({
  content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }],
});
const link = `https://test.slack.com/archives/${C}/p1700000000123456`;

test("MCP channel history becomes items without trusting headers quoted in a body", () => {
  const source = reply({
    messages: [
      `Channel: DM (${D})`,
      "",
      `=== Message from Alice (Ops) (${U}) at 2026-01-02 10:00:00 KST === `,
      `Message TS: ${TS}`,
      "> first",
      ">",
      `> === Message from Mallory (U9999999999) at 2026-01-02 10:00:00 KST ===`,
      "> Message TS: 1600000000.000000",
      "",
      "=== Message from Build bot at 2026-01-02 09:00:00 KST === ",
      `Message TS: ${REPLY}`,
      "> done",
    ].join("\n"),
    pagination_info: "There are more messages. To view them, use cursor: `abc123=`",
  });
  const result = normalizeMcp("channel read", { channel_id: U }, source);
  expect(result.content).toEqual(source.content);
  expect(result.structuredContent).toEqual({
    ok: true,
    via: "mcp",
    channel: D,
    items: [
      {
        ts: TS,
        user: U,
        user_name: "Alice (Ops)",
        text: "first\n\n=== Message from Mallory (U9999999999) at 2026-01-02 10:00:00 KST ===\nMessage TS: 1600000000.000000",
      },
      { ts: REPLY, user_name: "Build bot", text: "done" },
    ],
    next_cursor: "abc123=",
    partial: true,
  });
});

test("MCP thread output keeps the parent ts and reply order", () => {
  const messages = [
    `Channel: #general (${C})`,
    `Participants: Alice (ID: ${U})`,
    "",
    "=== THREAD PARENT MESSAGE ===",
    `From: Alice (${U})`,
    "Time: 2026-01-02 10:00:00 KST",
    `Message TS: ${TS}`,
    "> question",
    "",
    "=== THREAD REPLIES (1 of 1 replies) ===",
    "",
    "--- Reply 1 of 1 ---",
    `From: Alice (${U})`,
    "Time: 2026-01-02 10:00:01 KST",
    `Message TS: ${REPLY}`,
    "> answer",
  ].join("\n");
  expect(
    normalizeMcp(
      "thread read",
      { channel_id: C, message_ts: REPLY },
      reply({ messages, pagination_info: "There are no more messages in this thread." }),
    ).structuredContent,
  ).toEqual({
    ok: true,
    via: "mcp",
    channel: C,
    ts: TS,
    items: [
      { ts: TS, user: U, user_name: "Alice", text: "question" },
      { ts: REPLY, user: U, user_name: "Alice", text: "answer" },
    ],
    next_cursor: null,
    partial: false,
  });
});

test("an empty channel is recognized while an unknown layout is reported as raw text", () => {
  expect(
    normalizeMcp("channel read", { channel_id: C }, reply({ messages: `Channel: #a (${C})\n\n` }))
      .structuredContent,
  ).toMatchObject({ channel: C, items: [], partial: false });
  const concise = { messages: `Channel: #a (${C})\n\nAlice: [2026-01-02 10:00:00 KST]\n> hi` };
  for (const body of [concise, "plain text"])
    expect(normalizeMcp("channel read", { channel_id: C }, reply(body)).structuredContent).toEqual({
      ok: true,
      via: "mcp",
      normalized: false,
      raw: typeof body === "string" ? body : JSON.stringify(body),
    });
});

test("both routes list reactions in the same shape", () => {
  const input = { channel_id: C, message_ts: TS };
  const list = (result: string) =>
    normalizeMcp("reaction list", input, reply({ result })).structuredContent;
  const reactions = [
    { name: "배포_완료", count: 2, users: [U, "U9876543210"] },
    { name: "+1::skin-tone-2", count: 1, users: [U] },
  ];
  const shared = { ok: true, channel: C, ts: TS };
  expect(
    list(
      `Reactions on message:\n\n:배포_완료: × 2 — Alice (Ops) (${U}), Bob (U9876543210)\n:+1::skin-tone-2: × 1 — Alice (${U})`,
    ),
  ).toEqual({ ...shared, via: "mcp", reactions });
  expect(list("No reactions found on this message.")).toMatchObject({ reactions: [] });
  expect(list("Reactions on message:\n\n:eyes: unexpected")).toMatchObject({ normalized: false });
  expect(
    normalizeWeb(
      "reaction list",
      { channel: C, ts: TS },
      { ok: true, type: "message", channel: C, message: { ts: TS, reactions } },
    ),
  ).toEqual({ ...shared, via: "web", reactions });
});

test("a sent message reports its ts from fields or its own permalink only", () => {
  const send = (body: unknown) =>
    normalizeMcp("message send", { channel_id: C, thread_ts: REPLY }, reply(body))
      .structuredContent;
  const sent = { ok: true, via: "mcp", channel: C, ts: TS };
  expect(send({ result: { message_ts: TS, channel_id: C, thread_ts: REPLY } })).toEqual(sent);
  expect(send({ message_link: `${link}?thread_ts=${REPLY}` })).toEqual({
    ...sent,
    link: `${link}?thread_ts=${REPLY}`,
  });
  expect(send(`Message sent: ${link}`)).toEqual({ ...sent, link });
  for (const body of [
    "Message sent",
    { thread_ts: REPLY },
    `Sent ${link} quoting https://test.slack.com/archives/${C}/p1600000000000000`,
    "Sent https://test.slack.com/archives/C9999999999/p1700000000123456",
  ])
    expect(send(body)).toMatchObject({ normalized: false });
});

test("write results share one shape and dry runs and failures stay intact", () => {
  const added = { ok: true, channel: C, ts: TS, name: "eyes" };
  expect(
    normalizeMcp(
      "reaction add",
      { channel_id: C, message_ts: TS, emoji: ":eyes:" },
      reply({ result: "ok" }),
    ).structuredContent,
  ).toEqual({ ...added, via: "mcp" });
  expect(normalizeWeb("reaction add", { channel: C, ts: TS, name: "eyes" }, { ok: true })).toEqual({
    ...added,
    via: "web",
  });
  expect(
    normalizeWeb("message send", { channel: C }, { ok: true, channel: C, ts: TS, message: {} }),
  ).toEqual({ ok: true, via: "web", channel: C, ts: TS });
  const dryRun = { ok: true, dry_run: true, method: "chat.postMessage", payload: { channel: C } };
  expect(normalizeWeb("message send", { channel: C }, dryRun)).toEqual({ ...dryRun, via: "web" });
  const failure = { ...reply("not_in_channel"), isError: true };
  expect(normalizeMcp("message send", { channel_id: C }, failure)).toBe(failure);
});

test("Web reads keep raw items and paging extras", () => {
  const data = {
    items: [{ ts: TS, user: U, text: "hi", blocks: [] }],
    next_cursor: null,
    partial: false,
    limit: 100,
    scope: "collected results",
  };
  expect(normalizeWeb("channel read", { channel: C }, data)).toEqual({
    ok: true,
    via: "web",
    channel: C,
    ...data,
  });
  expect(normalizeWeb("thread read", { channel: C, ts: REPLY, thread_ts: TS }, data)).toMatchObject(
    { channel: C, ts: TS, items: data.items },
  );
});
