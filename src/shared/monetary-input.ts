import { z } from "zod";
const cents = z.number().int().min(0).max(100000000);
export const monetaryWishInput = z
  .object({
    type: z.enum(["money", "gift-card"]),
    merchant: z.string().trim().min(1).max(160).optional(),
    targetCents: cents.positive().nullable(),
  })
  .refine(
    (v) => v.type !== "gift-card" || !!v.merchant,
    "Name the gift card's store or service.",
  );
