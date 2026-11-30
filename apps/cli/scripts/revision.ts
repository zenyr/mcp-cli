import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { isRecord } from "@mcp-cli/core";

const sourceFiles = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.name.startsWith(".")
        ? []
        : entry.isDirectory()
          ? sourceFiles(join(directory, entry.name))
          : entry.isFile()
            ? [join(directory, entry.name)]
            : [],
    ),
  );
  return nested.flat();
};

// Installed versions come from the nearest node_modules, as Bun resolves them while bundling.
const installedVersion = async (directory: string, name: string): Promise<string> => {
  for (let current = directory; ; current = dirname(current)) {
    const text = await readFile(join(current, "node_modules", name, "package.json"), "utf8").catch(
      () => undefined,
    );
    const pkg: unknown = text === undefined ? undefined : JSON.parse(text);
    if (isRecord(pkg) && typeof pkg.version === "string") return pkg.version;
    if (dirname(current) === current) return "missing";
  }
};

/**
 * Fingerprints what a plugin owns: its package.json, src files, packaged metadata and resolved
 * third-party versions; shared workspace packages are left out so their changes refresh silently.
 */
export const pluginRevision = async (
  directory: string,
  packaged: Record<string, string>,
): Promise<string> => {
  const hash = createHash("sha256");
  const add = (name: string, bytes: string | Uint8Array) => {
    hash.update(`${name}\0${bytes.length}\0`);
    hash.update(bytes);
  };
  const pkgText = await readFile(join(directory, "package.json"), "utf8");
  add("package.json", pkgText);
  const files = (await sourceFiles(join(directory, "src"))).sort();
  for (const file of files)
    add(relative(directory, file).split(sep).join("/"), await readFile(file));
  for (const [name, text] of Object.entries(packaged).sort(([a], [b]) => a.localeCompare(b)))
    add(`package/${name}`, text);
  const pkg: unknown = JSON.parse(pkgText);
  const dependencies = isRecord(pkg) && isRecord(pkg.dependencies) ? pkg.dependencies : {};
  for (const [name, range] of Object.entries(dependencies).sort(([a], [b]) => a.localeCompare(b)))
    if (typeof range === "string" && !range.startsWith("workspace:"))
      add(`dependency/${name}`, await installedVersion(directory, name));
  return hash.digest("hex");
};
