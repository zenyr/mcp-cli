import {
  UsageError,
  type ExtensionCommand,
  type ExtensionContext,
  type ToolResult,
} from "@mcp-cli/core";
import { header, missingSection, renderDoc, renderHits, renderItems, renderProps } from "./render";
import {
  ShapeError,
  decodeApiItem,
  decodeDoc,
  decodeHits,
  decodeItems,
  decodeProps,
  payload,
} from "./shapes";
import { FIELDS, type UpstreamTool } from "./upstream";

type Call = { tool: UpstreamTool; result: ToolResult };
type Caller = {
  /** Calls an upstream tool and records it for `--json` and raw fallbacks. */
  soft: (tool: UpstreamTool, input: Record<string, unknown>) => Promise<ToolResult>;
  /** Like `soft`, but stops the workflow and shows the upstream error when the tool fails. */
  must: (tool: UpstreamTool, input: Record<string, unknown>) => Promise<unknown>;
};

/** An upstream tool error that the workflow returns unchanged. */
class UpstreamFailure extends Error {
  override name = "UpstreamFailure";
  result: ToolResult = { content: [] };
}
const failure = (result: ToolResult): UpstreamFailure =>
  Object.assign(new UpstreamFailure("Upstream tool failed"), { result });

const textResult = (text: string, isError = false): ToolResult => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError } : {}),
});
const rawResult = (calls: Call[], json: boolean): ToolResult => {
  const [only] = calls;
  if (only && calls.length === 1) return only.result;
  if (json)
    return {
      content: [],
      structuredContent: Object.fromEntries(calls.map(({ tool, result }) => [tool, result])),
    };
  return { content: calls.flatMap(({ result }) => result.content) };
};
const defined = (input: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
const count = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

const workflow =
  (steps: (input: Record<string, unknown>, call: Caller) => Promise<string>) =>
  async (input: Record<string, unknown>, context: ExtensionContext) => {
    const calls: Call[] = [];
    const soft = async (tool: UpstreamTool, args: Record<string, unknown>) => {
      const result = await context.callTool(tool, defined(args));
      calls.push({ tool, result });
      return result;
    };
    const must = async (tool: UpstreamTool, args: Record<string, unknown>) => {
      const result = await soft(tool, args);
      if (result.isError) throw failure(result);
      return payload(result, tool);
    };
    try {
      const output = await steps(input, { soft, must });
      return { result: context.json ? rawResult(calls, true) : textResult(output) };
    } catch (error) {
      if (error instanceof UpstreamFailure)
        return { result: context.json ? rawResult(calls, true) : error.result };
      if (!(error instanceof ShapeError)) throw error;
      context.io.writeError(
        `mantine: unrecognized upstream response (${error.message}); showing raw output`,
      );
      return { result: rawResult(calls, context.json) };
    }
  };

const HOOK = /^[uU]se[A-Z]/;
const withProps = new Set(["component", "hook"]);

const search = workflow(async (input, { must }) => {
  const read = count(input.read);
  const limit = count(input.limit) ?? 8;
  const query = { query: input.query, kind: input.kind, package: input.package, limit };
  const hits = decodeHits(await must("search_docs", query));
  const list = renderHits(hits);
  if (read === undefined) return list;
  const hit = hits[read - 1];
  if (!hit) throw new UsageError(`--read ${read} is past the last result (${hits.length})`);
  const doc = decodeDoc(await must("get_item_doc", { name: hit.id, section: hit.section }));
  return `${list}\n\n---\n\n${renderDoc(doc, undefined, hit.section) ?? missingSection(doc, hit.section ?? "")}`;
});

const resolveName = async (name: string, { soft }: Caller): Promise<string> => {
  if (!HOOK.test(name)) return name;
  const result = await soft("get_api", { symbol: name });
  return result.isError ? name : decodeApiItem(payload(result, "get_api")).id;
};

const get = workflow(async (input, call) => {
  const [base = "", anchor] = (text(input.ref) ?? "").split("#", 2);
  const section = anchor || text(input.section);
  if (anchor && input.section !== undefined)
    throw new UsageError("Use ref#section or a section argument, not both");
  if (section && input.full) throw new UsageError("Use a section or --full, not both");
  if (input.props && (section || input.full))
    throw new UsageError("--props cannot be combined with a section or --full");
  const name = await resolveName(base, call);
  if (input.props) {
    const props = decodeProps(await call.must("get_item_props", { name, kind: input.kind }));
    return `${header(props.item, base)}\n\n${renderProps(props, true)}`;
  }
  const docInput = { name, kind: input.kind, section, full: input.full };
  const doc = decodeDoc(await call.must("get_item_doc", docInput));
  if (section || input.full) {
    const view = renderDoc(doc, base, section);
    if (view === undefined) throw failure(textResult(missingSection(doc, section ?? ""), true));
    return view;
  }
  const outline = renderDoc(doc, base);
  if (doc.mode !== "outline" || outline === undefined)
    throw new ShapeError(`get_item_doc.mode: expected "outline", got "${doc.mode}"`);
  if (!withProps.has(doc.item.kind)) return outline;
  const props = decodeProps(await call.must("get_item_props", { name: doc.item.id }));
  return `${outline}\n\n${renderProps(props, false)}`;
});

const list = workflow(async (input, { must }) =>
  renderItems(decodeItems(await must("list_items", input))),
);

const searchFields = FIELDS.search_docs;
const docFields = FIELDS.get_item_doc;

export const commands: ExtensionCommand[] = [
  {
    path: ["search"],
    kind: "workflow",
    summary: "Rank documentation sections; --read N also prints the Nth result's body",
    details:
      "Rows are `rank. id#section  Name › heading  [kind]` plus a one-line lead; pass the id#section to mantine get. Results tie often, so read the list before choosing --read.",
    examples: [
      'mantine search "validate a form with zod" --package @mantine/form',
      'mantine search "validate a form with zod" --package @mantine/form --read 2',
      'mantine search "sticky header" --kind hook --limit 5',
    ],
    inputSchema: {
      type: "object",
      properties: {
        query: searchFields.query,
        kind: searchFields.kind,
        package: searchFields.package,
        limit: {
          ...searchFields.limit,
          description: "Maximum number of results (default 8, max 100)",
        },
        read: {
          type: "integer",
          minimum: 1,
          description: "Also print the body of the result at this rank (1-based)",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    run: search,
  },
  {
    path: ["get"],
    kind: "workflow",
    summary: "Read an item: outline with props or signature, one section, or the full page",
    details:
      "ref is an id, a name, a hook or type symbol, or id#section from search. Without a section, components and hooks also show props or the signature. A note line appears when upstream resolved the ref to a different item.",
    examples: [
      "mantine get Button",
      "mantine get form-schema-validation#zod",
      "mantine get useForm",
      "mantine get core-button loading-state",
      "mantine get Button --props",
    ],
    inputSchema: {
      type: "object",
      properties: {
        ref: {
          type: "string",
          minLength: 1,
          description: 'Item id, name or symbol; "id#section" opens one section',
        },
        section: docFields.section,
        kind: docFields.kind,
        full: docFields.full,
        props: {
          type: "boolean",
          description: "Print only props, the signature or the API section pointer",
        },
      },
      required: ["ref"],
      additionalProperties: false,
    },
    run: get,
  },
  {
    path: ["list"],
    kind: "workflow",
    summary: "List documentation items by kind, nav group, category, package or text",
    examples: [
      "mantine list --kind hook",
      "mantine list --package @mantine/dates --limit 50",
      "mantine list modal",
    ],
    inputSchema: {
      type: "object",
      properties: FIELDS.list_items,
      additionalProperties: false,
    },
    run: list,
  },
];
