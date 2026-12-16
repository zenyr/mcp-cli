import { mkdir, writeFile } from "node:fs/promises";
import { basename, join, normalize } from "node:path";
import { UsageError } from "@mcp-cli/core";
import { shellQuote } from "./commands";
import { readOptional, type MarketContext } from "./storage";

const windows = process.platform === "win32";

const normalizeDirectory = (value: string, home: string): string | undefined => {
  const expanded = value.replace(/^(?:~|\$HOME|\$\{HOME\})(?=[\\/]|$)/, home);
  if (!expanded || expanded.includes("$")) return undefined;
  const path = normalize(expanded);
  const trimmed = path.length > 1 ? path.replace(/[\\/]+$/, "") : path;
  return windows ? trimmed.toLowerCase() : trimmed;
};

const contains = (entries: readonly string[], directory: string, home: string): boolean => {
  const target = normalizeDirectory(directory, home);
  return entries.some(
    (entry) => target !== undefined && normalizeDirectory(entry, home) === target,
  );
};

export const pathStatus = (context: MarketContext, directory: string): boolean =>
  contains(
    (context.env.PATH ?? "").split(windows ? ";" : ":").filter(Boolean),
    directory,
    context.home,
  );

const unquote = (value: string): string => value.replace(/["']/g, "");

// Extracts directories that one shell configuration line adds to PATH.
const declaredEntries = (raw: string): string[] => {
  const line = raw
    .trim()
    .replace(/\s+#.*$/, "")
    .replace(/;$/, "");
  if (!line || line.startsWith("#")) return [];
  const assignment = /^(?:export\s+|typeset\s+-\w+\s+|declare\s+-\w+\s+)?PATH=(.*)$/.exec(line);
  if (assignment) return unquote(assignment[1] ?? "").split(":");
  const array = /^(?:typeset\s+-\w+\s+)?path=\((.*)\)$/.exec(line);
  if (array) return unquote(array[1] ?? "").split(/\s+/);
  const fish = /^(?:fish_add_path|set\s+(?:-\w+\s+)*(?:PATH|fish_user_paths))\s+(.*)$/.exec(line);
  if (fish)
    return unquote(fish[1] ?? "")
      .split(/\s+/)
      .filter((part) => !part.startsWith("-"));
  return [];
};

const profiles = (context: MarketContext): { target: string; related: string[] } => {
  const shell = basename(context.env.SHELL || "/bin/sh");
  const at = (...names: string[]) => names.map((name) => join(context.home, name));
  if (shell === "fish") {
    const [target = "", config = ""] = at(
      ".config/fish/conf.d/mcp-cli.fish",
      ".config/fish/config.fish",
    );
    return { target, related: [target, config] };
  }
  if (shell === "zsh") {
    const related = at(".zshenv", ".zprofile", ".zshrc", ".zlogin");
    return { target: join(context.home, ".zshrc"), related };
  }
  if (shell === "bash") {
    const target = join(context.home, process.platform === "darwin" ? ".bash_profile" : ".bashrc");
    return { target, related: at(".bash_profile", ".bashrc", ".profile") };
  }
  return { target: join(context.home, ".profile"), related: at(".profile") };
};

const declaredIn = async (
  files: readonly string[],
  directory: string,
  home: string,
): Promise<string | undefined> => {
  for (const file of files) {
    const text = (await readOptional(file)) ?? "";
    if (contains(text.split("\n").flatMap(declaredEntries), directory, home)) return file;
  }
  return undefined;
};

const installWindowsPath = async (context: MarketContext, directory: string): Promise<string> => {
  const script =
    "$p=[Environment]::GetEnvironmentVariable('Path','User'); $d=$env:MCP_CLI_BIN; if (($p -split ';') -notcontains $d) { [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';')+';'+$d), 'User') }";
  const child = Bun.spawn(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...context.env, MCP_CLI_BIN: directory },
    stdout: "ignore",
    stderr: "pipe",
  });
  const error = await new Response(child.stderr).text();
  if (await child.exited) throw new UsageError(`Could not update user PATH: ${error.trim()}`);
  return "사용자 PATH에 등록했습니다. 새 터미널을 열어 주세요.";
};

export const installPath = async (context: MarketContext, directory: string): Promise<string> => {
  if (pathStatus(context, directory)) return `${directory}는 이미 PATH에 있습니다.`;
  if (windows) return installWindowsPath(context, directory);
  const { target, related } = profiles(context);
  const declared = await declaredIn(related, directory, context.home);
  if (declared) return `${declared}에 이미 등록돼 있습니다. 새 터미널을 열어 주세요.`;
  const line = target.endsWith(".fish")
    ? `fish_add_path -- ${shellQuote(directory)}`
    : `export PATH=${shellQuote(directory)}:"$PATH"`;
  const existing = (await readOptional(target)) ?? "";
  await mkdir(join(target, ".."), { recursive: true, mode: 0o700 });
  await writeFile(
    target,
    `${existing}${existing.endsWith("\n") || !existing ? "" : "\n"}\n# MCP CLI service commands\n${line}\n`,
  );
  return `${target}에 등록했습니다. 새 터미널을 열어 주세요.`;
};
