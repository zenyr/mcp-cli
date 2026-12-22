import type { Input } from "./web-common";
import { specs, type WebSpec } from "./web-specs";

/** Plural paths whose singular form also has an MCP route, so another module defines it. */
const routed: Record<string, string> = {
  "messages history": "channel read --web",
  "messages replies": "thread read --web",
  "messages post": "message send --web",
  "reactions add": "reaction add --web",
  "reactions list": "reaction list --web",
};
const nouns: Record<string, string> = {
  channels: "channel",
  messages: "message",
  reactions: "reaction",
};
const canonical: Record<string, string> = {
  channel: "channel_id",
  ts: "message_ts",
  text: "message",
};

const singularPath = (path: string): string | undefined => {
  const [noun = "", ...rest] = path.split(" ");
  return nouns[noun] && [nouns[noun], ...rest].join(" ");
};
/** Visible command that supersedes a hidden plural path. */
export const replacement = (path: string): string | undefined => routed[path] ?? singularPath(path);

const rename = (field: string): string =>
  field.replace(/^[a-z]+(?=$|[?:])/, (name) => canonical[name] ?? name);
// Search's channel option is an `in:` filter rather than a target.
const renameOptions = (entry: WebSpec): string =>
  entry.path === "messages search" ? entry.options : entry.options.split(" ").map(rename).join(" ");

export const singularSpecs: WebSpec[] = specs.flatMap((entry) => {
  const path = singularPath(entry.path);
  return path === undefined || routed[entry.path]
    ? []
    : [
        {
          ...entry,
          path,
          legacy: entry.path,
          args: entry.args.map(rename),
          options: renameOptions(entry),
        },
      ];
});
export const allSpecs: WebSpec[] = [...specs, ...singularSpecs];

const legacyNames = Object.fromEntries(
  Object.entries(canonical).map(([legacy, name]) => [name, legacy]),
);
export const legacyInput = (input: Input): Input =>
  Object.fromEntries(Object.entries(input).map(([key, value]) => [legacyNames[key] ?? key, value]));
