/** Upstream calls whose raw responses the fixtures record, one per response mode. */
export const FIXTURE_CASES = [
  {
    id: "search-zod",
    tool: "search_docs",
    input: { query: "validate a form with zod", package: "@mantine/form", limit: 8 },
  },
  { id: "search-empty", tool: "search_docs", input: { query: "zzqxv" } },
  { id: "list-hooks", tool: "list_items", input: { kind: "hook", limit: 3 } },
  { id: "doc-outline", tool: "get_item_doc", input: { name: "core-button" } },
  {
    id: "doc-section",
    tool: "get_item_doc",
    input: { name: "form-schema-validation", section: "zod" },
  },
  { id: "doc-full", tool: "get_item_doc", input: { name: "core-space", full: true } },
  {
    id: "doc-missing-section",
    tool: "get_item_doc",
    input: { name: "core-button", section: "nope" },
  },
  { id: "doc-unknown", tool: "get_item_doc", input: { name: "zzqxv" } },
  { id: "props-component", tool: "get_item_props", input: { name: "core-button" } },
  { id: "props-signature", tool: "get_item_props", input: { name: "hooks-use-disclosure" } },
  { id: "props-sections", tool: "get_item_props", input: { name: "form-use-form" } },
  { id: "api-hook", tool: "get_api", input: { symbol: "useHeadroom" } },
] as const;
