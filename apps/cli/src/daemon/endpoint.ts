import { homedir } from "node:os";
import { join } from "node:path";
import { chmod, rm } from "node:fs/promises";

export const daemonDirectory = (env: Record<string, string | undefined>) =>
  env.MCP_CLI_DAEMON_DIR || join(env.HOME || homedir(), ".mcp-cli", "daemon");
export const daemonSocket = (directory: string) => join(directory, "daemon.sock");

export const restrictDaemonSocket = async (directory: string) => {
  // Windows inherits access control from the containing directory.
  if (process.platform !== "win32") await chmod(daemonSocket(directory), 0o600);
};

export const removeDaemonSocket = (directory: string) =>
  rm(daemonSocket(directory), { force: true });
