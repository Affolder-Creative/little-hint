import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const testKey = randomBytes(32);
const format = /^[a-f0-9]{32}\.[a-f0-9]{64}$/;

/** Fresh previews use a random nonce so equality cannot reveal private changes.
 * Only mutation paths may pass a submitted token to reuse its nonce. */
export function reviewToken(scope: string, state: unknown, submitted?: string) {
  const nonce =
    submitted && format.test(submitted)
      ? submitted.slice(0, 32)
      : randomBytes(16).toString("hex");
  const mac = createHmac("sha256", reviewSecret())
    .update(JSON.stringify([scope, nonce, state]))
    .digest("hex");
  return `${nonce}.${mac}`;
}

export function reviewTokenMatches(
  submitted: string | undefined,
  expected: string,
) {
  return (
    !!submitted &&
    format.test(submitted) &&
    timingSafeEqual(Buffer.from(submitted), Buffer.from(expected))
  );
}

/** Stable only for acknowledgements that must survive refreshes. Unlike public
 * hashes, a keyed fingerprint cannot be tested against guessed private state.
 * Do not use it for previews where equality itself exposes hidden changes. */
export function privateStateFingerprint(scope: string, state: unknown) {
  return createHmac("sha256", reviewSecret())
    .update(JSON.stringify([scope, state]))
    .digest("hex");
}

function reviewSecret() {
  const secret =
    process.env.BETTER_AUTH_SECRET ??
    (process.env.NODE_ENV === "test" ? testKey : undefined);
  if (!secret) throw new Error("Review tokens require BETTER_AUTH_SECRET.");
  return secret;
}
