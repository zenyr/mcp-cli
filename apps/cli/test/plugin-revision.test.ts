import { afterEach, expect, test } from "bun:test";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { pluginRevision } from "../scripts/revision";
import { packDirectory } from "../src/marketplace/archive";
import { isUpdate } from "../src/marketplace/catalog";
import { installedDirectory } from "../src/marketplace/packages";
import type {
  Artifact,
  CatalogPlugin,
  Installed,
  PackageManifest,
  Source,
} from "../src/marketplace/schema";
import { digest, objectPath, pluginKey } from "../src/marketplace/storage";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const temporary = async (prefix: string) => {
  const root = await mkdtemp(join(tmpdir(), prefix));
  roots.push(root);
  return root;
};
const hex = (character: string) => character.repeat(64);

test("a revision covers plugin sources, packaged metadata and third-party versions only", async () => {
  const root = await temporary("plugin-revision-");
  const plugin = join(root, "plugins/hello");
  await mkdir(join(plugin, "src"), { recursive: true });
  await mkdir(join(root, "node_modules/upstream"), { recursive: true });
  const pkg = {
    name: "hello",
    dependencies: { upstream: "^1.0.0", "@mcp-cli/core": "workspace:*" },
  };
  await writeFile(join(plugin, "package.json"), JSON.stringify(pkg));
  await writeFile(join(plugin, "src/index.ts"), "export default 1;");
  await writeFile(join(root, "node_modules/upstream/package.json"), '{"version":"1.0.0"}');
  const packaged = { "plugin.json": "{}", "manifest.json": "{}" };
  const base = await pluginRevision(plugin, packaged);

  await mkdir(join(plugin, "test"));
  await writeFile(join(plugin, "test/a.test.ts"), "test");
  await writeFile(join(plugin, "src/.DS_Store"), "finder");
  expect(await pluginRevision(plugin, packaged)).toBe(base);

  expect(await pluginRevision(plugin, { ...packaged, "plugin.json": '{"v":2}' })).not.toBe(base);
  await writeFile(join(root, "node_modules/upstream/package.json"), '{"version":"1.1.0"}');
  const bumped = await pluginRevision(plugin, packaged);
  expect(bumped).not.toBe(base);
  await writeFile(join(plugin, "src/index.ts"), "export default 2;");
  expect(await pluginRevision(plugin, packaged)).not.toBe(bumped);
});

test("builtin artifacts with the same revision are not updates; other sources keep comparing digests", () => {
  const artifact = (sha: string, revision?: string): Artifact => ({
    url: "x.tar.gz",
    sha256: hex(sha),
    ...(revision && { revision: hex(revision) }),
    platform: "any",
    arch: "any",
  });
  const source = (url: string): Source => ({
    id: url,
    url,
    commit: "c",
    catalog: { schemaVersion: 1, name: url, plugins: [] },
  });
  const builtin = source("builtin");
  const remote = source("https://catalog.test");
  expect(isUpdate(builtin, artifact("b", "r"), artifact("a", "r"))).toBe(false);
  expect(isUpdate(builtin, artifact("b", "s"), artifact("a", "r"))).toBe(true);
  expect(isUpdate(builtin, artifact("b", "r"), artifact("a"))).toBe(true);
  expect(isUpdate(builtin, artifact("a", "r"), artifact("a", "r"))).toBe(false);
  expect(isUpdate(remote, artifact("b", "r"), artifact("a", "r"))).toBe(true);
});

test("an installed builtin runs the app's copy when only shared code changed", async () => {
  const root = await temporary("plugin-refresh-");
  const context = { home: root, env: { HOME: root } };
  const manifest: PackageManifest = {
    schemaVersion: 1,
    id: "builtin.hello",
    service: "hello",
    name: "hello",
    description: "test plugin",
    version: "0.1.0",
    permissions: { localCode: true, network: [], filesystem: [] },
    implementation: { type: "module", entry: "plugin.mjs" },
  };
  const files = join(root, "package");
  await mkdir(files);
  await writeFile(join(files, "plugin.json"), JSON.stringify(manifest));
  await writeFile(
    join(files, "manifest.json"),
    JSON.stringify({ version: 2, service: "hello", tools: [] }),
  );
  await writeFile(join(files, "plugin.mjs"), "export default {};");
  const archive = join(root, "hello.tar.gz");
  const bytes = await packDirectory(files);
  await writeFile(archive, bytes);
  const { schemaVersion: _, implementation: __, ...metadata } = manifest;
  const current = (revision: string): CatalogPlugin => ({
    ...metadata,
    artifacts: [
      {
        url: pathToFileURL(archive).href,
        sha256: digest(bytes),
        revision: hex(revision),
        platform: "any",
        arch: "any",
      },
    ],
  });
  const builtin = (revision: string): Source => ({
    id: "builtin",
    url: "builtin",
    commit: "c",
    catalog: { schemaVersion: 1, name: "builtin", plugins: [current(revision)] },
  });
  const installed: Installed = {
    key: pluginKey("builtin", "builtin.hello"),
    sourceId: "builtin",
    commit: "old",
    metadata: current("r"),
    artifact: {
      url: "old.tar.gz",
      sha256: hex("a"),
      revision: hex("r"),
      platform: "any",
      arch: "any",
    },
    manifest,
    enabled: true,
  };
  const stored = objectPath(context, hex("a"));
  expect(await installedDirectory(context, installed, builtin("s"))).toBe(stored);
  expect(
    await installedDirectory(context, { ...installed, sourceId: "remote" }, builtin("r")),
  ).toBe(stored);
  const refreshed = await installedDirectory(context, installed, builtin("r"));
  expect(refreshed).toBe(objectPath(context, digest(bytes)));
  await access(join(refreshed, "plugin.mjs"));
  expect(await installedDirectory(context, installed, builtin("r"))).toBe(refreshed);
});
