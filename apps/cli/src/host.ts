import { Context, Effect, Layer } from "effect";
import { createInterface } from "node:readline";
import { readSecret } from "./secret";

export type Env = Record<string, string | undefined>;
export type TerminationSignal = "SIGINT" | "SIGTERM" | "SIGHUP";
export type FatalEvent = "uncaughtException" | "unhandledRejection";

/** Process I/O the CLI may touch; only the process layer below reads Node or Bun globals. */
export type Host = {
  env: Env;
  cwd: string;
  /** True when stderr is a terminal, so a login may launch a local browser. */
  stderrIsTTY?: boolean;
  /** Writes text verbatim and resolves once it is flushed. */
  write: (text: string) => Promise<void>;
  writeError: (text: string) => void;
  readStdin: () => Promise<string>;
  /** Feeds each stdin line to the handler, calls `onEnd` when stdin closes, and returns the unsubscribe. */
  onStdinLine: (handler: (line: string) => void, onEnd?: () => void) => () => void;
  /** Prompts without echo on a terminal, or reads piped stdin. */
  readSecret: (prompt: string) => Promise<string>;
  /** Registers a termination handler and returns its removal. */
  onTermination: (
    signals: TerminationSignal[],
    handler: (signal: TerminationSignal) => void,
  ) => () => void;
  /** Returns the current parent process id, which changes when the parent exits. */
  parentPid: () => number;
  /** Observes a fatal error before the process exits with status 1, and returns the removal. */
  onFatal: (handler: (event: FatalEvent, error: unknown) => void) => () => void;
  /** Observes the exit code synchronously at process exit, and returns the removal. */
  onExit: (handler: (code: number) => void) => () => void;
};

export class CliHost extends Context.Service<CliHost, Host>()("mcp-cli/CliHost") {}

/** Prints one line to stdout the way console.log would. */
export const printLine = (text: string): Effect.Effect<void, never, CliHost> =>
  Effect.flatMap(CliHost, (host) => Effect.promise(() => host.write(`${text}\n`)));

/** Prints one line to stderr the way console.error would. */
export const printError = (text: string): Effect.Effect<void, never, CliHost> =>
  Effect.map(CliHost, (host) => host.writeError(`${text}\n`));

const onStdinLine = (handler: (line: string) => void, onEnd?: () => void): (() => void) => {
  const lines = createInterface({ input: process.stdin, terminal: false });
  lines.on("line", handler);
  if (onEnd) lines.on("close", onEnd);
  return () => {
    if (onEnd) lines.off("close", onEnd);
    lines.close();
    process.stdin.pause();
  };
};

// A reader that closes stdout early, such as `head`, ends output quietly the way console.log did.
const closedPipe = (error: unknown): boolean =>
  typeof error === "object" && error !== null && "code" in error && error.code === "EPIPE";
process.stdout.on("error", (error) => {
  if (!closedPipe(error)) throw error;
});

const writeStdout = (text: string): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const settle = (error?: unknown) => (error && !closedPipe(error) ? reject(error) : resolve());
    try {
      process.stdout.write(text, settle);
    } catch (error) {
      settle(error);
    }
  });

/** The real process: environment, working directory, stdio and signals. */
export const processHost: Host = {
  env: process.env,
  cwd: process.cwd(),
  stderrIsTTY: Boolean(process.stderr.isTTY),
  // Bun truncates piped console.log output at 64 KiB once process.stdout exists.
  write: writeStdout,
  writeError: (text) => void process.stderr.write(text),
  readStdin: () => Bun.stdin.text(),
  onStdinLine,
  readSecret,
  onTermination: (signals, handler) => {
    const listeners = signals.map((signal) => [signal, () => handler(signal)] as const);
    for (const [signal, listener] of listeners) process.once(signal, listener);
    return () => {
      for (const [signal, listener] of listeners) process.removeListener(signal, listener);
    };
  },
  parentPid: () => process.ppid,
  onFatal: (handler) => {
    const listeners = (["uncaughtException", "unhandledRejection"] as const).map(
      (event) =>
        [
          event,
          (error: unknown) => {
            handler(event, error);
            process.exit(1);
          },
        ] as const,
    );
    for (const [event, listener] of listeners) process.on(event, listener);
    return () => {
      for (const [event, listener] of listeners) process.removeListener(event, listener);
    };
  },
  onExit: (handler) => {
    process.on("exit", handler);
    return () => void process.removeListener("exit", handler);
  },
};

export const processHostLayer: Layer.Layer<CliHost> = Layer.succeed(CliHost, processHost);
