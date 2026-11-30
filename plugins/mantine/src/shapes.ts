import { isRecord, isStringArray, type ToolResult } from "@mcp-cli/core";

export type Item = {
  id: string;
  name: string;
  kind: string;
  package?: string;
  docsUrl?: string;
  description?: string;
  category?: string;
};
export type SearchHit = Item & { section?: string; heading?: string; snippet?: string };
export type Prop = {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: string;
  description: string;
  source?: string;
};
export type Doc =
  | {
      mode: "outline";
      item: Item;
      intro: string;
      sections: Array<{ slug: string; heading: string }>;
    }
  | { mode: "section"; item: Item; heading: string; markdown: string }
  | { mode: "full"; item: Item; markdown: string }
  | { mode: "section-not-found"; item: Item; availableSections: string[] };
export type Props =
  | { kind: "props"; item: Item; props: Prop[] }
  | { kind: "signature"; item: Item; signature: string; exportedTypeNames: string[] }
  | { kind: "sections"; item: Item; suggestedSection?: string; availableSections: string[] };

/** An upstream response that no decoder accepts, named by tool and field path. */
export class ShapeError extends Error {
  override name = "ShapeError";
}

type Reader = { at: string; value: Record<string, unknown> };

const fail = (at: string, expected: string): never => {
  throw new ShapeError(`${at}: expected ${expected}`);
};
const record = (value: unknown, at: string): Reader =>
  isRecord(value) ? { at, value } : fail(at, "an object");
const text = ({ at, value }: Reader, key: string): string => {
  const entry = value[key];
  return typeof entry === "string" ? entry : fail(`${at}.${key}`, "a string");
};
const optionalText = ({ at, value }: Reader, key: string): string | undefined => {
  const entry = value[key];
  return entry === undefined || entry === null || typeof entry === "string"
    ? (entry ?? undefined)
    : fail(`${at}.${key}`, "a string");
};
const strings = ({ at, value }: Reader, key: string): string[] => {
  const entry = value[key] ?? [];
  return isStringArray(entry) ? entry : fail(`${at}.${key}`, "a string array");
};
const list = ({ at, value }: Reader, key: string): unknown[] => {
  const entry = value[key];
  return Array.isArray(entry) ? entry : fail(`${at}.${key}`, "an array");
};

/** Parses the JSON text block every upstream tool returns. */
export const payload = (result: ToolResult, tool: string): unknown => {
  const block = result.content[0];
  if (result.content.length !== 1 || block?.type !== "text" || typeof block.text !== "string")
    return fail(tool, "one text block");
  try {
    return JSON.parse(block.text);
  } catch {
    return fail(tool, "JSON text");
  }
};

const item = (value: unknown, at: string): Item => {
  const reader = record(value, at);
  return {
    id: text(reader, "id"),
    name: text(reader, "name"),
    kind: text(reader, "kind"),
    package: optionalText(reader, "package"),
    docsUrl: optionalText(reader, "docsUrl"),
    description: optionalText(reader, "description"),
    category: optionalText(reader, "category"),
  };
};

export const decodeHits = (value: unknown, at = "search_docs"): SearchHit[] =>
  Array.isArray(value)
    ? value.map((entry, index) => {
        const reader = record(entry, `${at}[${index}]`);
        return {
          ...item(entry, reader.at),
          section: optionalText(reader, "section"),
          heading: optionalText(reader, "heading"),
          snippet: optionalText(reader, "snippet"),
        };
      })
    : fail(at, "an array");

export const decodeItems = (value: unknown, at = "list_items"): Item[] =>
  Array.isArray(value)
    ? value.map((entry, index) => item(entry, `${at}[${index}]`))
    : fail(at, "an array");

export const decodeDoc = (value: unknown, at = "get_item_doc"): Doc => {
  const reader = record(value, at);
  const owner = item(reader.value.item, `${at}.item`);
  const mode = text(reader, "mode");
  if (mode === "outline")
    return {
      mode,
      item: owner,
      intro: text(reader, "intro"),
      sections: list(reader, "sections").map((entry, index) => {
        const section = record(entry, `${at}.sections[${index}]`);
        return { slug: text(section, "slug"), heading: text(section, "heading") };
      }),
    };
  if (mode === "section")
    return {
      mode,
      item: owner,
      heading: text(reader, "heading"),
      markdown: text(reader, "markdown"),
    };
  if (mode === "full") return { mode, item: owner, markdown: text(reader, "markdown") };
  if (mode === "section-not-found")
    return { mode, item: owner, availableSections: strings(reader, "availableSections") };
  return fail(`${at}.mode`, `a known mode, got "${mode}"`);
};

const prop = (value: unknown, at: string): Prop => {
  const reader = record(value, at);
  const required = reader.value.required;
  return {
    name: text(reader, "name"),
    type: text(record(reader.value.type, `${at}.type`), "name"),
    required: typeof required === "boolean" ? required : fail(`${at}.required`, "a boolean"),
    defaultValue: optionalText(reader, "defaultValue"),
    description: optionalText(reader, "description") ?? "",
    source: optionalText(reader, "sourceComponent"),
  };
};

export const decodeProps = (value: unknown, at = "get_item_props"): Props => {
  const reader = record(value, at);
  const owner = item(reader.value.item, `${at}.item`);
  const kind = text(reader, "kind");
  if (kind === "props")
    return {
      kind,
      item: owner,
      props: list(reader, "props").map((entry, index) => prop(entry, `${at}.props[${index}]`)),
    };
  if (kind === "signature")
    return {
      kind,
      item: owner,
      signature: text(reader, "signature"),
      exportedTypeNames: strings(reader, "exportedTypeNames"),
    };
  if (kind === "sections")
    return {
      kind,
      item: owner,
      suggestedSection: optionalText(reader, "suggestedSection"),
      availableSections: strings(reader, "availableSections"),
    };
  return fail(`${at}.kind`, `a known kind, got "${kind}"`);
};

export const decodeApiItem = (value: unknown, at = "get_api"): Item =>
  item(record(value, at).value.item, `${at}.item`);
