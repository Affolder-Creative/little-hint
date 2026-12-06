import { createHash } from "node:crypto";

/** Also accepts persisted pre-digest identities for comparison during upgrade. */
export function priceIdentity(value: string) {
  return /^sha256:[a-f0-9]{64}$/.test(value)
    ? value
    : `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

export function priceIdentityPart(value: unknown): string | number {
  if (value == null) return "";
  if (
    (typeof value === "string" && value.length <= 512) ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return value;
  throw new Error("Product identity cannot be verified");
}
