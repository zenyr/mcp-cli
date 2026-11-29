import { expect, test } from "bun:test";
import type { MarketplacePlugin } from "@mcp-cli/core";
import { withCurrentBuiltin } from "../src/marketplace/builtins";
import { stateLabel } from "../src/marketplace/entry";
import type { Source } from "../src/marketplace/schema";

const source = (id: string, url: string, commit: string): Source => ({
  id,
  url,
  commit,
  catalog: { schemaVersion: 1, name: id, plugins: [] },
});

test("the running app's builtin catalog replaces the stored snapshot", () => {
  const stored = [source("builtin", "builtin", "old"), source("remote", "https://x.test", "r")];
  const current = source("builtin", "builtin", "new");
  expect(withCurrentBuiltin(stored, current).map((item) => item.commit)).toEqual(["new", "r"]);
  expect(withCurrentBuiltin(stored, undefined)).toEqual(stored);
});

test("the plugin list marks available updates", () => {
  const plugin: MarketplacePlugin = {
    key: "k",
    sourceId: "builtin",
    sourceName: "builtin",
    id: "builtin.suno",
    name: "suno",
    service: "suno",
    description: "Suno",
    version: "0.1.0",
    permissions: { localCode: true, network: [], filesystem: [] },
    installed: true,
    enabled: true,
    development: false,
    supported: true,
    updateAvailable: true,
  };
  expect(stateLabel(plugin)).toBe("enabled+update");
  expect(stateLabel({ ...plugin, updateAvailable: false })).toBe("enabled");
});
