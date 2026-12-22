# Slack CLI

Use the official Slack MCP and Slack Web API from one CLI.
Commands use singular nouns: `channel`, `thread`, `message`, `reaction`, `file`.
Commands that both backends serve accept `--web` (default) or `--mcp`.
The remaining commands have one route and need no flag.
Web API and MCP routes do not fall back to each other on failure.

## Choosing a route

| Command       | `--web` (default)     | `--mcp`             |
| ------------- | --------------------- | ------------------- |
| channel read  | conversations.history | slack_read_channel  |
| thread read   | conversations.replies | slack_read_thread   |
| message send  | chat.postMessage      | slack_send_message  |
| reaction add  | reactions.add         | slack_add_reaction  |
| reaction list | reactions.get         | slack_get_reactions |

```sh
slack message send --channel-id C0123456789 --message '*Done*'
slack message send --channel-id C0123456789 --message '**Done**' --mcp
slack channel read --input '{"channel_id":"C0123456789","mcp":true}'
```

- Both routes share `--channel-id`, `--message-ts`, `--thread-ts`, `--message`, and `--emoji`.
- `--message` is Slack mrkdwn with `--web` and standard Markdown with `--mcp`.
- An option that the selected route does not support produces a usage error.
  For example, `--blocks` does not work with `--mcp`, and `--draft-id` requires `--mcp`.
- Flags cannot be mixed with `--input`; set `"mcp": true` inside the JSON object.
- A message URL works as `--channel-id` on both routes and supplies the message timestamp.
- A user ID as `--channel-id` targets that DM with `--mcp` only.

## JSON output

Both routes return the same core fields in `structuredContent` with `--json`:

| Command                   | Fields                                                               |
| ------------------------- | -------------------------------------------------------------------- |
| channel read, thread read | ok, via, channel, items (`ts`, `user`, `text`), next_cursor, partial |
| message send              | ok, via, channel, ts                                                 |
| reaction add              | ok, via, channel, ts                                                 |
| reaction list             | ok, via, channel, ts, reactions (`name`, `count`, `users`)           |

- `via` is `mcp` or `web`. Either route may add fields beyond this set.
- `channel read`, `thread read`, and `message search|context|fetch|unreads` print a summary on the Web API route:
  author, time, text, and short file, attachment, and reaction entries. With `--json`, `content` holds that summary and only `structuredContent` has every Slack field.
- With `--mcp`, `content` keeps the original server text.
- MCP returns messages as text, so file and thread annotations stay inside an item's `text`.
- MCP text that the CLI does not recognize returns `normalized: false` with the original in `raw`.

## Authentication and execution

See [Slack authentication](./AUTHENTICATION.md) for App-specific PKCE browser login,
token input, separate MCP/Web API settings, refresh behavior, and verification limits.

```sh
mcp-cli login slack
mcp-cli login slack --xoxb
slack auth check
slack auth whoami --xoxb
slack channel list --json
MCP_CLI_DAEMON=0 slack channel list --json
```

- Default authentication and `--xoxp` use the same user credentials and connection.
- The app displays `xoxp` and `xoxb` without a duplicate default entry.
- `--xoxb` selects separately stored bot credentials.
- Using both options together produces a usage error.
- `SLACK_MCP_TOKEN` and `SLACK_MCP_BOT_TOKEN` take precedence over their respective stored credentials.
- Do not pass tokens as command arguments.
- Execution prefers the daemon by default. If unavailable, the CLI switches to a direct connection before sending the request.
- `MCP_CLI_DAEMON=0` uses a direct connection for that command. `1` or an empty value uses the daemon.
- The daemon isolates connections by credentials and connection settings.
- Write requests do not retry automatically. Uncertain outcomes preserve duplicate-protection state.
- Read requests retry once only for `429` responses with `Retry-After: 0`.
- Every Web API request uses form encoding, like the official Slack SDK.
  Slack ignores JSON bodies on read methods such as `conversations.replies`.
- `schema <command path>` and `--help=full` print the current input schema.
- `methods --json` lists both MCP tools and Web API commands.

## Named inputs

All Web API commands expose named fields in help and input schemas.
Use flags or structured input without constructing an ordered `args` array:

```sh
slack message delete --channel-id C0123456789 --message-ts 1700000000.123456
slack message delete --input '{"channel_id":"C0123456789","message_ts":"1700000000.123456"}'
slack message search --query 'in:general deployment'
slack users get --users '["U0123456789","U9876543210"]'
```

A message URL can replace the channel and timestamp: `slack message delete --channel-id <url>`.
Existing positional arguments and `--args` remain supported.
Positional arguments retain their original slots when mixed with named fields.
Supplying the same field both ways produces a usage error.

## Web API commands and fixed call routes

Each command supports `--help` and `--json`.
`web.test.ts` checks mock HTTP routing for the following commands.
`Implemented/passed` does not indicate verification against live Slack calls.

| Command                 | Web API                                                        | Implementation/tests | Remaining differences and limits               |
| ----------------------- | -------------------------------------------------------------- | -------------------- | ---------------------------------------------- |
| channel list            | conversations.list                                             | Implemented/passed   | Filtering and sorting within collected results |
| channel me              | users.conversations                                            | Implemented/passed   | Token visibility applies                       |
| channel info            | conversations.info                                             | Implemented/passed   | Name resolution capped at 10,000 items         |
| channel search          | conversations.list                                             | Implemented/passed   | Filters a list, not server-side search         |
| channel join            | conversations.join                                             | Implemented/passed   | Name resolution capped at 10,000 items         |
| channel leave           | conversations.leave                                            | Implemented/passed   | Name resolution capped at 10,000 items         |
| users list              | users.list                                                     | Implemented/passed   | Retrieval limit applies                        |
| users get               | users.info                                                     | Implemented/passed   | Failures preserved per user                    |
| users search            | users.info or users.list                                       | Implemented/passed   | List searches use the retrieval limit          |
| users status get        | users.profile.get                                              | Implemented/passed   | Token visibility applies                       |
| users status set        | users.profile.set                                              | Implemented/passed   | Requires a user token                          |
| users status clear      | users.profile.set                                              | Implemented/passed   | Requires a user token                          |
| message search          | search.messages                                                | Implemented/passed   | User token and page-number pagination          |
| message fetch           | conversations.history or conversations.replies                 | Implemented/passed   | Returns only an exact ts match                 |
| channel read            | conversations.history                                          | Implemented/passed   | Preserves cursors and ranges                   |
| message context         | conversations.history or conversations.replies                 | Implemented/passed   | 10,000-item cap; reports missing ranges        |
| message send            | chat.postMessage                                               | Implemented/passed   | Posting policies apply                         |
| message post-ephemeral  | chat.postEphemeral                                             | Implemented/passed   | Same payload/blocks/dry-run options as send    |
| message delete          | chat.delete                                                    | Implemented/passed   | No automatic retries                           |
| message update          | chat.update                                                    | Implemented/passed   | Distinguishes omitted and empty values         |
| message reply           | chat.postMessage                                               | Implemented/passed   | Posting policies apply                         |
| thread read             | conversations.replies                                          | Implemented/passed   | Preserves cursors and ranges                   |
| message unreads         | users.conversations, conversations.info, conversations.history | Implemented/passed   | No mute filter; see below                      |
| message mark            | conversations.mark                                             | Implemented/passed   | Requires a user token                          |
| message pin             | pins.add                                                       | Implemented/passed   | No automatic retries                           |
| message unpin           | pins.remove                                                    | Implemented/passed   | No automatic retries                           |
| message pins            | pins.list                                                      | Implemented/passed   | No server cursor; local limit                  |
| reaction add            | reactions.add                                                  | Implemented/passed   | Removes surrounding emoji colons               |
| reaction remove         | reactions.remove                                               | Implemented/passed   | Removes surrounding emoji colons               |
| reaction list           | reactions.get                                                  | Implemented/passed   | Supports message URLs                          |
| attachment get          | files.info, authenticated HTTPS download                       | Implemented/passed   | Disabled by default; 5 MiB maximum             |
| usergroups list         | usergroups.list                                                | Implemented/passed   | No server cursor; local limit                  |
| usergroups get          | usergroups.list, usergroups.users.list                         | Implemented/passed   | ID or handle                                   |
| usergroups create       | usergroups.create                                              | Implemented/passed   | name required                                  |
| usergroups update       | usergroups.update                                              | Implemented/passed   | Sends changed fields only                      |
| usergroups users update | usergroups.users.update                                        | Implemented/passed   | Replaces all members                           |
| usergroups me list      | auth.test, usergroups.list, usergroups.users.list              | Implemented/passed   | Retrieves membership per group                 |
| usergroups me join      | auth.test, usergroups.users.list, usergroups.users.update      | Implemented/passed   | Concurrent modification risk                   |
| usergroups me leave     | auth.test, usergroups.users.list, usergroups.users.update      | Implemented/passed   | Rejects removal of the last member             |
| views publish           | views.publish                                                  | Implemented/passed   | Home views only                                |
| views clear             | views.publish                                                  | Implemented/passed   | Publishes empty home blocks                    |

## Migrating from the legacy Slack CLI

Input flags remain compatible: `--payload`, `--dry-run`, `--json`, `--xoxp`, and `--xoxb`.
`--json` output differs from the legacy CLI.
It prints a tool-result envelope, not the raw Slack response:

```json
{
  "content": [{ "type": "text", "text": "..." }],
  "structuredContent": { "ok": true, "message_ts": "..." }
}
```

- Read the Slack response from `structuredContent`.
- A dry run returns `{ ok, dry_run: true, method, payload }` with the normalized request.
- `post-ephemeral` responses also include `ephemeral: true` and `persistent_message: false`.
- `channels`, `messages`, and `reactions` commands still run as hidden aliases with unchanged inputs and outputs.
  Prefer the singular commands; the aliases do not appear in help listings.
- Check `which slack` when a helper expects another implementation. This package installs `slack` as `mcp-cli/bin/slack.ts`.

## Lists, search, and time

```sh
slack channel list --type private --query release --query-targets name,topic --sort popularity --limit 200
slack channel search release --limit 1000
slack users get U0123456789 U9876543210
slack channel read --channel-id C0123456789 --limit 50 --cursor '<cursor>'
slack message search deploy --after 1w --timezone Asia/Seoul --page 2
slack users status set :house: 'Working from home' --expiration today --timezone Asia/Seoul
```

- List results include `items`, `next_cursor`, and `partial`.
- APIs without cursors return `next_cursor: null`.
- `--limit` defaults to 100. The retrieval limit is not the total result count.
- Channel popularity sorting uses `num_members` from collected channels.
- Channel-name resolution scans up to 10,000 items. Reaching the cap and finding no match produce different errors.
- `users get` removes duplicate IDs. Partial failures are preserved per item.
- Message search uses `--limit` up to 100 and `--page`. It does not accept `--cursor`.
- `--im <conversation>` passes that DM conversation as an `in:` search condition.
- Search condition values are quoted and escaped. The user's base query retains Slack search syntax.
- `--after`, `--before`, and `--on` support `YYYY-MM-DD`, `1d`, `1w`, and `30d`.
- Relative dates use calendar dates in the specified IANA time zone.
- `today` means the next midnight in that time zone, accounting for DST transitions.
- Omitting status expiration sets no expiration.
- `message unreads` collects messages after `last_read` in joined channels.
- `--mentions-only` checks the actual body for `<@current-user-ID>`.
- The Web API does not reliably expose user mute settings. `--include-muted` produces a usage error.
- Unread results may include muted channels. Output states this limitation.
- Context retrieval reports `partial` and missing ranges when it reaches the cap.

## Reviewing and sending messages

```sh
slack message send --channel-id C0123456789 --message '**Deployment complete**' --blocks --dry-run --payload-out request.json
slack message send --payload @request.json
slack message update 'https://workspace.slack.com/archives/C0123456789/p1700000000123456' 'Updated content'
slack message reply 'https://workspace.slack.com/archives/C0123456789/p1700000000123456' 'Confirmed'
slack message post-ephemeral --dry-run --payload '{"channel":"C0123456789","user":"U0123456789","blocks":[...]}'
```

- `message send`, `reply`, `update`, and `post-ephemeral` share `--payload`, `--blocks`, `--attachments`, `--dry-run`, and `--payload-out`.
- Payload fields keep the Slack method's own names (`channel`, `ts`, `text`): `chat.postMessage`, `chat.update`, or `chat.postEphemeral`.
- `post-ephemeral` requires `user`. Its output adds `ephemeral: true` and `persistent_message: false`.
- `--input` accepts `blocks` and `attachments` as JSON arrays and `payload` as a JSON object.

- `--blocks <JSON>` accepts a Block Kit array.
- `--blocks` and `--blocks=true` convert Markdown text to Block Kit.
- Conversion handles headings, bold text, links, and reserved HTML characters. It is not a complete CommonMark renderer.
- `--blocks -` reads an array from stdin.
- `--attachments <JSON>` accepts an attachment array.
- `--payload JSON|-|@file` accepts a request object. Unsupported fields are rejected.
- Positional arguments or options that duplicate payload fields are rejected.
- Stdin can be used only once. Text and blocks cannot both come from stdin.
- When only blocks are provided, nested `text`, `title`, and `alt_text` values generate accessible fallback text.
  This covers `rich_text`, `markdown`, `plan`, and `task_card` blocks.
- Blocks that cannot produce fallback text require explicit text.
- `--dry-run` performs no writes. Resolving channel names may require read requests.
- `--payload-out` creates new files only. It never overwrites files.
- Reuse saved payload files with `message send --payload @file` or `message update --payload @file`.
- Updates preserve omitted fields. Empty strings and arrays clear existing content.
- Timestamps remain strings. URL parsing distinguishes a thread's parent from the target message.
- `SLACK_MCP_POST_CHANNEL_ALLOWLIST` and `SLACK_MCP_POST_CHANNEL_DENYLIST` accept comma-separated channel IDs.
- The policies apply to `message send` on both routes, `message reply`, and `message schedule`.
- When both policies exist, these commands require inclusion in the allowlist and absence from the denylist.
- A denylist containing DM channel IDs (`D...`) refuses user-ID targets; use the DM channel ID.
- The channel policies do not apply to `post-ephemeral`.

## Attachments and batches

```sh
SLACK_MCP_ATTACHMENT_TOOL=true slack attachment get F0123456789 --content
SLACK_MCP_ATTACHMENT_TOOL=true slack attachment get F0123456789 --save
slack batch 'channel list --limit 10' 'users list --limit 10' --stop-on-error=false
```

- `attachment get` is disabled by default.
- Enable it with `SLACK_MCP_ATTACHMENT_TOOL=true|1|yes` or `SLACK_MCP_ENABLED_TOOLS=attachment_get_data`.
- The default operation retrieves metadata. `--content` and `--save` are mutually exclusive.
- Downloads allow only HTTPS URLs on `files.slack.com` and `slack-files.com`.
- All redirects are rejected. Both Content-Length and actual received bytes are limited.
- Text output uses UTF-8, and binary output uses base64. Output includes MIME type and encoding.
- Storage directories use mode 0700, and randomly named files use 0600. Original filenames are not used as paths.
- File bodies are untrusted data.
- Batches run up to 50 commands sequentially without invoking a shell.
- Nested batches and invalid quoting or escaping are rejected.
- `--stop-on-error` and `--fail-on-error` default to true.
- Each item preserves its result, exit code, and elapsed time. Authentication is inherited or selected per item.
- Do not retry an entire batch when some items have succeeded.

## MCP-only commands

| Command          | Exact MCP tool           |
| ---------------- | ------------------------ |
| message schedule | slack_schedule_message   |
| message draft    | slack_send_message_draft |
| file read        | slack_read_file          |

`call <exact-tool-name>` calls MCP tools from the current generated schema.
`call web.<method>` calls statically defined Web API methods.
MCP connections use `SLACK_MCP_URL` or the default `https://mcp.slack.com/mcp`.
MCP file-read format and size limits follow the current server tool schema.
Web API attachment-get output formats and its 5 MiB cap are separate.

## Permissions and validation scope

- The Web API applies user and bot token scopes and channel membership.
- Status changes, message search, and marking messages as read require a user token.
- Permission errors preserve `error`, `needed`, and `provided`.
- MCP access is separate from the Web API's `search:read` permission.
- MCP schema refresh uses only tools exposed by the server for the current credentials.
- Tests do not send, edit, or delete real Slack messages.
- Tests use mock HTTP, mock MCP calls, and temporary credential storage.
- See the [validation record](VALIDATION.md) for platform builds and check results.

[Official Web API methods](https://docs.slack.dev/reference/methods/),
[Slack search syntax](https://slack.com/help/articles/202528808-Search-in-Slack),
[Common usage guide](../../apps/cli/README.md)
