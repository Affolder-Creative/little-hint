import {
  monetaryReceivedRows,
  monetaryReceiptVisible,
  monetaryCanShare,
} from "./monetary-gifts";
import { z } from "zod";
import type {
  Actor,
  State,
  ReceivedGift,
  ReceivedGiftView,
  Reservation,
} from "../shared/model";
import { controls, name, personVisible } from "./domain-access";
import {
  checkRevision,
  fail,
  id,
  revision,
  stamp,
  touch,
} from "./domain-common";
import { dateHasElapsed } from "../shared/list-dates";
import { reservationNeedsReview } from "./privacy-review";
import { netContribution } from "../shared/contribution-money";

const count = z.number().int().min(0).max(999);
const sourceKind = z.enum(["reservation", "purchase"]);
function exchangeReceiptMatches(gift: ReceivedGift, plan: Reservation) {
  return (
    gift.exchangeId === plan.exchangeId &&
    !!plan.exchangeRecipientId &&
    gift.recipientIds.length === 1 &&
    gift.recipientIds[0] === plan.exchangeRecipientId
  );
}
function exchangeDisclosure(s: State, exchangeId: string, snapshot?: boolean) {
  return (
    s.exchanges.find((e) => e.id === exchangeId)?.revealGivenGivers ??
    snapshot ??
    false
  );
}
export function receivedGiftVisible(s: State, gift: ReceivedGift) {
  const plan =
    gift.source === "reservation"
      ? s.reservations.find((r) => r.id === gift.sourceId)
      : undefined;
  const purchase =
    gift.source === "purchase"
      ? s.spendingRecords.find((r) => r.id === gift.sourceId)
      : undefined;
  if (
    !(plan?.givenQuantity ?? purchase?.givenQuantity ?? gift.givenQuantity) ||
    purchase?.voided
  )
    return false;
  if (plan && reservationNeedsReview(s, plan)) return false;
  // A pre-review snapshot cannot establish the exchange audience or giver.
  if (plan?.exchangeId && !exchangeReceiptMatches(gift, plan)) return false;
  const exchangeId = plan?.exchangeId ?? gift.exchangeId;
  if (
    exchangeId &&
    !exchangeDisclosure(
      s,
      exchangeId,
      plan?.sourceExchangeRevealGivenGivers ?? gift.exchangeRevealGivenGivers,
    )
  )
    return false;
  if (gift.protectedReport) {
    const list = s.lists.find((l) => l.id === gift.listId);
    const policy =
      list ??
      (plan
        ? { revealAfter: plan.sourceRevealAfter, timeZone: plan.sourceTimeZone }
        : gift);
    if (
      !(
        list?.revealExchangeGivers ??
        plan?.sourceReportRevealGivers ??
        gift.reportRevealGivers
      ) ||
      !dateHasElapsed(policy.revealAfter, policy.timeZone)
    )
      return false;
  }
  if (!gift.automatic) return gift.shared;
  const list = s.lists.find((l) => l.id === gift.listId);
  const policy = list ?? gift;
  return (
    policy.mode === "transparent" ||
    policy.mode === "after-giving" ||
    dateHasElapsed(policy.revealAfter, policy.timeZone)
  );
}
function setExchangeReceipt(s: State, gift: ReceivedGift, plan: Reservation) {
  if (!plan.exchangeId || !plan.exchangeRecipientId || !plan.giverId) return;
  gift.exchangeId = plan.exchangeId;
  gift.exchangeRevealGivenGivers = exchangeDisclosure(
    s,
    plan.exchangeId,
    plan.sourceExchangeRevealGivenGivers,
  );
  gift.recipientIds = [plan.exchangeRecipientId];
  gift.giverIds = [plan.giverId];
}
export function reconcileReviewedReceipt(s: State, plan: Reservation) {
  if (!plan.exchangeId) return;
  const gift = s.receivedGifts.find(
    (g) => g.source === "reservation" && g.sourceId === plan.id,
  );
  if (!gift) return;
  setExchangeReceipt(s, gift, plan);
  touch(gift);
}
function names(s: State, gift: ReceivedGift) {
  const ids = [...gift.giverIds];
  if (gift.source === "reservation")
    for (const c of s.contributions.filter(
      (c) =>
        c.reservationId === gift.sourceId &&
        c.status === "received" &&
        netContribution(c) > 0 &&
        (gift.automatic || c.recipientCreditConsent),
    ))
      ids.push(c.userId);
  return [...new Set(ids)].map(
    (giverId) =>
      s.people.find((p) => p.id === giverId)?.name ?? name(s, giverId),
  );
}
export function receivedGiftRows(s: State, a: Actor): ReceivedGiftView[] {
  return [
    ...monetaryReceivedRows(s, a),
    ...(s.receivedGifts ?? [])
      .filter(
        (g) =>
          receivedGiftVisible(s, g) &&
          !g.hiddenBy.includes(a.id) &&
          g.recipientIds.some((p) => controls(s, a, p)),
      )
      .map((g) => ({ id: g.id, title: g.title, giverNames: names(s, g) })),
  ];
}
export function receivedGifts(s: State, a: Actor, raw: unknown = {}) {
  const q = z
    .object({
      list: id.optional(),
      search: z.string().max(500).default(""),
      page: z.coerce.number().int().min(1).default(1),
    })
    .parse(raw);
  const allowed = q.list
    ? new Set(
        [...s.receivedGifts, ...(s.monetaryPlans ?? [])]
          .filter((g) => g.listId === q.list)
          .map((g) => g.id),
      )
    : undefined;
  const rows = receivedGiftRows(s, a).filter(
    (g) =>
      (!allowed || allowed.has(g.id)) &&
      `${g.title} ${g.giverNames.join(" ")}`
        .toLocaleLowerCase()
        .includes(q.search.toLocaleLowerCase()),
  );
  const page = Math.min(q.page, Math.max(1, Math.ceil(rows.length / 24)));
  return {
    rows: rows.slice((page - 1) * 24, page * 24),
    page,
    pageSize: 24,
    total: rows.length,
  };
}
function visibleRecipient(s: State, a: Actor, id: string) {
  const person = s.people.find((p) => p.id === id);
  return person && personVisible(s, a, person) ? person : undefined;
}

export function givingRecipientNames(s: State, a: Actor, ids: string[]) {
  return ids.map((id) => visibleRecipient(s, a, id)?.name ?? "Recipient");
}

export function sharedGifts(s: State, a: Actor) {
  return [
    ...s.monetaryPlans
      .filter((p) => p.ownerId === a.id && p.givenCents > 0)
      .map((p) => ({
        id: p.id,
        revision: p.revision,
        title: p.title,
        shared: p.shared,
        visible: monetaryReceiptVisible(s, p),
        automatic: !!p.listId,
        valueCents: p.givenCents,
        recipientNames: givingRecipientNames(s, a, p.recipientIds),
      })),
    ...(s.receivedGifts ?? [])
      .filter((g) => g.ownerId === a.id)
      .map((g) => ({
        id: g.id,
        revision: g.revision,
        title: g.title,
        shared: g.shared,
        visible: receivedGiftVisible(s, g),
        automatic: g.automatic,
        recipientNames: givingRecipientNames(s, a, g.recipientIds),
      })),
  ];
}
function context(
  s: State,
  a: Actor,
  sourceType: "reservation" | "purchase",
  sourceId: string,
) {
  const r =
    sourceType === "reservation"
      ? s.reservations.find(
          (r) => r.id === sourceId && r.buyerId === a.id && r.purchased > 0,
        )
      : s.spendingRecords.find(
          (r) =>
            r.id === sourceId &&
            r.ownerId === a.id &&
            r.kind === "purchase" &&
            !r.reservationId &&
            !r.monetaryPlanId &&
            !r.voided,
        );
  if (!r) fail(404, "Purchase not found.");
  const reservation =
    sourceType === "reservation"
      ? s.reservations.find((v) => v.id === sourceId)!
      : undefined;
  const item = reservation && s.items.find((i) => i.id === reservation.itemId);
  const recipients = reservation
    ? reservation.exchangeId
      ? reservation.exchangeRecipientId
        ? [reservation.exchangeRecipientId]
        : []
      : (item?.recipientIds ?? reservation.sourceRecipientIds ?? [])
    : (r as State["spendingRecords"][number]).recipientIds;
  const old = s.receivedGifts?.find(
    (g) => g.source === sourceType && g.sourceId === sourceId,
  );
  const listId = item?.listId ?? old?.listId ?? reservation?.sourceListId;
  const list = s.lists.find((l) => l.id === listId);
  const policy = list ?? {
    mode: reservation?.sourceListMode,
    revealAfter: reservation?.sourceRevealAfter,
    timeZone: reservation?.sourceTimeZone,
  };
  const canShare =
    (!reservation?.protectedReport ||
      (!!(
        list?.revealExchangeGivers ??
        reservation.sourceReportRevealGivers ??
        old?.reportRevealGivers
      ) &&
        dateHasElapsed(policy.revealAfter, policy.timeZone))) &&
    recipients.length > 0 &&
    recipients.every((id) =>
      s.people.some(
        (person) =>
          person.id === id && !!(person.userId || person.guardians.length),
      ),
    ) &&
    (!reservation ||
      (!reservationNeedsReview(s, reservation) &&
        (!reservation.exchangeId ||
          !!(
            s.exchanges.find((e) => e.id === reservation.exchangeId)
              ?.revealGivenGivers ??
            reservation.sourceExchangeRevealGivenGivers ??
            old?.exchangeRevealGivenGivers
          ))));
  return { r, reservation, recipients, old, listId, policy, canShare };
}
export function givingContext(s: State, a: Actor, raw: unknown) {
  const p = z.object({ id, source: sourceKind }).parse(raw);
  const c = context(s, a, p.source, p.id);
  const giverId =
    c.reservation?.exchangeId && c.reservation.giverId
      ? c.reservation.giverId
      : a.id;
  const giverIds = [
    giverId,
    ...s.contributions
      .filter(
        (v) =>
          v.reservationId === c.reservation?.id &&
          v.status === "received" &&
          netContribution(v) > 0 &&
          (!!c.listId || v.recipientCreditConsent),
      )
      .map((v) => v.userId),
  ];
  const guardianIds = [
    ...new Set(
      c.recipients.flatMap((id) => visibleRecipient(s, a, id)?.guardians ?? []),
    ),
  ];
  return {
    recipientIds: [...c.recipients],
    automatic: !!c.listId,
    willReveal:
      !!c.listId &&
      c.canShare &&
      (c.policy.mode === "after-giving" ||
        c.policy.mode === "transparent" ||
        dateHasElapsed(c.policy.revealAfter, c.policy.timeZone)),
    canShare: c.canShare,
    shared: !!c.old?.shared,
    title:
      c.old?.title ?? ("titleSnapshot" in c.r ? c.r.titleSnapshot : c.r.title),
    recipientNames: givingRecipientNames(s, a, c.recipients),
    giverNames: [...new Set(giverIds)].map(
      (id) => s.people.find((p) => p.id === id)?.name ?? name(s, id),
    ),
    guardianNames: guardianIds.flatMap((id) => {
      const guardian = s.people.find((p) => p.userId === id && !p.mergedIntoId);
      return guardian && personVisible(s, a, guardian) ? [guardian.name] : [];
    }),
  };
}
export const givingActions = [
  "buying.given",
  "received-gifts.update",
  "received-gifts.hide",
  "contributions.credit",
];
export function givingCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
) {
  s.receivedGifts ??= [];
  if (action === "contributions.credit") {
    const p = z.object({ id, revision, consent: z.boolean() }).parse(raw);
    const c =
      s.contributions.find((c) => c.id === p.id && c.userId === a.id) ??
      fail(404, "Contribution not found.");
    checkRevision(c, p.revision);
    c.recipientCreditConsent = p.consent;
    touch(c);
    return { ok: true };
  }
  if (action === "received-gifts.hide") {
    const p = z.object({ id }).parse(raw);
    const monetary = s.monetaryPlans?.find(
      (g) =>
        g.id === p.id &&
        monetaryReceiptVisible(s, g) &&
        g.recipientIds.some((r) => controls(s, a, r)),
    );
    if (monetary) {
      if (!monetary.hiddenBy.includes(a.id)) monetary.hiddenBy.push(a.id);
      touch(monetary);
      return { ok: true };
    }
    const g =
      s.receivedGifts.find(
        (g) =>
          g.id === p.id &&
          receivedGiftVisible(s, g) &&
          g.recipientIds.some((id) => controls(s, a, id)),
      ) ?? fail(404, "Gift not found.");
    if (!g.hiddenBy.includes(a.id)) g.hiddenBy.push(a.id);
    touch(g);
    return { ok: true };
  }
  if (action === "received-gifts.update") {
    const p = z
      .object({
        id,
        revision,
        title: z.string().trim().min(1).max(300),
        shared: z.boolean(),
      })
      .parse(raw);
    const monetary = s.monetaryPlans.find(
      (g) => g.id === p.id && g.ownerId === a.id && !g.listId,
    );
    if (monetary) {
      checkRevision(monetary, p.revision);
      if (p.shared && !monetaryCanShare(s, monetary))
        fail(
          409,
          "This gift cannot be shared under its current privacy settings.",
        );
      monetary.title = p.title;
      monetary.shared = p.shared;
      touch(monetary);
      return { ok: true };
    }
    const g =
      s.receivedGifts.find(
        (g) => g.id === p.id && g.ownerId === a.id && !g.automatic,
      ) ?? fail(404, "Shared gift not found.");
    checkRevision(g, p.revision);
    if (p.shared && !context(s, a, g.source, g.sourceId).canShare)
      fail(
        409,
        "This gift cannot be shared with its recipient under its current privacy settings.",
      );
    g.title = p.title;
    g.shared = p.shared;
    touch(g);
    return { ok: true };
  }
  const p = z
    .object({
      id,
      revision,
      source: sourceKind,
      givenQuantity: count,
      inHandQuantity: count.nullable(),
      share: z.boolean().default(false),
      recipientIds: z.array(id).optional(),
      title: z.string().trim().min(1).max(300).optional(),
    })
    .parse(raw);
  const { r, reservation, recipients, old, listId, policy, canShare } = context(
    s,
    a,
    p.source,
    p.id,
  );
  checkRevision(r, p.revision);
  const purchased = "purchased" in r ? r.purchased : r.quantity;
  if (p.givenQuantity + (p.inHandQuantity ?? 0) > purchased)
    fail(400, "Given and still in hand cannot exceed the quantity purchased.");
  if (
    p.share &&
    JSON.stringify([...(p.recipientIds ?? [])].sort()) !==
      JSON.stringify([...recipients].sort())
  )
    fail(409, "The recipients changed. Review sharing before trying again.");
  if (p.share && !canShare)
    fail(
      409,
      "Connect the recipient and check this gift's privacy settings before sharing gift history.",
    );
  r.givenQuantity = p.givenQuantity;
  r.inHandQuantity = p.inHandQuantity ?? 0;
  touch(r);
  if (!old && p.givenQuantity > 0 && recipients.length) {
    const giver =
      reservation?.exchangeId && reservation.giverId
        ? reservation.giverId
        : a.id;
    s.receivedGifts.push({
      ...stamp(),
      source: p.source,
      sourceId: p.id,
      ownerId: a.id,
      recipientIds: [...recipients],
      title:
        (!listId ? p.title : undefined) ??
        ("titleSnapshot" in r ? r.titleSnapshot : r.title),
      listId,
      automatic: !!listId,
      shared: !!listId || p.share,
      hiddenBy: [],
      giverIds: [giver],
      givenQuantity: p.givenQuantity,
      ...(reservation?.protectedReport
        ? {
            protectedReport: true,
            reportRevealGivers:
              s.lists.find((l) => l.id === listId)?.revealExchangeGivers ??
              reservation.sourceReportRevealGivers ??
              false,
          }
        : {}),
      exchangeId: reservation?.exchangeId,
      exchangeRevealGivenGivers: reservation?.exchangeId
        ? exchangeDisclosure(
            s,
            reservation.exchangeId,
            reservation.sourceExchangeRevealGivenGivers,
          )
        : undefined,
      mode: policy.mode,
      revealAfter: policy.revealAfter ?? undefined,
      timeZone: policy.timeZone,
    });
  } else if (old) {
    if (
      reservation?.exchangeId &&
      !reservationNeedsReview(s, reservation) &&
      !exchangeReceiptMatches(old, reservation)
    )
      setExchangeReceipt(s, old, reservation);
    if (!old.automatic) {
      old.shared = p.share;
      if (p.title) old.title = p.title;
    }
    old.givenQuantity = p.givenQuantity;
    touch(old);
  }
  return { ok: true };
}
