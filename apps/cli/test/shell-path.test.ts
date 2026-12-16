import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installPath, pathStatus } from "../src/marketplace/shell-path";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

const home = async (shell = "/bin/zsh", path = "/usr/bin:/bin") => {
  const root = await mkdtemp(join(tmpdir(), "mcp-shell-path-"));
  roots.push(root);
  const bin = join(root, ".local/bin");
  return { root, bin, context: { home: root, env: { HOME: root, SHELL: shell, PATH: path } } };
};
const read = (path: string) => readFile(path, "utf8").catch(() => undefined);

const posix = process.platform !== "win32";

test.skipIf(!posix)(
  "a directory already on the process PATH leaves rc files untouched",
  async () => {
    const f = await home();
    const context = { ...f.context, env: { ...f.context.env, PATH: `/usr/bin:${f.bin}/` } };
    await writeFile(join(f.root, ".zshrc"), "# user\n");
    expect(await installPath(context, f.bin)).toContain("이미 PATH에 있습니다");
    expect(await read(join(f.root, ".zshrc"))).toBe("# user\n");
    expect(pathStatus(context, `${f.bin}/`)).toBe(true);
  },
);

test.skipIf(!posix)(
  "existing exports in another form or a related rc file count as registered",
  async () => {
    for (const [file, line] of [
      [".zshrc", 'export PATH="$HOME/.local/bin:$PATH"'],
      [".zshrc", "  export PATH=${HOME}/.local/bin/:$PATH  # mine"],
      [".zshrc", "path=(~/.local/bin $path)"],
      [".zprofile", 'PATH="$HOME/.local/bin":"$PATH"; export PATH'],
    ] as const) {
      const f = await home();
      await writeFile(join(f.root, file), `${line}\n`);
      expect(await installPath(f.context, f.bin)).toContain("이미 등록돼 있습니다");
      expect(await read(join(f.root, file))).toBe(`${line}\n`);
      if (file !== ".zshrc") expect(await read(join(f.root, ".zshrc"))).toBeUndefined();
    }
  },
);

test.skipIf(!posix)(
  "commented exports do not count and repeated installs change the rc once",
  async () => {
    const f = await home();
    await writeFile(join(f.root, ".zshrc"), '# export PATH="$HOME/.local/bin:$PATH"\n');
    expect(await installPath(f.context, f.bin)).toContain("등록했습니다");
    const once = await read(join(f.root, ".zshrc"));
    expect(await installPath(f.context, f.bin)).toContain("이미 등록돼 있습니다");
    expect(await read(join(f.root, ".zshrc"))).toBe(once);
    expect(once?.match(/# MCP CLI service commands/g)).toHaveLength(1);
  },
);

test.skipIf(!posix)("fish registration is idempotent and recognizes fish_add_path", async () => {
  const f = await home("/usr/bin/fish");
  await mkdir(join(f.root, ".config/fish"), { recursive: true });
  await writeFile(join(f.root, ".config/fish/config.fish"), "fish_add_path -g ~/.local/bin\n");
  expect(await installPath(f.context, f.bin)).toContain("이미 등록돼 있습니다");
  expect(await read(join(f.root, ".config/fish/conf.d/mcp-cli.fish"))).toBeUndefined();
  const other = join(f.root, "other");
  await installPath(f.context, other);
  await installPath(f.context, other);
  const text = await read(join(f.root, ".config/fish/conf.d/mcp-cli.fish"));
  expect(text?.match(/fish_add_path/g)).toHaveLength(1);
});
