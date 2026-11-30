import { expect, test } from "bun:test";
import { FIXTURE_CASES } from "./cases";
import { fixture } from "./harness";
import { skeleton } from "./skeleton";
import {
  decodeApiItem,
  decodeDoc,
  decodeHits,
  decodeItems,
  decodeProps,
  payload,
} from "../src/shapes";

const decoders: Record<string, (value: unknown) => unknown> = {
  search_docs: decodeHits,
  list_items: decodeItems,
  get_item_doc: decodeDoc,
  get_item_props: decodeProps,
  get_api: decodeApiItem,
};

// After `bun run fixtures`, a failure here names the upstream field that the plugin can no longer read.
test("every recorded success response decodes", async () => {
  for (const { id, tool } of FIXTURE_CASES) {
    const result = await fixture(id);
    if (result.isError) continue;
    expect({ id, ok: Boolean(decoders[tool]?.(payload(result, tool))) }).toEqual({ id, ok: true });
  }
});

test("shapes.json matches the recorded fixtures", async () => {
  const results = Object.fromEntries(
    await Promise.all(FIXTURE_CASES.map(async ({ id }) => [id, await fixture(id)] as const)),
  );
  const shapes = await Bun.file(new URL("fixtures/shapes.json", import.meta.url)).json();
  expect(shapes.shapes).toEqual(skeleton(results));
});

test("decoders name the tool and field path they reject", () => {
  expect(() => decodeDoc({ item: { id: "a", name: "A", kind: "guide" }, mode: "preview" })).toThrow(
    'get_item_doc.mode: expected a known mode, got "preview"',
  );
  expect(() =>
    decodeProps({ item: { id: "a", name: "A", kind: "hook" }, kind: "props", props: [{}] }),
  ).toThrow("get_item_props.props[0].name: expected a string");
});
