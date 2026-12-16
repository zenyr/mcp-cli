import { formatOutput } from "@mcp-cli/runtime";
import { UsageError } from "@mcp-cli/core";
import { Effect } from "effect";
import { attempt } from "../attempt";
import { CliHost, printLine, type Host } from "../host";
import { daemonRequest, daemonStatus } from "./client";
import { prepareOwnership } from "./ownership";
import { daemonDirectory } from "./endpoint";
import { describeError, recordLifecycle } from "./lifecycle-log";
import { startDaemon } from "./server";

const parentPollMs = 5000;

type Recorder = (event: string, fields?: Record<string, unknown>) => void;

// Records once when the parent exits, which shows whether the app died before the daemon.
export const watchParent = (
  host: Pick<Host, "parentPid">,
  parent: number,
  record: Recorder,
  pollMs = parentPollMs,
) =>
  Effect.gen(function* () {
    while (host.parentPid() === parent) yield* Effect.sleep(pollMs);
    record("parent-exited", { parent, current: host.parentPid() });
  });

// Serves until a termination signal or an IPC stop, and records why the daemon stopped.
const serve = (directory: string, ready: Effect.Effect<void, never, CliHost>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const host = yield* CliHost;
      const record: Recorder = (event, fields) => recordLifecycle(directory, event, fields);
      const daemon = yield* Effect.acquireRelease(
        attempt(() => startDaemon(directory)),
        (owned) => Effect.ignore(attempt(() => owned.stop())),
      );
      const parent = host.parentPid();
      record("start", { parent });
      let reason = "ipc-stop";
      const terminated = Promise.withResolvers<void>();
      const removers = [
        host.onTermination(["SIGTERM", "SIGINT", "SIGHUP"], (signal) => {
          reason = `signal:${signal}`;
          terminated.resolve();
        }),
        host.onFatal((event, error) => record(event, describeError(error))),
        host.onExit((code) => record("exit", { code })),
      ];
      yield* Effect.addFinalizer(() => Effect.sync(() => removers.forEach((remove) => remove())));
      yield* Effect.forkScoped(watchParent(host, parent, record));
      yield* ready;
      yield* Effect.promise(() => Promise.race([terminated.promise, daemon.stopRequested]));
      record("stop", { reason });
      yield* attempt(() => daemon.stop()).pipe(
        Effect.tapError((error) => Effect.sync(() => record("stop-failed", describeError(error)))),
      );
      record("stopped");
    }),
  );

export const daemonCommand = (argv: string[]): Effect.Effect<void, unknown, CliHost> =>
  Effect.gen(function* () {
    const host = yield* CliHost;
    const json = argv.includes("--json");
    const args = argv.filter((arg) => arg !== "--json");
    const write = (value: unknown) => printLine(json ? JSON.stringify(value) : formatOutput(value));
    const [action, ...rest] = args;
    if (rest.length || !action || !["start", "status", "reset", "stop", "recover"].includes(action))
      return yield* Effect.fail(
        new UsageError("Usage: mcp-cli daemon <start|status|reset|stop|recover>"),
      );
    const directory = daemonDirectory(host.env);
    if (action === "recover") return yield* attempt(() => prepareOwnership(directory));
    if (action === "start")
      return yield* serve(directory, write({ event: "ready", pid: process.pid }));
    const result = yield* attempt(() =>
      action === "status" ? daemonStatus(directory) : daemonRequest(action, {}, directory),
    );
    yield* write(result);
  });
