import { isRecord } from "@mcp-cli/core";
import { object, records, text, type Input } from "./web-common";
import { blockText } from "./web-payload";

const time = (ts: string): string => {
  const date = new Date(Number(ts) * 1000);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("sv-SE", { timeZoneName: "short" });
};
const clip = (value: string): string => (value.length > 200 ? `${value.slice(0, 200)}…` : value);

const body = (message: Input): { text: string; attached: boolean } => {
  const plain = text(message, "text");
  const blocks = records(message.blocks);
  const detail = blockText(blocks);
  // Apps often put a short notification in text and the real content in blocks.
  const authored = blocks.some((block) => block.type !== "rich_text");
  if (detail && (!plain || (authored && detail.length > plain.length)))
    return { text: detail, attached: false };
  return plain
    ? { text: plain, attached: false }
    : { text: blockText(records(message.attachments)), attached: true };
};

const summarize = (message: Input): Input => {
  const ts = text(message, "ts");
  const thread = text(message, "thread_ts");
  const content = body(message);
  const files = records(message.files).map((file) =>
    [text(file, "id"), text(file, "name") || text(file, "title"), text(file, "mimetype")]
      .filter(Boolean)
      .join(" "),
  );
  const attachments = content.attached
    ? []
    : records(message.attachments)
        .map((item) => text(item, "title") || text(item, "fallback") || blockText([item]))
        .filter(Boolean)
        .map(clip);
  const reactions = records(message.reactions).map((item) => `${text(item, "name")} ${item.count}`);
  return {
    ts,
    time: time(ts),
    user:
      text(message, "user") ||
      text(message, "username") ||
      text(object(message.bot_profile), "name") ||
      text(message, "bot_id"),
    ...(isRecord(message.edited) && { edited: true }),
    ...(thread && thread !== ts && { thread_ts: thread }),
    text: content.text,
    ...(message.reply_count !== undefined && { reply_count: message.reply_count }),
    ...(files.length && { files }),
    ...(attachments.length && { attachments }),
    ...(reactions.length && { reactions }),
  };
};

/** Condenses a normalized message listing for terminal output. */
export const summarizeMessages = ({ channel, items, next_cursor, partial }: Input): Input => ({
  channel,
  items: records(items).map(summarize),
  next_cursor,
  partial,
});
