import { isRecord } from "@mcp-cli/core";

const typeOf = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

const walk = (value: unknown, path: string, into: Map<string, Set<string>>): void => {
  const types = into.get(path) ?? new Set<string>();
  types.add(typeOf(value));
  into.set(path, types);
  if (Array.isArray(value)) for (const entry of value) walk(entry, `${path}[]`, into);
  else if (isRecord(value))
    for (const [key, entry] of Object.entries(value)) walk(entry, `${path}.${key}`, into);
};

const payload = (result: unknown): unknown => {
  const block = isRecord(result) && Array.isArray(result.content) ? result.content[0] : undefined;
  const text = isRecord(block) && typeof block.text === "string" ? block.text : undefined;
  if (text === undefined) return result;
  try {
    return { isError: isRecord(result) && result.isError === true, json: JSON.parse(text) };
  } catch {
    return { isError: isRecord(result) && result.isError === true, text: "string" };
  }
};

/** Key paths and value types of each recorded response, so field renames show as small diffs. */
export const skeleton = (
  results: Record<string, unknown>,
): Record<string, Record<string, string>> =>
  Object.fromEntries(
    Object.entries(results)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, result]) => {
        const into = new Map<string, Set<string>>();
        walk(payload(result), "$", into);
        const entries = [...into].map(([path, types]) => [path, [...types].sort().join("|")]);
        return [id, Object.fromEntries(entries.sort(([a = ""], [b = ""]) => a.localeCompare(b)))];
      }),
  );
