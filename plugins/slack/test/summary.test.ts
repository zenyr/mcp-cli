import { expect, test } from "bun:test";
import { runService } from "@mcp-cli/runtime";
import { recordingPorts } from "@mcp-cli/runtime/testing";
import slack from "../src";
import { manifest } from "../src/generated";

const C = "C0123456789";
const base = { user: "U0123456789", ts: "1700000000.123456" };
const section = (text: string) => ({ type: "section", text: { type: "mrkdwn", text } });
const read = async (message: Record<string, unknown>, json = false): Promise<string> => {
  const f = recordingPorts();
  const session = await f.ports.open();
  await runService(
    slack,
    manifest,
    ["channel", "read", "--channel-id", C, ...(json ? ["--json"] : [])],
    {
      ...f.ports,
      open: async () => ({
        ...session,
        callTool: async () => ({
          content: [],
          structuredContent: { ok: true, messages: [{ ...base, ...message }] },
        }),
      }),
    },
  );
  return f.output.join("\n");
};

test("content condenses messages and only structuredContent keeps raw fields", async () => {
  const message = {
    text: "hello",
    client_msg_id: "raw-only",
    blocks: [{ type: "rich_text", elements: [{ type: "text", text: "a longer rich copy" }] }],
    reply_count: 2,
    files: [{ id: "F1", name: "a.png", mimetype: "image/png", url_private: "raw-only" }],
    attachments: [{ title: "Linked page", image_url: "raw-only" }],
    reactions: [{ name: "eyes", count: 3, users: ["raw-only"] }],
  };
  const summary = await read(message);
  for (const part of [base.ts, base.user, "text: hello", "reply_count: 2", "F1 a.png image/png"])
    expect(summary).toContain(part);
  expect(summary).toContain("Linked page");
  expect(summary).toContain("eyes 3");
  expect(summary).not.toContain("raw-only");
  expect(summary).not.toContain("rich copy");
  const { content, structuredContent } = JSON.parse(await read(message, true));
  expect(JSON.stringify(content)).not.toContain("raw-only");
  expect(structuredContent.items).toMatchObject([message]);
});

test("text output keeps app content stored outside text", async () => {
  const detail = "Build 42 failed in the deploy step";
  expect(await read({ text: "Alert", blocks: [section(detail)] })).toContain(detail);
  const long = `${"x".repeat(300)} end`;
  expect(await read({ text: "", attachments: [{ blocks: [section(long)] }] })).toContain(long);
});

const lookup = async (args: string[], responses: Record<string, unknown>): Promise<string> => {
  const f = recordingPorts();
  const session = await f.ports.open();
  await runService(slack, manifest, args, {
    ...f.ports,
    open: async () => ({
      ...session,
      callTool: async (name) => ({
        content: [],
        structuredContent: { ok: true, ...Object(responses[name]) },
      }),
    }),
  });
  return f.output.join("\n");
};
const noisy = { ...base, text: "hello", client_msg_id: "raw-only" };
const url = `https://test.slack.com/archives/${C}/p1700000000123456`;

test("search keeps source and paging, lists each raw match once, and leaves the plural alias raw", async () => {
  const match = {
    ...noisy,
    username: "alice",
    channel: { id: C, name: "general", is_private: "raw-only" },
    permalink: url,
  };
  const responses = {
    "web.search.messages": { messages: { matches: [match], paging: { page: 1, pages: 3 } } },
  };
  const summary = await lookup(["message", "search", "hello"], responses);
  for (const part of [`general ${C}`, `${base.user} (alice)`, url, "next_page: 2", "partial: true"])
    expect(summary).toContain(part);
  expect(summary).not.toContain("raw-only");
  const json = await lookup(["message", "search", "hello", "--json"], responses);
  expect(json.match(/client_msg_id/g)).toHaveLength(1);
  expect(JSON.parse(json).structuredContent).toMatchObject({
    items: [match],
    messages: { paging: { pages: 3 } },
  });
  expect(await lookup(["messages", "search", "hello"], responses)).toContain("raw-only");
});

test("context, fetch and unreads summaries keep the target and range information", async () => {
  const later = { ...noisy, ts: "1700000001.000000", text: "later" };
  const history = { "web.conversations.history": { messages: [noisy, later], has_more: true } };
  const context = await lookup(["message", "context", url], history);
  expect(context.match(/\btarget: true/g)).toHaveLength(1);
  for (const part of ["later", "gap_after_target: true", "truncated_after: true"])
    expect(context).toContain(part);
  const fetched = await lookup(["message", "fetch", url], history);
  expect(fetched).toContain("text: hello");
  const unread = await lookup(["message", "unreads", "--channel-id", C], {
    ...history,
    "web.auth.test": { user_id: base.user },
    "web.conversations.info": { channel: { id: C, last_read: "1699999999.000000" } },
  });
  for (const part of ["text: hello", "last_read", "muted_filter", "partial: true"])
    expect(unread).toContain(part);
  for (const output of [context, fetched, unread]) expect(output).not.toContain("raw-only");
});
