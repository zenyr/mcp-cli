# Juice plugin

Provides tool definitions and command mappings for the [Juice](https://tryjuice.ai/llms.txt) MCP server.
Juice answers a design brief with one finished HTML page and its hosted images.
Run these commands from the repository root.

```sh
bun run cli login juice-mcp
bun run generate juice-mcp
bun run cli juice-mcp --help
```

`JUICE_API_KEY` (`ms_live_...`) takes precedence over stored OAuth tokens. Use `JUICE_MCP_URL` to override the server URL.

## Typical flow

```sh
juice-mcp generation create --prompt "A landing page for a family bakery in Lisbon"
juice-mcp generation wait --id <gen-id>          # repeat while timed_out is true
juice-mcp generation download-url --id <gen-id>  # then curl -fsSL "<html_url>" -o juice.html
```

## Idempotency keys

`generation create` spends credits.
When `--idempotency_key` is omitted, the plugin derives one from the input and the current UTC hour.
A retry of the same create in that hour replays the original job instead of charging again, including after `--allow-repeat`.
For another take on an identical brief, pass a different `--seed` or your own `--idempotency_key`.
A failed job replays as failed under the same key, so retry it with a new `--idempotency_key`.
Juice remembers keys for good, even after the job is deleted; the hour bucket is what lets an identical brief run again later.
A retry that crosses the hour boundary gets a new key and starts a new job.

See the [common usage guide](../../apps/cli/README.md) and [plugin development guide](../README.md).
