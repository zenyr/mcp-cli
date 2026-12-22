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

test("text output condenses messages while --json keeps raw fields", async () => {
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
  expect(await read(message, true)).toContain("raw-only");
});

test("text output keeps app content stored outside text", async () => {
  const detail = "Build 42 failed in the deploy step";
  expect(await read({ text: "Alert", blocks: [section(detail)] })).toContain(detail);
  const long = `${"x".repeat(300)} end`;
  expect(await read({ text: "", attachments: [{ blocks: [section(long)] }] })).toContain(long);
});
