# Suno plugin

Connects to [Suno's official MCP server](https://suno.com/mcp) using OAuth.
Run these commands from the repository root:

```sh
bun run cli login suno
bun run generate suno
bun run cli suno --help
```

Sign in to Suno and approve access in the browser when prompted.
No API key is required. Generation uses your Suno account's credits, and songs
are saved to your Suno library.

## Commands

```sh
suno account usage
suno library list --limit 10
suno library search --query jazz
suno audio create --description "A mellow jazz instrumental" --instrumental \
  --idempotency-key "$(uuidgen)"
suno audio wait --id <clip-id>
suno audio get --id <clip-id>
suno audio download --id <clip-id>
suno voice list
suno visuals models
```

Use `bun run cli suno` in place of `suno` when running from source without the
service command on PATH. All 63 tools in the captured server catalog have mapped
commands; `suno methods` lists them. Original tool names remain available through
`suno call <tool-name>`. Use `--help=full` for the server's full instructions and
`--input` or `--input-file` for nested objects.

Simple generation takes `--description`; custom generation takes `--lyrics` and
`--style`. Do not combine `--description` with `--style`. Omit `--model` to use
your plan's default. Creation commands require `--idempotency-key`. Use a new key
for each creation. Reuse a key only to retry a call whose result never arrived.
Only enable `--max-mode` when you intend to spend extra credits.

## Studio workflow

These commands cover what suno.com's Studio does for a finished song:

```sh
suno audio analysis --id <clip-id>          # BPM, key, beats, sections (free)
suno audio lyrics-alignment --id <clip-id>  # word timings (free)
suno audio listen --id <clip-id> --question "Arrangement by section?"
suno audio listen-wait --id <listen-id>     # free; five open questions max
suno audio midi --id <clip-id>              # multi-track MIDI URL, 10 credits
suno audio stem create --id <clip-id> --mode two   # 10 credits; twelve is 50
suno audio stem get --id <clip-id> --group-id <stemgrp-id>
```

- Analysis and alignment answer `processing` on the first read. Read them
  again until `status` is `complete`.
- `audio midi` needs a Premier plan. A song already transcribed is free again,
  and so is a stem from Get Stems.
- Each stem split makes two takes. Every stem is a new song in your library.
- Shape generation with `--controls.weirdness`, `--controls.style_influence`
  (0–1) and `--controls.variety` (0–4). They need the `controls.advanced`
  feature that `account usage` lists.
- Play a MIDI score: `midi upload create` -> send the file ->
  `midi upload complete` -> `audio create --midi-upload-id <id>`.
- Extend a song with `audio extension create --id <id> --continue-at <s>`.
  The result holds only the continuation, so join the chain with
  `audio full-song --id <last-extension-id>`.

The server has no tools for Studio's multitrack timeline, such as section
replace, crop or fade. Use suno.com for those edits.

Downloads return a URL. If a download returns `requires_credit`, obtain approval
before repeating it with `--confirm`. Upload tools can return a browser uploader;
the CLI does not render embedded MCP apps or automatically upload `@path` values.
Visuals and other plan-restricted tools remain subject to the account's grants.

See the [common usage guide](../../apps/cli/README.md) and
[plugin development guide](../README.md).
