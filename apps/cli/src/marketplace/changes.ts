import {
  canonicalize,
  decodeManifest,
  permissionChanges,
  UsageError,
  type PluginChanges,
  type ToolChange,
  type ToolDefinition,
} from "@mcp-cli/core";
import { unpack } from "./archive";
import { builtins, withCurrentBuiltin } from "./builtins";
import { download } from "./download";
import { packageManifest, readInstalledManifest } from "./packages";
import { selectArtifact } from "./schema";
import { attempt, objectPath, readState, type MarketContext } from "./storage";

const label = (tool: ToolDefinition): ToolChange => ({
  name: tool.name,
  ...(tool.annotations?.title && { title: tool.annotations.title }),
});
const same = (a: ToolDefinition, b: ToolDefinition): boolean =>
  JSON.stringify(canonicalize(a)) === JSON.stringify(canonicalize(b));

/** Compares tool definitions by name, reporting any field difference as a change. */
export const toolChanges = (
  before: readonly ToolDefinition[],
  after: readonly ToolDefinition[],
): PluginChanges["tools"] => {
  const previous = new Map(before.map((tool) => [tool.name, tool]));
  const names = new Set(after.map((tool) => tool.name));
  return {
    added: after.filter((tool) => !previous.has(tool.name)).map(label),
    removed: before.filter((tool) => !names.has(tool.name)).map(label),
    changed: after
      .filter((tool) => {
        const old = previous.get(tool.name);
        return old !== undefined && !same(old, tool);
      })
      .map(label),
  };
};

/** Reads the update's tool manifest without running its code and compares it with the installed one. */
export const pluginChanges = (context: MarketContext, key: string) =>
  attempt("compare plugin update", async (signal): Promise<PluginChanges> => {
    const state = await readState(context);
    const installed = state.installed.find((item) => item.key === key);
    if (!installed) throw new UsageError("Installed plugin not found.");
    const source = withCurrentBuiltin(state.sources, await builtins()).find(
      (item) => item.id === installed.sourceId,
    );
    const plugin = source?.catalog.plugins.find((item) => item.id === installed.metadata.id);
    if (!source || !plugin) throw new UsageError("Catalog plugin not found.");
    const allowFile = source.url === "builtin" || source.url.startsWith("file:");
    const artifact = selectArtifact(plugin.artifacts);
    const bytes = await download(artifact, context.signal ?? signal, allowFile);
    const files = unpack(bytes);
    packageManifest(files);
    const next = decodeManifest(
      JSON.parse(new TextDecoder().decode(files.get("manifest.json") ?? new Uint8Array())),
    );
    const current = await readInstalledManifest(objectPath(context, installed.artifact.sha256));
    return {
      sha256: artifact.sha256,
      fromVersion: installed.metadata.version,
      toVersion: plugin.version,
      permissions: permissionChanges(installed.metadata.permissions, plugin.permissions),
      tools: toolChanges(current.tools, next.tools),
    };
  });

const toolLine = (mark: string, tool: ToolChange): string =>
  `  ${mark} ${tool.name}${tool.title ? ` (${tool.title})` : ""}`;
const listLines = (name: string, list: PluginChanges["permissions"]["network"]): string[] => [
  ...list.added.map((item) => `  + ${name}: ${item}`),
  ...list.removed.map((item) => `  - ${name}: ${item}`),
];

/** Formats an update comparison as plain text for the terminal. */
export const formatChanges = ({ fromVersion, toVersion, permissions, tools }: PluginChanges) => {
  const granted = [
    ...(permissions.localCode === undefined
      ? []
      : [`  ${permissions.localCode ? "+" : "-"} local code`]),
    ...listLines("network", permissions.network),
    ...listLines("filesystem", permissions.filesystem),
  ];
  return [
    `Version: ${fromVersion === toVersion ? `${toVersion} (new build)` : `${fromVersion} -> ${toVersion}`}`,
    granted.length ? "Permissions:" : "Permissions: unchanged",
    ...granted,
    `Tools: +${tools.added.length} -${tools.removed.length} ~${tools.changed.length}`,
    ...tools.added.map((tool) => toolLine("+", tool)),
    ...tools.removed.map((tool) => toolLine("-", tool)),
    ...tools.changed.map((tool) => toolLine("~", tool)),
  ].join("\n");
};
