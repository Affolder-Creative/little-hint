import { createHash } from "node:crypto";
import { z } from "zod";
import type { Actor, Item, State } from "../shared/model";
import type {
  IdeaReuseOptions,
  IdeaReuseRecipient,
  IdeaReuseReview,
} from "../shared/idea-reuse";
import {
  ideaAllocationChoices,
  sameAllocationChoices,
} from "../shared/spending";
import type { SpendingAllocation } from "../shared/spending";
import { listIsArchived } from "../shared/list-dates";
import { canonicalUrl } from "./domain";
import {
  archived,
  checkRecipients,
  itemVisible,
  listVisible,
  selfRecipient,
} from "./domain-access";
import {
  checkRevision,
  fail,
  id,
  revision,
  stamp,
  touch,
} from "./domain-common";
import { groupProducts, inheritGroupContext } from "./item-groups";
import {
  allocationContext,
  applyIdeaAssignments,
  spendingAssignmentPreview,
  spendingSettings,
} from "./spending";
import { spendingAvailable } from "./deployment";

const input = z.object({
  id,
  sourceRevision: revision,
  operation: z.enum(["copy", "assign"]),
  allocations: z
    .array(z.object({ recipientId: id, listId: id.nullable() }))
    .min(1)
    .max(20),
});

export function canReuseIdea(s: State, a: Actor, item: Item) {
  return (
    item.creatorId === a.id &&
    !item.listId &&
    !item.parentItemId &&
    !item.deletedAt &&
    item.publicationState !== "draft" &&
    itemVisible(s, a, item)
  );
}

function source(s: State, a: Actor, sourceId: string) {
  return (
    s.items.find((item) => item.id === sourceId && canReuseIdea(s, a, item)) ??
    fail(404, "Gift idea not available.")
  );
}

function members(s: State, item: Item) {
  return [
    item,
    ...(item.kind === "group"
      ? groupProducts(s, item).filter(
          (child) => !child.deletedAt && child.publicationState !== "draft",
        )
      : []),
  ];
}

function recipients(
  s: State,
  values: SpendingAllocation[],
): IdeaReuseRecipient[] {
  return values.map((value) => ({
    id: value.recipientId,
    name:
      s.people.find((person) => person.id === value.recipientId)?.name ??
      "Recipient",
    share: value.share,
    listId: value.listId ?? null,
    ...(value.listId && value.listName ? { listName: value.listName } : {}),
  }));
}

export function ideaReuseOptions(
  s: State,
  a: Actor,
  raw: unknown,
): IdeaReuseOptions {
  const item = source(s, a, z.object({ id }).parse(raw).id);
  const choices = ideaAllocationChoices(item).map((value) => {
    const list = s.lists.find(
      (list) => list.id === value.listId && listVisible(s, a, list),
    );
    return { ...value, listName: list?.name ?? value.listName };
  });
  return {
    id: item.id,
    revision: item.revision,
    title: item.title,
    archived: archived(s, item),
    recipients: recipients(s, choices),
    products: members(s, item)
      .slice(1)
      .map(({ id, title }) => ({ id, title })),
    destinations: s.lists
      .filter(
        (list) =>
          listVisible(s, a, list) &&
          item.recipientIds.some((id) => list.ownerIds.includes(id)),
      )
      .map((list) => ({
        id: list.id,
        name: list.name,
        recipientIds: list.ownerIds.slice(),
        archived: listIsArchived(list),
      })),
  };
}

function prepare(s: State, a: Actor, raw: unknown) {
  const p = input.parse(raw);
  const item = source(s, a, p.id);
  checkRevision(item, p.sourceRevision);
  checkRecipients(s, a, item.recipientIds);
  if (p.operation === "copy" && selfRecipient(s, a, item.recipientIds))
    fail(400, "Add items for yourself to a wish list.");
  const current = ideaAllocationChoices(item);
  if (
    p.allocations.length !== item.recipientIds.length ||
    new Set(p.allocations.map((value) => value.recipientId)).size !==
      item.recipientIds.length ||
    p.allocations.some(
      (value) => !item.recipientIds.includes(value.recipientId),
    )
  )
    fail(400, "Choose a planned list for each recipient.");
  const allocations = allocationContext(
    s,
    a,
    current.map((value) => ({
      recipientId: value.recipientId,
      share: value.share,
      listId: p.allocations.find(
        (choice) => choice.recipientId === value.recipientId,
      )!.listId,
    })),
    item.recipientIds,
  );
  const group = members(s, item);
  if (item.kind === "group" && group.length === 1)
    fail(409, "This product group has no products to copy or organize.");
  if (
    group.some((child) => child.creatorId !== a.id || !itemVisible(s, a, child))
  )
    fail(404, "Gift idea not available.");
  const sourceIds = new Set(group.map((entry) => entry.id));
  const duplicates =
    p.operation === "copy"
      ? s.items.filter(
          (candidate) =>
            !sourceIds.has(candidate.id) &&
            candidate.publicationState !== "draft" &&
            !archived(s, candidate) &&
            itemVisible(s, a, candidate) &&
            candidate.recipientIds.some((id) =>
              item.recipientIds.includes(id),
            ) &&
            group.some(
              (entry) =>
                (entry.url &&
                  candidate.url &&
                  canonicalUrl(entry.url) === canonicalUrl(candidate.url)) ||
                entry.title.toLowerCase() === candidate.title.toLowerCase(),
            ),
        )
      : [];
  const assignment =
    p.operation === "assign" &&
    spendingAvailable() &&
    spendingSettings(s, a).enabled &&
    !sameAllocationChoices(current, allocations) &&
    allocations.some((value) => value.listId)
      ? spendingAssignmentPreview(s, a, { item: item.id, allocations })
      : undefined;
  const destinations = [
    ...new Set(
      allocations.flatMap((value) => (value.listId ? [value.listId] : [])),
    ),
  ]
    .map((id) => s.lists.find((list) => list.id === id)!)
    .map((list) => [list.id, list.revision]);
  const token = createHash("sha256")
    .update(
      JSON.stringify([
        a.id,
        p.operation,
        allocations,
        group.map((entry) => [entry.id, entry.revision]),
        destinations,
        duplicates.map((entry) => [entry.id, entry.revision]).sort(),
        assignment?.token ?? null,
        p.operation === "assign" &&
          spendingAvailable() &&
          spendingSettings(s, a).enabled,
      ]),
    )
    .digest("hex");
  const review: IdeaReuseReview = {
    token,
    operation: p.operation,
    title: item.title,
    recipients: recipients(s, allocations),
    products: group.slice(1).map(({ id, title }) => ({ id, title })),
    duplicates: duplicates.map(({ id, title }) => ({ id, title })),
    records:
      assignment?.records.flatMap(({ id, title, kind }) =>
        kind === "plan" || kind === "purchase" ? [{ id, title, kind }] : [],
      ) ?? [],
  };
  return { p, item, group, allocations, assignment, review };
}

export function ideaReuseReview(
  s: State,
  a: Actor,
  raw: unknown,
): IdeaReuseReview {
  return prepare(s, a, raw).review;
}

function copyProduct(item: Item, actor: Actor): Item {
  const offers = item.shoppingOffers?.map((offer) => ({
    id: crypto.randomUUID(),
    url: offer.url,
    label: offer.label,
    note: offer.note,
    priceCents: offer.priceCents,
  }));
  const primaryIndex =
    item.shoppingOffers?.findIndex(
      (offer) => offer.id === item.primaryOfferId,
    ) ?? -1;
  return {
    ...stamp(),
    creatorId: actor.id,
    title: item.title,
    description: item.description,
    descriptionRich: structuredClone(item.descriptionRich),
    url: item.url,
    image: item.image,
    images: item.images?.slice(),
    priceCents: item.priceCents,
    priceMaxCents: item.priceMaxCents,
    priceSource: item.priceSource,
    currency: item.currency,
    quantity: item.quantity,
    monetary: item.monetary ? { ...item.monetary } : undefined,
    tags: item.tags.slice(),
    priority: item.priority,
    kind: item.kind,
    position: item.position,
    shoppingOffers: offers,
    primaryOfferId: offers?.[primaryIndex]?.id,
    recipientIds: item.recipientIds.slice(),
    friendEntryId: item.friendEntryId,
    groupIds: [],
    visibility: "private",
    archived: false,
  };
}

export function reuseIdea(s: State, a: Actor, raw: unknown): { id: string } {
  const saved = input
    .extend({
      reviewToken: z.string().min(1).max(128),
      allowDuplicates: z.boolean().default(false),
    })
    .parse(raw);
  const { p, item, group, allocations, assignment, review } = prepare(
    s,
    a,
    saved,
  );
  if (saved.reviewToken !== review.token)
    fail(
      409,
      "This idea or its related records changed. Review your choices again.",
    );
  if (p.operation === "assign") {
    applyIdeaAssignments(s, a, item, {
      spendingListId: null,
      spendingAllocations: allocations,
      spendingAssignmentToken: assignment?.token,
    });
    for (const child of group.slice(1)) {
      inheritGroupContext(item, child);
      touch(child);
    }
    touch(item);
    return { id: item.id };
  }
  if (review.duplicates.length && !saved.allowDuplicates)
    fail(409, "Review the matching gifts and confirm Copy anyway.");
  const copy = copyProduct(item, a);
  copy.spendingAllocations = structuredClone(allocations);
  const copies = [
    copy,
    ...group.slice(1).map((child) => {
      const product = copyProduct(child, a);
      product.parentItemId = copy.id;
      inheritGroupContext(copy, product);
      return product;
    }),
  ];
  s.items.push(...copies);
  return { id: copy.id };
}
