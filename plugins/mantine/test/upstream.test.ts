import { expect, test } from "bun:test";
import { isRecord } from "@mcp-cli/core";
import { manifest } from "../src/generated";
import { FIELDS, REQUIRED, UPSTREAM } from "../src/upstream";

const fields: Record<string, unknown> = FIELDS;
const required: Record<string, unknown> = REQUIRED;

// A failure here means the pinned server changed its tools; update src/upstream.ts and the commands.
test("every upstream tool is classified with the same input fields", () => {
  expect(manifest.tools.map((tool) => tool.name).sort()).toEqual(Object.keys(FIELDS).sort());
  for (const { name, inputSchema } of manifest.tools) {
    const properties = isRecord(inputSchema.properties) ? inputSchema.properties : {};
    expect<unknown>({ name, properties }).toEqual({ name, properties: fields[name] });
    expect<unknown>({ name, required: inputSchema.required ?? [] }).toEqual({
      name,
      required: required[name],
    });
  }
});

test("package.json pins the declared upstream version", async () => {
  const pkg = await Bun.file(new URL("../package.json", import.meta.url)).json();
  expect(pkg.dependencies[UPSTREAM.package]).toBe(UPSTREAM.version);
});

test("fixtures were recorded from the pinned server version", async () => {
  const shapes = await Bun.file(new URL("fixtures/shapes.json", import.meta.url)).json();
  expect(shapes.version).toBe(UPSTREAM.version);
});

test("snapshot marks every tool read-only", () => {
  for (const tool of manifest.tools) expect(tool.annotations?.readOnlyHint).toBe(true);
});
