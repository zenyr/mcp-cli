import { expect, test } from "bun:test";
import { applyCustomizations, type ExtensionCommand, type ServicePlugin } from "@mcp-cli/core";
import { commandTree, help, runService } from "../src";
import { recordingPorts } from "../src/testing";

const extension = (path: string, hidden: boolean): ExtensionCommand => ({
  path: path.split(" "),
  kind: "workflow",
  summary: `Summary of ${path}`,
  hidden,
  inputSchema: { type: "object", properties: {} },
  run: async () => ({ result: { content: [{ type: "text", text: `ran ${path}` }] } }),
});
const plugin: ServicePlugin = {
  name: "demo",
  summary: "Demo service",
  connection: () => {
    throw new Error("Not connected");
  },
  extensions: {
    commands: [
      extension("note send", false),
      extension("note legacy", true),
      extension("notes post", true),
    ],
  },
};
const generated = { version: 2 as const, service: "demo", tools: [] };
const run = async (...argv: string[]): Promise<string> => {
  const f = recordingPorts();
  expect(await runService(plugin, generated, argv, f.ports)).toBe(0);
  return f.output.join("\n");
};

test("hidden commands stay out of every listing", async () => {
  const manifest = applyCustomizations(plugin, generated);
  const root = help(manifest, []);
  expect(root).toMatch(/^ {2}note +1 command$/m);
  expect(root).not.toContain("notes");
  expect(help(manifest, ["note"])).not.toContain("legacy");
  expect(JSON.parse(await run("methods", "--json"))).toMatchObject([{ path: ["note", "send"] }]);
  const tree = commandTree(manifest);
  expect(tree.children.map((node) => node.path)).toEqual([["note"]]);
  expect(tree.children[0]?.children.map((node) => node.path)).toEqual([["note", "send"]]);
});

test("hidden commands still run and describe themselves when named", async () => {
  expect(await run("notes", "post")).toBe("ran notes post");
  expect(await run("notes", "post", "--help")).toContain("Usage: demo notes post");
  expect(await run("schema", "notes", "post")).toContain("Summary of notes post");
  expect(await run("notes", "--help")).toMatch(/^ {2}post +Summary of notes post$/m);
});
