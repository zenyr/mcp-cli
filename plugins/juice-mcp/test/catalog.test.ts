import { expect, test } from "bun:test";
import juice from "../src";
import { manifest } from "../src/generated";

test("every generated tool has a mapped command path", () => {
  const mapped = Object.keys(juice.commands ?? {}).sort();
  expect(manifest.tools.map((tool) => tool.name).sort()).toEqual(mapped);
});
