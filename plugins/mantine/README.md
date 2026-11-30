# Mantine

`mantine` wraps the official [`@mantine/mcp-server`](https://www.npmjs.com/package/@mantine/mcp-server).
It has three commands: `search`, `get` and `list`. Together they replace the five upstream tools. The
upstream tools stay reachable through `mantine call <tool>`. The service needs no account or API key.

## Setup

The plugin needs no Node.js, `npx` or network install at run time. `package.json` pins
`@mantine/mcp-server` 9.8.3 as a dependency, and `src/server.ts` starts it. Release builds bundle that
entry into `server.mjs` through `runtimeEntries`, and the packaged CLI runs it with `--plugin-runtime`.
In a checkout, `bun install` fetches the package and the CLI runs `src/server.ts` with Bun.

The server downloads the documentation index from `https://mantine.dev/mcp` on its first call. Start the
mcp-cli daemon or the desktop app to keep one server and its index between calls.

## Commands

```sh
mantine search "validate a form with zod" --package @mantine/form
mantine search "validate a form with zod" --package @mantine/form --read 2
mantine get Button                       # outline, section slugs and props
mantine get useForm                      # hooks resolve through get_api first
mantine get form-schema-validation#zod   # one section, id#section from search
mantine get core-button loading-state    # the same, as two arguments
mantine get Button --props               # props or signature only
mantine get core-space --full            # the whole page
mantine list --kind hook
```

Each command removes one step that an agent did by hand with the upstream tools:

| Command           | Upstream calls                    | Removed step                                            |
| ----------------- | --------------------------------- | ------------------------------------------------------- |
| `get <Name>`      | `get_item_doc` + `get_item_props` | A second call for props after the outline               |
| `get use…`        | `get_api` + the above             | Choosing between `get_api` and `get_item_doc` for hooks |
| `search --read N` | `search_docs` + `get_item_doc`    | Copying an id and slug into the next call               |
| `id#section` refs | none                              | Splitting a search row into `name` and `section`        |

The search ranking is upstream's. The best section is often not rank 1, so `--read` has no default.

## Output

Plain output drops the index fields that upstream repeats in every response, such as `searchText`,
`headings` and `llmUrl`. Search rows read `rank. id#section  Name › heading  [kind]`, followed by the
first prose sentence of the snippet. Props are grouped by their source component. A `note:` line appears
when upstream resolved a ref to an item with a different id or name, for example `form` to `form-actions`.

`--json` returns the raw upstream results. A command that calls more than one tool returns them as
`structuredContent` keyed by tool name.

If a response does not match the decoders in `src/shapes.ts`, the command prints the raw upstream output.
It also writes `mantine: unrecognized upstream response (<tool>.<field path>: …)` to stderr.

## Updating the upstream server

1. Change `UPSTREAM.version` in `src/upstream.ts` and the `@mantine/mcp-server` version in
   `package.json`, then run `bun install`.
2. Run `bun run generate mantine`, then review the `src/tools.json` diff.
3. Run `bun run --cwd plugins/mantine fixtures`, then review the `test/fixtures/shapes.json` diff.
4. Run `bun run --cwd plugins/mantine test`.
   - `test/upstream.test.ts` fails when the two versions differ, and on a new, removed or changed tool input. Copy the change into
     `FIELDS`/`REQUIRED`, then decide which command exposes it.
   - `test/shapes.test.ts` fails when a recorded response no longer decodes. The message names the tool
     and the field path.

Upstream reads its data from the unversioned `https://mantine.dev/mcp`, so the data can change without a
new npm release. Run `bun run --cwd plugins/mantine fixtures --check` to compare the live response shapes
with `test/fixtures/shapes.json`. When the shapes differ, the script writes `test/fixtures/shapes.next.json`.
