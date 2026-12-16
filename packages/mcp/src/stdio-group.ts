import { spawn, type ChildProcess } from "node:child_process";
import { ReadBuffer, serializeMessage, type Transport } from "@modelcontextprotocol/client";
import { getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";

export type StdioGroupParameters = {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
};

const running = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;

const signalGroup = (child: ChildProcess, signal: NodeJS.Signals) => {
  if (!child.pid || !running(child)) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    // The group already exited between the check and the signal.
  }
};

const exitedWithin = (child: ChildProcess, ms: number) =>
  new Promise<void>((resolve) => {
    if (!running(child)) return resolve();
    const timer = setTimeout(resolve, ms);
    timer.unref();
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Stdio transport whose server leads its own process group, so a signal sent to the server's group never reaches the host. */
export const stdioGroupTransport = (params: StdioGroupParameters): Transport => {
  const buffer = new ReadBuffer();
  let child: ChildProcess | undefined;
  const transport: Transport = {
    start: () =>
      new Promise((resolve, reject) => {
        if (child) throw new Error("Stdio transport already started");
        const started = spawn(params.command, params.args ?? [], {
          env: { ...getDefaultEnvironment(), ...params.env },
          cwd: params.cwd,
          stdio: ["pipe", "pipe", "inherit"],
          detached: true,
        });
        child = started;
        started.once("error", (error) => {
          reject(error);
          transport.onerror?.(error);
        });
        started.once("spawn", () => resolve());
        started.once("close", () => {
          if (child === started) child = undefined;
          transport.onclose?.();
        });
        started.stdin?.on("error", (error) => transport.onerror?.(error));
        started.stdout?.on("error", (error) => transport.onerror?.(error));
        started.stdout?.on("data", (chunk: Buffer) => {
          buffer.append(chunk);
          drain();
        });
      }),
    send: (message) =>
      new Promise((resolve) => {
        const stdin = child?.stdin;
        if (!stdin) throw new Error("Not connected");
        if (stdin.write(serializeMessage(message))) resolve();
        else stdin.once("drain", resolve);
      }),
    close: async () => {
      const closing = child;
      child = undefined;
      if (closing) {
        closing.stdin?.end();
        await exitedWithin(closing, 2000);
        signalGroup(closing, "SIGTERM");
        await exitedWithin(closing, 2000);
        signalGroup(closing, "SIGKILL");
      }
      buffer.clear();
    },
  };
  const drain = () => {
    for (;;) {
      try {
        const message = buffer.readMessage();
        if (message === null) return;
        transport.onmessage?.(message);
      } catch (error) {
        transport.onerror?.(error instanceof Error ? error : new Error(String(error)));
      }
    }
  };
  return transport;
};
