import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));

const events = async (directory: string) =>
  (await readFile(join(directory, "lifecycle.log"), "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

// A real process proves SIGHUP now stops the daemon gracefully and records the reason.
test.skipIf(process.platform === "win32")(
  "a real daemon records SIGHUP as its stop reason and cleans up",
  async () => {
    const directory = await mkdtemp(join(tmpdir(), "mcp-daemon-lifecycle-"));
    const daemonDirectory = join(directory, "daemon");
    const daemon = Bun.spawn(
      [process.execPath, "apps/cli/src/main.ts", "daemon", "start", "--json"],
      {
        cwd: root,
        env: {
          ...process.env,
          HOME: directory,
          XDG_CONFIG_HOME: directory,
          MCP_CLI_DAEMON_DIR: daemonDirectory,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    try {
      await daemon.stdout.getReader().read();
      daemon.kill("SIGHUP");
      expect(await daemon.exited).toBe(0);
      const log = await events(daemonDirectory);
      expect(log.map((entry) => entry.event)).toEqual(["start", "stop", "stopped"]);
      expect(log[1]).toMatchObject({ reason: "signal:SIGHUP", pid: daemon.pid });
      await expect(readFile(join(daemonDirectory, "owner"))).rejects.toThrow();
    } finally {
      if (daemon.exitCode === null) daemon.kill("SIGTERM");
      await daemon.exited;
      await rm(directory, { recursive: true, force: true });
    }
  },
);

test("the process host reports a fatal error and then exits with status 1", async () => {
  const script = `
    import { processHost } from "./apps/cli/src/host.ts";
    processHost.onExit((code) => console.log("exit", code));
    processHost.onFatal((event, error) => console.log(event, error.message));
    setTimeout(() => { throw new Error("boom"); });
  `;
  const child = Bun.spawn([process.execPath, "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(await child.exited).toBe(1);
  expect(await new Response(child.stdout).text()).toBe("uncaughtException boom\nexit 1\n");
});
