import { UsageError } from "@mcp-cli/core";

const switches = new Set(["--json", "--help", "--help=full", "-h", "--allow-repeat"]);
const booleans = new Set(["--full", "--props", "--no-full", "--no-props"]);
const sources = new Set(["--input", "--input-file"]);

/** Positional fields per command; the last field of search and list joins extra words. */
const positional: Record<string, { fields: string[]; join: boolean }> = {
  search: { fields: ["query"], join: true },
  list: { fields: ["query"], join: true },
  get: { fields: ["ref", "section"], join: false },
};

/** Rewrites positional arguments of search, get and list into their flags. */
export const normalizeArgv = (argv: string[]): string[] => {
  let start = 0;
  while (start < argv.length) {
    const token = argv[start] ?? "";
    if (switches.has(token) || token.startsWith("--workspace=")) start++;
    else if (token === "--workspace" || token === "-w") start += 2;
    else break;
  }
  const spec = positional[argv[start] ?? ""];
  if (!spec) return argv;
  const output = argv.slice(0, start + 1);
  const values: string[] = [];
  const flags = new Set<string>();
  let literal = false;
  for (let index = start + 1; index < argv.length; index++) {
    const token = argv[index];
    if (token === undefined) continue;
    if (!literal && token === "--") {
      literal = true;
      continue;
    }
    if (literal || !token.startsWith("-") || token === "-") {
      values.push(token);
      continue;
    }
    output.push(token);
    const flag = token.split("=")[0] ?? token;
    flags.add(flag);
    if (switches.has(token) || token.includes("=")) continue;
    const next = argv[index + 1];
    if (booleans.has(flag)) {
      if (next === "true" || next === "false") output.push(argv[++index] ?? "");
      continue;
    }
    if (next === undefined || next.startsWith("--"))
      throw new UsageError(`Missing value for ${flag}`);
    output.push(next);
    index++;
  }
  if (!values.length) return output;
  if ([...sources].some((source) => flags.has(source)))
    throw new UsageError("Use positional arguments or --input, not both");
  const { fields, join } = spec;
  if (!join && values.length > fields.length)
    throw new UsageError(`Too many arguments: ${values.slice(fields.length).join(" ")}`);
  const assigned = join ? [values.join(" ")] : values;
  assigned.forEach((value, index) => {
    const field = fields[index] ?? "";
    if (flags.has(`--${field}`))
      throw new UsageError(`Use a positional ${field} or --${field}, not both`);
    output.push(`--${field}=${value}`);
  });
  return output;
};
