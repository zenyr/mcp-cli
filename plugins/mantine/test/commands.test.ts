import { expect, test } from "bun:test";
import { UsageError } from "@mcp-cli/core";
import { harness } from "./harness";

test("help, methods and skill stay offline", async () => {
  const f = harness();
  for (const args of [["--help"], ["get", "--help"], ["methods", "--json"], ["skill"]])
    expect(await f.run(args)).toBe(0);
  expect(f.opened()).toBe(0);
  expect(f.output.join("\n")).toContain("mantine get --ref Button");
});

test("get merges the outline with grouped props in one command", async () => {
  const f = harness({ get_item_doc: "doc-outline", get_item_props: "props-component" });
  expect(await f.run(["get", "Button"])).toBe(0);
  expect(f.calls).toEqual([
    { name: "get_item_doc", input: { name: "Button" } },
    { name: "get_item_props", input: { name: "core-button" } },
  ]);
  const text = f.output.join("\n");
  expect(text).toStartWith("core-button · Button · component · @mantine/core\n");
  expect(text).toContain("  loading-state\n");
  expect(text).toContain("props (ButtonGroup):\n  borderWidth: string | number = 1");
  expect(text).not.toContain("searchText");
});

test("hook refs resolve through get_api and report a pointer when no props exist", async () => {
  const f = harness({
    get_api: "api-hook",
    get_item_doc: "doc-outline",
    get_item_props: "props-sections",
  });
  expect(await f.run(["get", "useHeadroom"])).toBe(0);
  expect(f.calls.map(({ name, input }) => [name, input])).toEqual([
    ["get_api", { symbol: "useHeadroom" }],
    ["get_item_doc", { name: "hooks-use-headroom" }],
    ["get_item_props", { name: "core-button" }],
  ]);
  expect(f.output.join("\n")).toContain("API prose may be in form-use-form#api-overview");
});

test("ref#section opens one section and a missing section fails with the slug list", async () => {
  const f = harness({ get_item_doc: "doc-section" });
  expect(await f.run(["get", "form-schema-validation#zod"])).toBe(0);
  expect(f.calls).toEqual([
    { name: "get_item_doc", input: { name: "form-schema-validation", section: "zod" } },
  ]);
  expect(f.output[0]).toStartWith("form-schema-validation#zod · Form schema validation");
  const missing = harness({ get_item_doc: "doc-missing-section" });
  expect(await missing.run(["get", "core-button", "nope"])).toBe(1);
  expect(missing.errors.join("")).toContain(
    'No section "nope" in core-button. Sections: usage, full-width',
  );
});

test("upstream errors and fuzzy matches stay visible", async () => {
  const unknown = harness({ get_item_doc: "doc-unknown" });
  expect(await unknown.run(["get", "zzqxv"])).toBe(1);
  expect(unknown.errors.join("")).toContain('No Mantine documentation found for "zzqxv"');
  const fuzzy = harness({ get_item_doc: "doc-full" });
  expect(await fuzzy.run(["get", "space", "--full"])).toBe(0);
  expect(fuzzy.output.join("\n")).not.toContain("note:");
  expect(await fuzzy.run(["get", "spc", "--full"])).toBe(0);
  expect(fuzzy.output.join("\n")).toContain('note: "spc" resolved to core-space');
});

test("search ranks sections and --read opens the chosen rank", async () => {
  const f = harness({ search_docs: "search-zod", get_item_doc: "doc-section" });
  expect(
    await f.run(["search", "validate", "a", "form", "--package", "@mantine/form", "--read", "2"]),
  ).toBe(0);
  expect(f.calls).toEqual([
    {
      name: "search_docs",
      input: { query: "validate a form", package: "@mantine/form", limit: 8 },
    },
    { name: "get_item_doc", input: { name: "form-schema-validation", section: "zod" } },
  ]);
  const text = f.output.join("\n");
  expect(text).toContain("2. form-schema-validation#zod  Form schema validation › zod  [guide]\n");
  expect(text).toContain("---\n\nform-schema-validation#zod");
  const empty = harness({ search_docs: "search-empty" });
  expect(await empty.run(["search", "zzqxv"])).toBe(0);
  expect(empty.output).toEqual(["No matches."]);
});

test("list rows drop index noise", async () => {
  const f = harness({ list_items: "list-hooks" });
  expect(await f.run(["list", "--kind", "hook", "--limit", "3"])).toBe(0);
  expect(f.calls).toEqual([{ name: "list_items", input: { kind: "hook", limit: 3 } }]);
  expect(f.output[0]).toContain("form-use-form  use-form  [hook/Form] — Manage form state");
});

test("--json returns raw upstream results keyed by tool", async () => {
  const f = harness({ get_item_doc: "doc-outline", get_item_props: "props-component" });
  expect(await f.run(["get", "Button", "--json"])).toBe(0);
  const parsed = JSON.parse(f.output[0] ?? "");
  expect(Object.keys(parsed.structuredContent)).toEqual(["get_item_doc", "get_item_props"]);
  const single = harness({ list_items: "list-hooks" });
  expect(await single.run(["list", "--json"])).toBe(0);
  expect(JSON.parse(single.output[0] ?? "").content[0].type).toBe("text");
});

test("an unrecognized response prints raw output with a warning", async () => {
  const drifted = { content: [{ type: "text", text: JSON.stringify([{ id: "x", title: "X" }]) }] };
  const f = harness({ list_items: drifted });
  expect(await f.run(["list"])).toBe(0);
  expect(f.errors.join("")).toContain(
    "unrecognized upstream response (list_items[0].name: expected a string)",
  );
  expect(f.output.join("\n")).toContain("title: X");
});

test("conflicting arguments fail before a connection opens", async () => {
  const f = harness();
  for (const args of [
    ["get", "core-button#usage", "usage"],
    ["get", "Button", "usage", "--full"],
    ["get", "Button", "--props", "--full"],
    ["get", "a", "b", "c"],
    ["get", "Button", "--ref", "Button"],
    ["search", "zod", "--input", "{}"],
    ["search", "--limit"],
  ])
    await expect(f.run(args)).rejects.toThrow(UsageError);
  expect(f.opened()).toBe(0);
});
