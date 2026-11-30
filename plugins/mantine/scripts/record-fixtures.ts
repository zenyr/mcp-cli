// Records raw upstream responses through the pinned server and writes their key/type skeleton.
import { join } from "node:path";
import { FIXTURE_CASES } from "../test/cases";
import { skeleton } from "../test/skeleton";
import { UPSTREAM } from "../src/upstream";

const dir = join(import.meta.dir, "..", "test", "fixtures");
const root = join(import.meta.dir, "..", "..", "..");
const check = process.argv.includes("--check");

const record = async (tool: string, input: Record<string, unknown>): Promise<unknown> => {
  const args = ["bun", "run", "cli", "mantine", "call", tool, "--input", JSON.stringify(input)];
  const child = Bun.spawn([...args, "--json", "--allow-repeat"], { cwd: root, stdout: "pipe" });
  const text = await new Response(child.stdout).text();
  await child.exited;
  return JSON.parse(text);
};

const results: Record<string, unknown> = {};
for (const { id, tool, input } of FIXTURE_CASES) results[id] = await record(tool, input);
const shapes = `${JSON.stringify({ version: UPSTREAM.version, shapes: skeleton(results) }, null, 2)}\n`;
const shapesFile = join(dir, "shapes.json");
if (check) {
  const current = await Bun.file(shapesFile)
    .text()
    .catch(() => "");
  if (current !== shapes) {
    await Bun.write(join(dir, "shapes.next.json"), shapes);
    console.error("Upstream response shapes changed; diff test/fixtures/shapes.next.json");
    process.exit(1);
  }
  console.log("Upstream response shapes match test/fixtures/shapes.json");
} else {
  for (const [id, result] of Object.entries(results))
    await Bun.write(join(dir, `${id}.json`), `${JSON.stringify(result, null, 2)}\n`);
  await Bun.write(shapesFile, shapes);
  console.log(`Recorded ${Object.keys(results).length} fixtures from ${UPSTREAM.version}`);
}
