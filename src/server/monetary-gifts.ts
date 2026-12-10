import { checkReviewedListMode } from "./list-policy";
import { syncMonetarySpending } from "./spending";
import { z } from "zod";
import type {
  Actor,
  Item,
  MonetaryPlan,
  MonetaryProgress,
  State,
} from "../shared/model";
import { dateHasElapsed } from "../shared/list-dates";
import {
  archived,
  canShop,
  controls,
  getItem,
  name,
  recipient,
} from "./domain-access";
import {
  checkRevision,
  fail,
  id,
  revision,
  stamp,
  touch,
} from "./domain-common";
import { resolveShoppingContext } from "./shopping-context";

const cents = z.number().int().min(0).max(100000000);
export function monetaryCanShare(
  s: State,
  p: Pick<MonetaryPlan, "recipientIds" | "exchangeId">,
) {
  return (
    (!p.exchangeId ||
      !!s.exchanges.find((e) => e.id === p.exchangeId)?.revealGivenGivers) &&
    p.recipientIds.length > 0 &&
    p.recipientIds.every((id) =>
      s.people.some(
        (person) =>
          person.id === id && !!(person.userId || person.guardians.length),
      ),
    )
  );
}
export function monetaryReceiptVisible(s: State, p: MonetaryPlan) {
  if (!p.givenCents) return false;
  const exchange = s.exchanges.find((e) => e.id === p.exchangeId);
  if (
    exchange &&
    (exchange.status !== "drawn" ||
      !exchange.assignments.some(
        ([g, r]) =>
          g === p.giverId &&
          p.recipientIds.length === 1 &&
          r === p.recipientIds[0],
      ))
  )
    return false;
  if (
    p.exchangeId &&
    !(
      s.exchanges.find((e) => e.id === p.exchangeId)?.revealGivenGivers ??
      p.exchangeRevealGivenGivers
    )
  )
    return false;
  if (!p.listId) return p.shared;
  const policy = s.lists.find((l) => l.id === p.listId) ?? p;
  return (
    policy.mode === "transparent" ||
    policy.mode === "after-giving" ||
    dateHasElapsed(policy.revealAfter, policy.timeZone)
  );
}
export function monetaryReceivedRows(s: State, a: Actor) {
  return (s.monetaryPlans ?? [])
    .filter(
      (p) =>
        monetaryReceiptVisible(s, p) &&
        !p.hiddenBy.includes(a.id) &&
        p.recipientIds.some((r) => controls(s, a, r)),
    )
    .map((p) => ({
      id: p.id,
      title: p.title,
      giverNames: [
        p.giverId
          ? (s.people.find((v) => v.id === p.giverId)?.name ?? "Giver")
          : name(s, p.ownerId),
      ],
      valueCents: p.givenCents,
    }));
}
export function monetaryProgress(
  s: State,
  a: Actor,
  i: Item,
): MonetaryProgress | undefined {
  if (!i.monetary) return;
  const own = recipient(s, a, i);
  const list = s.lists.find((l) => l.id === i.listId);
  const plansVisible =
    !own ||
    list?.mode === "transparent" ||
    dateHasElapsed(list?.revealAfter, list?.timeZone);
  const givenVisible = plansVisible || list?.mode === "after-giving";
  if (!givenVisible) return;
  const plans = (s.monetaryPlans ?? []).filter(
    (p) =>
      p.itemId === i.id &&
      p.gift.type === i.monetary!.type &&
      p.gift.merchant === i.monetary!.merchant &&
      [...p.recipientIds].sort().join() === [...i.recipientIds].sort().join() &&
      (!p.exchangeId ||
        (!own && p.ownerId === a.id) ||
        (own && monetaryReceiptVisible(s, p))),
  );
  return {
    plannedCents: plansVisible
      ? plans.reduce(
          (n, p) => n + (own && p.exchangeId ? 0 : p.plannedCents),
          0,
        )
      : null,
    givenCents: plans.reduce(
      (n, p) => n + (!own || monetaryReceiptVisible(s, p) ? p.givenCents : 0),
      0,
    ),
  };
}
export function monetaryPlans(s: State, a: Actor) {
  return (s.monetaryPlans ?? [])
    .filter((p) => p.ownerId === a.id)
    .map(({ hiddenBy: _hiddenBy, ...p }) => ({
      ...p,
      canShare: monetaryCanShare(s, p),
      gift: (() => {
        const i = s.items.find((i) => i.id === p.itemId);
        return i && canShop(s, a, i) && i.monetary ? { ...i.monetary } : p.gift;
      })(),
      mode: s.lists.find((l) => l.id === p.listId)?.mode ?? p.mode,
      sourceAvailable: (() => {
        const i = s.items.find((i) => i.id === p.itemId);
        return !!i && canShop(s, a, i) && !archived(s, i);
      })(),
      recipientNames: p.recipientIds.map(
        (r) => s.people.find((v) => v.id === r)?.name ?? "Recipient",
      ),
      progress: (() => {
        const i = s.items.find((i) => i.id === p.itemId);
        return i && canShop(s, a, i) ? monetaryProgress(s, a, i) : undefined;
      })(),
    }));
}
export function monetaryCommand(s: State, a: Actor, raw: unknown) {
  const p = z
    .object({
      itemId: id,
      id: id.optional(),
      revision: revision.optional(),
      plannedCents: cents,
      givenCents: cents,
      bought: z.boolean(),
      costCents: cents.nullable(),
      share: z.boolean().default(false),
      title: z.string().trim().min(1).max(300),
      recipientIds: z.array(id),
      exchangeId: id.optional(),
      giverId: id.optional(),
      exchangeRecipientId: id.optional(),
      ordinary: z.boolean().optional(),
      expectedListMode: z
        .enum(["surprise", "transparent", "after-giving"])
        .optional(),
      allowExtra: z.boolean().default(false),
    })
    .parse(raw);
  s.monetaryPlans ??= [];
  const old = p.id
    ? s.monetaryPlans.find((v) => v.id === p.id && v.ownerId === a.id)
    : undefined;
  if (p.id && !old) fail(404, "Gift plan not found.");
  if (old) checkRevision(old, p.revision ?? 0);
  if (!old && p.plannedCents === 0 && p.givenCents === 0)
    fail(400, "Enter an amount to plan or record as Given.");
  const item = old
    ? s.items.find((i) => i.id === old.itemId)
    : getItem(s, a, p.itemId);
  if (!old && (!item?.monetary || !canShop(s, a, item) || archived(s, item)))
    fail(404, "Gift is unavailable for planning.");
  if (old && old.itemId !== p.itemId)
    fail(400, "A gift plan cannot change wishes.");
  if (
    old &&
    p.plannedCents > old.plannedCents &&
    (!item || !canShop(s, a, item) || archived(s, item))
  )
    fail(409, "This wish is no longer available for new plans.");
  if (item) checkReviewedListMode(s, item, p.expectedListMode);
  const context = old ? undefined : resolveShoppingContext(s, a, item!, p);
  const recipients =
    old?.recipientIds ??
    (context ? [context.exchangeRecipientId] : item!.recipientIds);
  if (
    p.share &&
    JSON.stringify([...p.recipientIds].sort()) !==
      JSON.stringify([...recipients].sort())
  )
    fail(409, "The recipients changed. Review sharing again.");
  if (
    p.share &&
    !monetaryCanShare(s, {
      recipientIds: recipients,
      exchangeId: old?.exchangeId ?? context?.exchangeId,
    })
  )
    fail(
      409,
      "Sharing needs connected recipients and permission under this gift’s privacy settings.",
    );
  const target = item?.monetary?.targetCents;
  const progress = item && monetaryProgress(s, a, item);
  if (
    target &&
    progress &&
    p.plannedCents > (old?.plannedCents ?? 0) &&
    !p.allowExtra &&
    progress.givenCents +
      (progress.plannedCents ?? 0) -
      (old?.plannedCents ?? 0) +
      p.plannedCents >
      target
  )
    fail(
      409,
      "This plan exceeds the goal. Review the total and choose to allow extra giving.",
    );
  const list = s.lists.find((l) => l.id === item?.listId);
  const record: MonetaryPlan = old ?? {
    ...stamp(),
    itemId: item!.id,
    ownerId: a.id,
    title: item!.listId ? item!.title : p.title,
    recipientIds: [...recipients],
    listId: item!.listId,
    mode: list?.mode,
    revealAfter: list?.revealAfter ?? undefined,
    timeZone: list?.timeZone,
    gift: { ...item!.monetary! },
    plannedCents: 0,
    givenCents: 0,
    bought: false,
    costCents: null,
    shared: false,
    hiddenBy: [],
    history: [],
    exchangeId: context?.exchangeId,
    giverId: context?.giverId,
    exchangeRevealGivenGivers: s.exchanges.find(
      (e) => e.id === context?.exchangeId,
    )?.revealGivenGivers,
  };
  record.history.push({
    at: new Date().toISOString(),
    plannedCents: record.plannedCents,
    givenCents: record.givenCents,
  });
  record.plannedCents = p.plannedCents;
  record.givenCents = p.givenCents;
  record.bought = record.gift.type === "gift-card" && p.bought;
  record.costCents =
    p.costCents ??
    (record.gift.type === "money" && p.givenCents > 0 ? p.givenCents : null);
  record.shared = p.share;
  if (!record.listId) record.title = p.title;
  touch(record);
  if (!old) s.monetaryPlans.push(record);
  syncMonetarySpending(s, a, record.id);
  return { ok: true };
}
