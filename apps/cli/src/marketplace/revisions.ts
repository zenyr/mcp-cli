import { isRecord } from "@mcp-cli/core";
import type { Artifact, CatalogPlugin, State } from "./schema";

/** Installed artifact revisions keyed by artifact sha256, kept beside state.json. */
export type Revisions = Record<string, string>;

const HASH = /^[a-f0-9]{64}$/;
const legacyArtifact = ({ url, sha256, platform, arch }: Artifact): Artifact => ({
  url,
  sha256,
  platform,
  arch,
});
const legacyPlugin = (plugin: CatalogPlugin): CatalogPlugin => ({
  ...plugin,
  artifacts: [
    legacyArtifact(plugin.artifacts[0]),
    ...plugin.artifacts.slice(1).map(legacyArtifact),
  ],
});

/** Splits revisions out of a state, since older apps reject state.json fields they do not know. */
export const splitRevisions = (state: State): { state: State; revisions: Revisions } => ({
  state: {
    ...state,
    sources: state.sources.map((source) => ({
      ...source,
      catalog: { ...source.catalog, plugins: source.catalog.plugins.map(legacyPlugin) },
    })),
    installed: state.installed.map((item) => ({
      ...item,
      artifact: legacyArtifact(item.artifact),
      metadata: legacyPlugin(item.metadata),
    })),
  },
  revisions: Object.fromEntries(
    state.installed.flatMap(({ artifact }) =>
      artifact.revision ? [[artifact.sha256, artifact.revision]] : [],
    ),
  ),
});

/** Parses the sidecar leniently, because a missing or damaged file only means comparing by digest. */
export const parseRevisions = (text: string | undefined): Revisions => {
  if (text === undefined) return {};
  try {
    const value: unknown = JSON.parse(text);
    const revisions: Revisions = {};
    if (isRecord(value))
      for (const [sha256, revision] of Object.entries(value))
        if (HASH.test(sha256) && typeof revision === "string" && HASH.test(revision))
          revisions[sha256] = revision;
    return revisions;
  } catch {
    return {};
  }
};

/** Restores installed revisions whose artifact digest still matches the sidecar entry. */
export const mergeRevisions = (state: State, revisions: Revisions): State => ({
  ...state,
  installed: state.installed.map((item) => {
    const revision = item.artifact.revision ?? revisions[item.artifact.sha256];
    return revision ? { ...item, artifact: { ...item.artifact, revision } } : item;
  }),
});
