import { createHash } from "node:crypto";
import { canonicalize } from "@mcp-cli/core";

export const CREATE_TOOL = "create_generation";
export const KEY_FIELD = "idempotency_key";
export const KEY_PREFIX = "mcp-cli-";
// Juice remembers keys forever, so a time bucket keeps a later identical brief from replaying an old design.
export const BUCKET_MS = 60 * 60 * 1000;

/** Derives a stable key from the brief and the current UTC hour so a retried create replays instead of charging again. */
export const idempotencyKey = (input: Record<string, unknown>, now: number): string => {
  const { [KEY_FIELD]: _omitted, ...brief } = input;
  const digest = createHash("sha256")
    .update(JSON.stringify(canonicalize({ brief, bucket: Math.floor(now / BUCKET_MS) })))
    .digest("hex");
  return `${KEY_PREFIX}${digest.slice(0, 48)}`;
};

/** Fills in an idempotency key for creates that do not bring their own. */
export const withIdempotencyKey = (
  tool: string,
  input: Record<string, unknown>,
  now: number,
): void => {
  if (tool !== CREATE_TOOL || input[KEY_FIELD] !== undefined) return;
  input[KEY_FIELD] = idempotencyKey(input, now);
};
