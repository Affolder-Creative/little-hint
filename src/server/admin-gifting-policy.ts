import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Actor, State } from "../shared/model";
import { isAdmin, controls, groupAccess } from "./domain-access";
import { listCanEdit } from "./co-management";
import { fail, touch } from "./domain-common";
import { syncEventLists } from "./domain";
import { readState, transact } from "./db";
import { accountFingerprint } from "./closed-accounts";
import {
  privateStateFingerprint,
  reviewToken,
  reviewTokenMatches,
} from "./review-token";

const target = z.object({
  kind: z.enum(["lists", "group-events"]),
  id: z.string().uuid(),
  mode: z.enum(["surprise", "transparent", "after-giving"]),
});
export function policyOverrideTarget(
  s: State,
  a: Actor,
  p: z.infer<typeof target>,
) {
  if (!isAdmin(s, a)) fail(403, "App administration access is required.");
  const row = (p.kind === "lists" ? s.lists : s.groupEvents).find(
    (r) => r.id === p.id && !r.deletedAt,
  );
  if (
    !row ||
    ("ownerIds" in row
      ? !!row.groupEventId || !listCanEdit(s, a, row)
      : !groupAccess(s, a, row.groupId))
  )
    fail(404, "Gifting settings are not available.");
  return row;
}
export function reviewPolicyOverride(
  s: State,
  a: Actor,
  raw: unknown,
  submitted?: string,
) {
  const p = target.parse(raw);
  const row = policyOverrideTarget(s, a, p);
  if (row.mode === p.mode) fail(400, "Choose a different gifting mode.");
  const lists =
    p.kind === "lists"
      ? s.lists.filter((l) => l.id === p.id)
      : s.lists.filter((l) => l.groupEventId === p.id);
  const recipient = lists.some((l) =>
    l.ownerIds.some((id) => controls(s, a, id)),
  );
  const removeSchedule = p.mode === "after-giving" && !!row.revealAfter;
  const policy = (r: typeof row) => [
    r.id,
    r.mode,
    r.policyRevision ?? 0,
    r.revealAfter,
    r.timeZone,
    r.revealExchangeGivers,
  ];
  const token = reviewToken(
    "gifting-policy",
    {
      actor: a.id,
      target: p,
      policy: policy(row),
      recipient,
      lists: lists
        .map((l) => [policy(l), l.ownerIds])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    },
    submitted,
  );
  return {
    token,
    name: row.name,
    oldMode: row.mode,
    newMode: p.mode,
    recipient,
    removeSchedule,
    event: p.kind === "group-events",
  };
}
export function applyPolicyOverride(s: State, a: Actor, raw: unknown) {
  const p = target
    .extend({
      token: z.string(),
      reason: z.string().trim().min(1).max(500),
      confirmation: z.literal("OVERRIDE"),
      confirmRecipient: z.boolean().default(false),
      confirmScheduleRemoval: z.boolean().default(false),
    })
    .parse(raw);
  const review = reviewPolicyOverride(s, a, p, p.token);
  if (!reviewTokenMatches(p.token, review.token))
    fail(409, "Gifting settings changed. Review the admin override again.");
  if (review.recipient && !p.confirmRecipient)
    fail(
      400,
      "Confirm that this changes gifting privacy for you or a profile you manage.",
    );
  if (review.removeSchedule && !p.confirmScheduleRemoval)
    fail(400, "Confirm removal of the gift summary schedule and access.");
  const row = policyOverrideTarget(s, a, p);
  row.mode = p.mode;
  row.policyRevision = (row.policyRevision ?? 0) + 1;
  row.policyOverride = { oldMode: review.oldMode, newMode: p.mode };
  if (review.removeSchedule) {
    row.revealAfter = null;
    row.revealExchangeGivers = false;
  }
  touch(row);
  if (!("ownerIds" in row)) syncEventLists(s, row);
  const affected = new Map(
    s.lists
      .filter((l) =>
        p.kind === "lists" ? l.id === p.id : l.groupEventId === p.id,
      )
      .map((l) => [l.id, l]),
  );
  // Keep the latest policy after source deletion or loss of source access.
  // These are disclosure snapshots; quantities, payments and gift identity stay intact.
  for (const r of s.reservations) {
    const listId =
      s.items.find((i) => i.id === r.itemId)?.listId ?? r.sourceListId;
    const list = listId ? affected.get(listId) : undefined;
    if (!list) continue;
    r.sourceListId = list.id;
    r.sourceListMode = list.mode;
    r.sourceRevealAfter = list.revealAfter ?? undefined;
    r.sourceTimeZone = list.timeZone;
    if (r.protectedReport)
      r.sourceReportRevealGivers = !!list.revealExchangeGivers;
  }
  for (const gift of s.receivedGifts) {
    const list =
      gift.automatic && gift.listId ? affected.get(gift.listId) : undefined;
    if (!list) continue;
    gift.mode = list.mode;
    gift.revealAfter = list.revealAfter ?? undefined;
    gift.timeZone = list.timeZone;
    if (gift.protectedReport)
      gift.reportRevealGivers = !!list.revealExchangeGivers;
  }
  return { p, review };
}
export function registerAdminGiftingPolicy(
  app: FastifyInstance,
  actor: (req: any) => Promise<Actor>,
) {
  app.post("/api/v1/admin/gifting-policy/review", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    return reviewPolicyOverride(await readState(), await actor(req), req.body);
  });
  app.post("/api/v1/admin/gifting-policy/override", async (req) => {
    const a = await actor(req);
    const targetInput = target.parse(req.body);
    const key = String(req.headers["idempotency-key"] ?? "");
    if (!key || key.length > 200) fail(400, "An idempotency key is required.");
    const requestHash = privateStateFingerprint(
      "gifting-policy-request",
      req.body,
    );
    return transact(async (s, tx) => {
      // Recheck both role and access even for a retry of a committed request.
      policyOverrideTarget(s, a, targetInput);
      const receiptKey = `policy:${key}`;
      const prior = await tx.execute(
        sql`SELECT request_hash FROM gift_override_receipt WHERE actor_hash=${accountFingerprint(a.id)} AND request_key=${receiptKey}`,
      );
      if (prior.rows.length) {
        if (prior.rows[0].request_hash !== requestHash)
          fail(409, "This request key was already used.");
        return { ok: true };
      }
      const { p, review } = applyPolicyOverride(s, a, req.body);
      await tx.execute(
        sql`INSERT INTO gifting_policy_audit(id,actor_hash,target_id,target_kind,old_mode,new_mode,reason,removed_schedule,recipient_override) VALUES (${randomUUID()},${accountFingerprint(a.id)},${p.id},${p.kind},${review.oldMode},${p.mode},${p.reason},${review.removeSchedule},${review.recipient})`,
      );
      await tx.execute(
        sql`INSERT INTO gift_override_receipt(actor_hash,request_key,request_hash) VALUES (${accountFingerprint(a.id)},${receiptKey},${requestHash})`,
      );
      return { ok: true };
    });
  });
}
