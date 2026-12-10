export type PluginPermissions = {
  localCode: boolean;
  network: readonly string[];
  filesystem: readonly string[];
};
export type MarketplaceAction =
  | { type: "source.add"; url: string }
  | { type: "source.refresh" | "source.remove"; id: string }
  | {
      type: "plugin.install";
      sourceId: string;
      pluginId: string;
      enable?: boolean;
      allowLocalCode?: boolean;
      /** The reviewed artifact; the install fails when the catalog now selects another. */
      sha256?: string;
    }
  | { type: "plugin.enable"; key: string; enabled: boolean; allowLocalCode?: boolean }
  | { type: "plugin.remove"; key: string }
  | { type: "plugin.link"; directory: string }
  | { type: "commands.install"; directory?: string };
export type MarketplacePlugin = {
  key: string;
  sourceId: string;
  sourceName: string;
  id: string;
  name: string;
  service: string;
  description: string;
  version: string;
  permissions: PluginPermissions;
  /** SHA-256 of the catalog artifact for this platform, when one is supported. */
  artifact?: string;
  installedPermissions?: PluginPermissions;
  installed: boolean;
  enabled: boolean;
  installedVersion?: string;
  development: boolean;
  supported: boolean;
  updateAvailable: boolean;
  revoked?: string;
};
export type ListChanges = { added: string[]; removed: string[] };
export type PermissionChanges = {
  /** Present only when local code execution changes, holding the new value. */
  localCode?: boolean;
  network: ListChanges;
  filesystem: ListChanges;
};
export type ToolChange = { name: string; title?: string };
export type PluginChanges = {
  /** SHA-256 of the catalog artifact these changes describe. */
  sha256: string;
  fromVersion: string;
  toVersion: string;
  permissions: PermissionChanges;
  tools: { added: ToolChange[]; removed: ToolChange[]; changed: ToolChange[] };
};
const listChanges = (before: readonly string[], after: readonly string[]): ListChanges => ({
  added: after.filter((item) => !before.includes(item)),
  removed: before.filter((item) => !after.includes(item)),
});
export const permissionChanges = (
  before: PluginPermissions,
  after: PluginPermissions,
): PermissionChanges => ({
  ...(before.localCode !== after.localCode && { localCode: after.localCode }),
  network: listChanges(before.network, after.network),
  filesystem: listChanges(before.filesystem, after.filesystem),
});
export const permissionsChanged = (changes: PermissionChanges): boolean =>
  changes.localCode !== undefined ||
  [changes.network, changes.filesystem].some((list) => list.added.length + list.removed.length > 0);
export type MarketplaceView = {
  recommendations: { id: string; url: string; name: string; description: string }[];
  sources: { id: string; url: string; commit: string; name: string }[];
  plugins: MarketplacePlugin[];
  commandDirectory: string;
  onPath: boolean;
};
