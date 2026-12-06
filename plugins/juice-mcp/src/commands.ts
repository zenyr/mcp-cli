import type { CommandCustomization, QuickstartEntry } from "@mcp-cli/core";

const at = (path: string, summary?: string, examples?: string[]): CommandCustomization => ({
  path: path.split(" "),
  ...(summary && { summary }),
  ...(examples && { examples }),
});
const ID = "gen_8Kq2mZt4Rw9xLp3VbN7cHd1F";

export const commands: Record<string, CommandCustomization> = {
  create_generation: {
    ...at("generation create", "Start a design from a brief; spends credits", [
      'juice-mcp generation create --prompt "A landing page for a family bakery in Lisbon"',
      'juice-mcp generation create --prompt "Pricing page in the same style" --reference_ids \'["gen_8Kq2mZt4Rw9xLp3VbN7cHd1F"]\'',
      'juice-mcp generation create --prompt "A portfolio for a ceramicist" --count 3',
    ]),
    rules: [
      "Each design spends credits; check account get first and state the cost before large --count runs.",
      "Without --idempotency_key the CLI derives one from the input and UTC hour, so a retry replays the same job.",
      "For another take on an identical brief within the hour, pass a different --seed or a new --idempotency_key.",
      "A failed job replays as failed within the same hour; retry it with a new --idempotency_key.",
    ],
  },
  wait_for_generation: {
    ...at("generation wait", "Wait up to 55s for a design; repeat while timed_out is true", [
      `juice-mcp generation wait --id ${ID}`,
    ]),
    rules: ["Use --ids with a JSON array to wait for every design from one --count create."],
  },
  get_generation_download_url: {
    ...at("generation download-url", "Mint a private, expiring URL for the finished HTML", [
      `juice-mcp generation download-url --id ${ID}`,
    ]),
    rules: [
      'Download html_url to disk (curl -fsSL "<html_url>" -o juice.html) rather than retyping HTML.',
      "Each call mints a new URL; a repeat inside the guard window needs --allow-repeat.",
    ],
  },
  get_generation_html: at("generation html", "Print the finished page's HTML inline", [
    `juice-mcp generation html --id ${ID}`,
  ]),
  get_generation: at("generation get", "Show status, stages, usage and hosted images", [
    `juice-mcp generation get --id ${ID} --include_artifacts`,
  ]),
  list_generations: at("generation list", "List recent generations", [
    "juice-mcp generation list --status completed --limit 10",
  ]),
  cancel_generation: at("generation cancel", "Cancel a pending or processing design"),
  delete_generation: at("generation delete", "Delete a design and its hosted images"),
  share_generation: at("generation share create", "Create a public share link", [
    `juice-mcp generation share create --id ${ID}`,
  ]),
  get_generation_share: at("generation share get", "Show the public share link"),
  unshare_generation: at("generation share delete", "Revoke the public share link"),
  get_account: at("account get", "Show the account, credits and limits", ["juice-mcp account get"]),
  list_models: at("model list", "List models and aliases such as juice-latest", [
    "juice-mcp model list",
  ]),
};

export const groups: Record<string, string> = {
  generation: "Create, wait for, download and manage designs",
  "generation share": "Public share links for a design",
  account: "Account, credits and limits",
  model: "Available Juice models",
};

export const quickstart: QuickstartEntry[] = [
  {
    command: 'generation create --prompt "A landing page for a bakery"',
    summary: "Start a design",
  },
  { command: `generation wait --id ${ID}`, summary: "Wait until it completes" },
  { command: `generation download-url --id ${ID}`, summary: "Get the HTML download URL" },
];

export const skill = [
  "Discover: juice-mcp --help -> <group> --help -> <group> <command> --help=full.",
  "Juice answers a brief with one finished HTML page; treat it as the design and build from it 1:1.",
  "Keep the brief close to the user's words and facts; do not add styles they did not ask for.",
  "Flow: generation create -> generation wait (repeat while timed_out) -> generation download-url -> curl html_url.",
  "One look = one call; extend more screens from its CSS, or pass --reference_ids for a new anchor.",
  "--count (max 4) gives several directions; wait for each data[].id with --ids.",
  "Creates are idempotent per input and UTC hour; vary --seed or --idempotency_key for a fresh take or after a failed job.",
  "402 INSUFFICIENT_FUNDS: no job was made; send the user to the billing URL in error.details.",
  "429 TOO_MANY_REQUESTS: 12 jobs already run; wait a few seconds and retry.",
  "REQUEST_NOT_ALLOWED: the brief or an image broke policy; change the brief.",
].join("\n");
