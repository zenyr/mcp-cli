import type { MarketplaceView } from "@mcp-cli/core";
import { builtins, withCurrentBuiltin } from "./builtins";
import { userBin } from "./commands";
import { pathStatus } from "./shell-path";
import { attempt, pluginKey, readState, type MarketContext } from "./storage";
import {
  sameRevision,
  selectArtifact,
  type Artifact,
  type CatalogPlugin,
  type Installed,
  type Source,
} from "./schema";

export type PluginView = {
  key: string;
  sourceId: string;
  sourceName: string;
  metadata: CatalogPlugin;
  installed?: Installed;
  supported: boolean;
  updateAvailable: boolean;
  artifact?: string;
  revoked?: string;
};
/** Builtins refresh silently when only shared code changed, so only a new revision counts as an update. */
export const isUpdate = (source: Source, next: Artifact, installed: Artifact): boolean =>
  next.sha256 !== installed.sha256 && !(source.url === "builtin" && sameRevision(next, installed));
export const revoked = (sources: readonly Source[], plugin: Installed): string | undefined =>
  sources
    .find((source) => source.id === plugin.sourceId)
    ?.catalog.revoked?.find(
      (entry) => entry.id === plugin.metadata.id && entry.sha256 === plugin.artifact.sha256,
    )?.reason;

export const marketView = (context: MarketContext) =>
  attempt("list plugins", async (): Promise<MarketplaceView> => {
    const state = await readState(context);
    const builtin = await builtins();
    const sources = withCurrentBuiltin(state.sources, builtin);
    const plugins = new Map<string, PluginView>();
    for (const source of sources)
      for (const metadata of source.catalog.plugins) {
        const key = pluginKey(source.id, metadata.id);
        const installed = state.installed.find((item) => item.key === key);
        let supported = true;
        let updateAvailable = false;
        let selected: string | undefined;
        try {
          const artifact = selectArtifact(metadata.artifacts);
          selected = artifact.sha256;
          updateAvailable = Boolean(installed && isUpdate(source, artifact, installed.artifact));
        } catch {
          supported = false;
        }
        plugins.set(key, {
          key,
          sourceId: source.id,
          sourceName: source.catalog.name,
          metadata,
          installed,
          supported,
          updateAvailable,
          artifact: selected,
          revoked: installed ? revoked(sources, installed) : undefined,
        });
      }
    for (const installed of state.installed)
      if (!plugins.has(installed.key))
        plugins.set(installed.key, {
          key: installed.key,
          sourceId: installed.sourceId,
          sourceName: installed.developmentPath ? "개발 폴더" : "설치된 플러그인",
          metadata: installed.metadata,
          installed,
          supported: true,
          updateAvailable: false,
          revoked: revoked(sources, installed),
        });
    const commandDirectory = state.commands?.directory ?? userBin(context);
    return {
      recommendations: builtin
        ? [
            {
              id: builtin.id,
              url: builtin.url,
              name: "MCP CLI 기본 카탈로그",
              description:
                "zenyr/mcp-cli의 플러그인입니다. 앱에 포함된 목록을 선택해서 불러옵니다.",
            },
          ]
        : [],
      sources: sources.map((source) => ({
        id: source.id,
        url: source.url,
        commit: source.commit,
        name: source.catalog.name,
      })),
      plugins: [...plugins.values()].map((item) => ({
        key: item.key,
        sourceId: item.sourceId,
        sourceName: item.sourceName,
        id: item.metadata.id,
        name: item.metadata.name,
        service: item.metadata.service,
        description: item.metadata.description,
        version: item.metadata.version,
        permissions: item.metadata.permissions,
        artifact: item.artifact,
        installedPermissions: item.installed?.metadata.permissions,
        installed: Boolean(item.installed),
        enabled: item.installed?.enabled ?? false,
        installedVersion: item.installed?.metadata.version,
        development: Boolean(item.installed?.developmentPath),
        supported: item.supported,
        updateAvailable: item.updateAvailable,
        revoked: item.revoked,
      })),
      commandDirectory,
      onPath: pathStatus(context, commandDirectory),
    };
  });
