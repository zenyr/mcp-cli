import type { JsonSchema } from "@mcp-cli/core";

/** The pinned upstream server; bump it together with `bun run generate mantine` and `bun run fixtures`. */
export const UPSTREAM = { package: "@mantine/mcp-server", version: "9.8.3" } as const;

const kind = { enum: ["component", "hook", "guide", "faq"], type: "string" };
const query = {
  description: 'Free text query, e.g. "validate a form with zod"',
  type: "string",
};
const name = {
  description: 'Item name or id, e.g. "useForm", "Button", "form-validation"',
  minLength: 1,
  type: "string",
};

/** Upstream input fields copied from src/tools.json; test/upstream.test.ts fails when they drift. */
export const FIELDS = {
  get_api: { symbol: { minLength: 1, type: "string" } },
  get_item_doc: {
    full: { description: "Return the entire page; can be very large", type: "boolean" },
    kind,
    name,
    section: { description: 'Section slug from the outline, e.g. "zod"', type: "string" },
  },
  get_item_props: { kind, name: { minLength: 1, type: "string" } },
  list_items: {
    category: { type: "string" },
    group: {
      enum: ["gettingStarted", "theming", "hooks", "components", "extensions", "form"],
      type: "string",
    },
    kind,
    limit: { description: "Maximum number of results (default 30, max 500)", type: "number" },
    package: { type: "string" },
    query: { type: "string" },
  },
  search_docs: {
    kind,
    limit: { description: "Maximum number of results (default 20, max 100)", type: "number" },
    package: { description: 'Filter by package, e.g. "@mantine/form"', type: "string" },
    query,
  },
} satisfies Record<string, Record<string, JsonSchema>>;

/** Required upstream fields per tool, compared with src/tools.json by the same test. */
export const REQUIRED: Record<keyof typeof FIELDS, string[]> = {
  get_api: ["symbol"],
  get_item_doc: ["name"],
  get_item_props: ["name"],
  list_items: [],
  search_docs: ["query"],
};

export type UpstreamTool = keyof typeof FIELDS;
