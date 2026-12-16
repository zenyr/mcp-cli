const rotateBytes = 256 * 1024;
const stderrBytes = 4 * 1024;

export type LifecycleRecorder = (event: string, fields?: Record<string, unknown>) => Promise<void>;

const append = async (directory: string, path: string, line: string) => {
  await tjs.makeDir(directory, { recursive: true });
  const size = await tjs.stat(path).then(
    (info) => info.size,
    () => 0,
  );
  if (size > rotateBytes) await tjs.rename(path, `${path}.1`);
  const file = await tjs.open(path, "a", 0o600);
  try {
    await file.write(new TextEncoder().encode(line));
  } finally {
    await file.close();
  }
};

/** Appends JSON lines to the app cache in order, and never rejects. */
export const createLifecycleLog = (app: DesktopApp): LifecycleRecorder => {
  const directory = app.paths.cache;
  const path = `${directory}/lifecycle.log`;
  let queue = Promise.resolve();
  return (event, fields = {}) => {
    const line = `${JSON.stringify({ at: new Date().toISOString(), pid: tjs.pid, event, ...fields })}\n`;
    queue = queue.then(() => append(directory, path, line)).catch(() => undefined);
    return queue;
  };
};

export const daemonExitFields = (
  daemonPid: number,
  exit: { status: { exit_status: number; term_signal: string | null }; stderr: string },
) => ({
  daemonPid,
  exitStatus: exit.status.exit_status,
  signal: exit.status.term_signal,
  stderr: exit.stderr.slice(-stderrBytes),
});

export const describeEvent = (event: unknown): Record<string, string> => {
  const reason =
    event && typeof event === "object" && "reason" in event
      ? event.reason
      : event && typeof event === "object" && "error" in event
        ? event.error
        : event;
  return reason instanceof Error
    ? { name: reason.name, message: reason.message, stack: (reason.stack ?? "").slice(0, 4000) }
    : { message: String(reason) };
};
