import type { ToolResult, ToolSession } from "@mcp-cli/core";
import { runService } from "@mcp-cli/runtime";
import { recordingPorts, unavailable, type RecordedCall } from "@mcp-cli/runtime/testing";
import plugin from "../src";
import { manifest } from "../src/generated";

const fixtures = new Map<string, ToolResult>();

/** Reads one recorded upstream response from test/fixtures. */
export const fixture = async (id: string): Promise<ToolResult> => {
  const cached = fixtures.get(id);
  if (cached) return cached;
  const result: ToolResult = await Bun.file(new URL(`fixtures/${id}.json`, import.meta.url)).json();
  fixtures.set(id, result);
  return result;
};

/** Runs the plugin offline; `answers` maps each upstream tool to the fixture or result it returns. */
export const harness = (answers: Record<string, string | ToolResult> = {}) => {
  const base = recordingPorts();
  const calls: RecordedCall[] = [];
  const errors: string[] = [];
  let opened = 0;
  const session: ToolSession = {
    listTools: unavailable,
    listResources: unavailable,
    listResourceTemplates: unavailable,
    readResource: unavailable,
    listPrompts: unavailable,
    getPrompt: unavailable,
    callTool: async (name, input) => {
      calls.push({ name, input });
      const answer = answers[name];
      if (answer === undefined) throw new Error(`Unexpected tool call: ${name}`);
      return typeof answer === "string" ? fixture(answer) : answer;
    },
    close: async () => {},
  };
  const run = (args: string[]) =>
    runService(plugin, manifest, args, {
      ...base.ports,
      open: async () => {
        opened++;
        return session;
      },
      io: { ...base.ports.io, writeError: (text) => void errors.push(text) },
    });
  return { run, calls, output: base.output, errors, opened: () => opened };
};
