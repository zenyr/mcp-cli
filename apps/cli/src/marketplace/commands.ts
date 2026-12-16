import { chmod, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { UsageError } from "@mcp-cli/core";
import { isReservedService } from "../reserved";
import { atomicWrite, missing, type MarketContext } from "./storage";
import type { State } from "./schema";

declare const MCP_CLI_BUNDLED: boolean;
export const standalone = (): boolean => typeof MCP_CLI_BUNDLED !== "undefined" && MCP_CLI_BUNDLED;
export const launcher = (): string[] =>
  standalone()
    ? [process.execPath]
    : [process.execPath, fileURLToPath(new URL("../main.ts", import.meta.url))];
export const userBin = (context: MarketContext): string =>
  process.platform === "win32"
    ? join(context.env.LOCALAPPDATA || join(context.home, "AppData", "Local"), "MCP CLI", "bin")
    : join(context.home, ".local", "bin");
export const shellQuote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;
export const commandText = (
  prefix: readonly string[],
  service: string,
  platform = process.platform,
): string => {
  if (platform !== "win32")
    return `#!/bin/sh\n# Managed by MCP CLI.\nexec ${[...prefix, service].map(shellQuote).join(" ")} "$@"\n`;
  const quoted = [...prefix, service].map((part) => {
    if (/["\r\n]/.test(part)) throw new UsageError("Invalid Windows command path.");
    return `"${part.replaceAll("%", "%%")}"`;
  });
  return `@echo off\r\nrem Managed by MCP CLI.\r\nsetlocal DisableDelayedExpansion\r\n${quoted.join(" ")} %*\r\n`;
};

const content = async (path: string): Promise<string | undefined> => {
  const info = await lstat(path).catch((error: unknown) => {
    if (missing(error)) return undefined;
    throw error;
  });
  if (!info) return undefined;
  if (!info.isFile() || info.isSymbolicLink())
    throw new UsageError(`Command path is not a regular file: ${path}`);
  return readFile(path, "utf8");
};

export const syncCommands = async (
  previous: State,
  next: State,
  context: MarketContext,
): Promise<{
  state: State;
  rollback: () => Promise<void>;
}> => {
  const settings = next.commands ?? {
    directory: userBin(context),
    launcher: launcher(),
    receipts: {},
  };
  const receipts: Record<string, string> = {};
  const routable = next.installed.filter(
    (item) => item.enabled && !isReservedService(item.metadata.service),
  );
  for (const plugin of routable) {
    const name = `${plugin.metadata.service}${process.platform === "win32" ? ".cmd" : ""}`;
    receipts[join(settings.directory, name)] = commandText(
      settings.launcher,
      plugin.metadata.service,
    );
  }
  const owned = previous.commands?.receipts ?? {};
  const paths = new Set([...Object.keys(owned), ...Object.keys(receipts)]);
  const before = new Map<string, string | undefined>();
  for (const path of paths) {
    const current = await content(path);
    before.set(path, current);
    if (current !== undefined && current !== owned[path]) {
      if (!receipts[path]) continue;
      throw new UsageError(`Command already exists and is not owned by this app: ${path}`);
    }
  }
  const rollback = async () => {
    for (const [path, old] of before) {
      const current = await content(path);
      if (current !== receipts[path] && current !== undefined) continue;
      if (old === undefined) await rm(path, { force: true });
      else await atomicWrite(path, old, 0o755);
    }
  };
  try {
    for (const [path, old] of before) {
      const desired = receipts[path];
      if (desired === old) continue;
      if (desired === undefined) {
        if (old === owned[path]) await rm(path, { force: true });
      } else {
        await mkdir(settings.directory, { recursive: true, mode: 0o700 });
        if (old === undefined) await writeFile(path, desired, { flag: "wx", mode: 0o755 });
        else await atomicWrite(path, desired, 0o755);
        await chmod(path, 0o755);
      }
    }
  } catch (error) {
    await rollback();
    throw error;
  }
  return { state: { ...next, commands: { ...settings, receipts } }, rollback };
};
