import { expect, test } from "bun:test";
import { RepeatedCallError, type CallRecord, type RepeatGuard } from "@mcp-cli/core";
import { runService } from "@mcp-cli/runtime";
import { recordingPorts, unavailable } from "@mcp-cli/runtime/testing";
import juice from "../src";
import { manifest } from "../src/generated";
import { BUCKET_MS, KEY_PREFIX, idempotencyKey, withIdempotencyKey } from "../src/idempotency";

const memoryGuard = (): RepeatGuard => {
  const records = new Map<string, CallRecord>();
  return {
    begin: async (service, key, tool, attempt) => {
      const earlier = records.get(`${service}:${key}`);
      if (earlier && earlier.status !== "error") return earlier;
      records.set(`${service}:${key}`, { tool, at: Date.now(), status: "pending", attempt });
      return undefined;
    },
    finish: async (service, key, attempt, status) => {
      const record = records.get(`${service}:${key}`);
      if (record?.attempt === attempt) records.set(`${service}:${key}`, { ...record, status });
    },
  };
};
const create = ["generation", "create", "--prompt", "A bakery landing page"];

test("Juice declares OAuth and JUICE_API_KEY overrides stored credentials", async () => {
  expect(juice.auth).toEqual({ type: "oauth" });
  expect(await juice.connection({})).toEqual({ type: "http", url: "https://api.tryjuice.ai/mcp" });
  const connection = await juice.connection({ JUICE_API_KEY: "ms_live_env" });
  if (connection.type !== "http" || !connection.authorize) throw new Error("expected authorize");
  expect(await connection.authorize({ refresh: true })).toEqual({
    Authorization: "Bearer ms_live_env",
  });
});

test("help, methods and skill stay offline", async () => {
  const f = recordingPorts();
  for (const args of [["--help"], ["methods", "--json"], ["skill"]])
    expect(await runService(juice, manifest, args, { ...f.ports, open: unavailable })).toBe(0);
  expect(f.calls).toHaveLength(0);
});

test("keys depend on the brief and the hour, never on an existing key", () => {
  const now = 10 * BUCKET_MS + 5;
  const key = idempotencyKey({ prompt: "a" }, now);
  expect(key.startsWith(KEY_PREFIX)).toBe(true);
  expect(idempotencyKey({ prompt: "a", idempotency_key: "x" }, now + 1000)).toBe(key);
  expect(idempotencyKey({ prompt: "b" }, now)).not.toBe(key);
  expect(idempotencyKey({ prompt: "a", seed: 1 }, now)).not.toBe(key);
  expect(idempotencyKey({ prompt: "a" }, now + BUCKET_MS)).not.toBe(key);
});

test("only creates without their own key get one", () => {
  const own = { prompt: "a", idempotency_key: "mine" };
  withIdempotencyKey("create_generation", own, 0);
  expect(own.idempotency_key).toBe("mine");
  const other: Record<string, unknown> = { id: "gen_x" };
  withIdempotencyKey("get_generation", other, 0);
  expect(other).toEqual({ id: "gen_x" });
});

test("create sends a derived key and the repeat guard still refuses the same brief", async () => {
  const f = recordingPorts();
  const ports = { ...f.ports, guard: memoryGuard() };
  expect(await runService(juice, manifest, create, ports)).toBe(0);
  await expect(runService(juice, manifest, create, ports)).rejects.toThrow(RepeatedCallError);
  expect(await runService(juice, manifest, [...create, "--allow-repeat"], ports)).toBe(0);
  const keys = f.calls.map((call) => call.input.idempotency_key);
  expect(f.calls).toHaveLength(2);
  expect(typeof keys[0]).toBe("string");
  expect(keys[1]).toBe(keys[0]);
});

test("an explicit key reaches the server unchanged", async () => {
  const f = recordingPorts();
  const args = [...create, "--idempotency_key", "order-42"];
  expect(await runService(juice, manifest, args, f.ports)).toBe(0);
  expect(f.calls).toEqual([
    {
      name: "create_generation",
      input: { prompt: "A bakery landing page", idempotency_key: "order-42" },
    },
  ]);
});
