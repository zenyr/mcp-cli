import { appendFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

const rotateBytes = 256 * 1024;

export const lifecycleLogPath = (directory: string): string => join(directory, "lifecycle.log");

export const describeError = (error: unknown): Record<string, string> =>
  error instanceof Error
    ? { name: error.name, message: error.message, stack: (error.stack ?? "").slice(0, 4000) }
    : { message: String(error) };

/** Appends one JSON line synchronously so the record survives an immediate process exit. */
export const recordLifecycle = (
  directory: string,
  event: string,
  fields: Record<string, unknown> = {},
): void => {
  const path = lifecycleLogPath(directory);
  try {
    if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > rotateBytes)
      renameSync(path, `${path}.1`);
    const line = { at: new Date().toISOString(), pid: process.pid, event, ...fields };
    appendFileSync(path, `${JSON.stringify(line)}\n`, { mode: 0o600 });
  } catch {
    // Diagnostics must never stop the daemon.
  }
};
