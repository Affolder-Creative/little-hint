import { z } from "zod";
import type { Actor, Item, List, State } from "../shared/model";
import type { WishReuseOptions } from "../shared/wish-reuse";
import { listIsArchived } from "../shared/list-dates";
import { canonicalUrl } from "./domain";
import { listCanManagePolicy, listAudience } from "./co-management";
import { archived, controls, itemVisible } from "./domain-access";
import {
  checkRevision,
  fail,
  id,
  revision,
  stamp,
  touch,
} from "./domain-common";
import { listCommand } from "./list-commands";
import { groupProducts } from "./item-groups";
import { emitActivity } from "./activity";
import { followsItem } from "./activity";

const equalRecipients = (a: string[], b: string[]) =>
  [...a].sort().join() === [...b].sort().join();
function sourceList(s: State, a: Actor, listId: string) {
  return (
    s.lists.find(
      (l) =>
        l.id === listId &&
        !l.deletedAt &&
        !l.pendingOwnerIds.length &&
        listCanManagePolicy(s, a, l),
    ) ?? fail(404, "Wish list not found.")
  );
}
function members(s: State, i: Item) {
  return [i, ...(i.kind === "group" ? groupProducts(s, i) : [])];
}
function movable(s: State, i: Item) {
  const ids = new Set(members(s, i).map((v) => v.id));
  return (
    // Once shopping opens, use Copy rather than an activity-dependent Move.
    !s.lists.some(
      (l) => l.id === i.listId && (l.modeLocked || l.revealPolicyLocked),
    ) &&
    !archived(s, i) &&
    !members(s, i).some(
      (v) => v.archived || v.deletedAt || v.publicationState === "draft",
    ) &&
    !s.reservations.some((r) => ids.has(r.itemId)) &&
    !s.purchaseReports.some((r) => ids.has(r.itemId)) &&
    !s.comments.some((c) => ids.has(c.itemId)) &&
    !s.contributionOffers.some((o) => ids.has(o.itemId))
  );
}
export function wishReuseOptions(
  s: State,
  a: Actor,
  raw: unknown,
): WishReuseOptions {
  const p = z.object({ sourceListId: id }).parse(raw);
  const source = sourceList(s, a, p.sourceListId);
  const options = s.lists.filter(
    (l) =>
      l.id !== source.id &&
      !l.deletedAt &&
      !listIsArchived(l) &&
      !l.pendingOwnerIds.length &&
      equalRecipients(l.ownerIds, source.ownerIds) &&
      listCanManagePolicy(s, a, l),
  );
  return {
    sourceListId: source.id,
    sourceRevision: source.revision,
    items: s.items
      .filter(
        (i) =>
          i.listId === source.id &&
          !i.parentItemId &&
          !i.deletedAt &&
          i.publicationState !== "draft" &&
          itemVisible(s, a, i),
      )
      .map((i) => ({
        id: i.id,
        revision: i.revision,
        title: i.title,
        archived: archived(s, i),
        canMove: movable(s, i),
      })),
    destinations: options.map((l) => ({
      id: l.id,
      revision: l.revision,
      name: l.name,
      mode: l.mode,
      revealAfter: l.revealAfter,
      timeZone: l.timeZone,
      audience: l.groupIds.map(
        (id) => s.groups.find((g) => g.id === id)?.name ?? "Family group",
      ),
    })),
    canCreate:
      source.ownerIds.length === 1 ||
      source.ownerIds.every((id) => controls(s, a, id)),
    groups: s.groups
      .filter((g) => {
        try {
          listAudience(s, a, { ...source, groupIds: [] }, [g.id]);
          return true;
        } catch {
          return false;
        }
      })
      .map((g) => ({ id: g.id, name: g.name })),
  };
}
function copied(i: Item, list: List, actor: Actor): Item {
  const offers = i.shoppingOffers?.map((o) => ({
    ...o,
    id: crypto.randomUUID(),
    pricing: undefined,
    stock: undefined,
  }));
  const primaryIndex =
    i.shoppingOffers?.findIndex((o) => o.id === i.primaryOfferId) ?? -1;
  return {
    ...stamp(),
    creatorId: actor.id,
    title: i.title,
    description: i.description,
    descriptionRich: structuredClone(i.descriptionRich),
    url: i.url,
    image: i.image,
    images: i.images?.slice(),
    priceCents: i.priceCents,
    priceMaxCents: i.priceMaxCents,
    priceSource: i.priceSource,
    currency: i.currency,
    quantity: i.quantity,
    monetary: i.monetary ? { ...i.monetary } : undefined,
    tags: i.tags.slice(),
    priority: i.priority,
    kind: i.kind,
    position: i.position,
    shoppingOffers: offers,
    primaryOfferId: offers?.[primaryIndex]?.id,
    listId: list.id,
    recipientIds: list.ownerIds.slice(),
    groupIds: [],
    visibility: "private",
    archived: false,
  };
}
export function reuseWishes(s: State, a: Actor, raw: unknown) {
  const p = z
    .object({
      sourceListId: id,
      sourceRevision: revision,
      operation: z.enum(["copy", "move"]),
      items: z.array(z.object({ id, revision })).min(1).max(500),
      destinationId: id.optional(),
      destinationRevision: revision.optional(),
      newList: z
        .object({
          name: z.string().trim().min(1).max(150),
          mode: z.enum(["surprise", "transparent", "after-giving"]),
          groupIds: z.array(id).default([]),
        })
        .optional(),
      allowDuplicates: z.boolean().default(false),
    })
    .parse(raw);
  const source = sourceList(s, a, p.sourceListId);
  checkRevision(source, p.sourceRevision);
  if (!!p.destinationId === !!p.newList) fail(400, "Choose one destination.");
  if (new Set(p.items.map((i) => i.id)).size !== p.items.length)
    fail(400, "Choose each wish once.");
  const selected = p.items.map((v) => {
    const item =
      s.items.find(
        (i) =>
          i.id === v.id &&
          i.listId === source.id &&
          !i.parentItemId &&
          !i.deletedAt &&
          i.publicationState !== "draft" &&
          itemVisible(s, a, i),
      ) ?? fail(404, "Wish not found.");
    checkRevision(item, v.revision);
    if (p.operation === "move" && !movable(s, item))
      fail(409, "One or more wishes cannot be moved. Copy them instead.");
    return item;
  });
  let destination: List;
  if (p.newList) {
    if (
      source.ownerIds.length > 1 &&
      !source.ownerIds.every((id) => controls(s, a, id))
    )
      fail(
        409,
        "Create the joint list and have every recipient accept before copying wishes.",
      );
    destination = listCommand(s, a, "lists.create", {
      ...p.newList,
      ownerIds: source.ownerIds,
      description: "",
    }) as List;
  } else {
    destination = sourceList(s, a, p.destinationId!);
    checkRevision(destination, p.destinationRevision ?? -1);
    if (
      destination.id === source.id ||
      listIsArchived(destination) ||
      !equalRecipients(source.ownerIds, destination.ownerIds)
    )
      fail(400, "Choose another active list for the same recipients.");
    if (
      !p.allowDuplicates &&
      selected.some((i) =>
        s.items.some(
          (v) =>
            v.listId === destination.id &&
            !v.deletedAt &&
            !v.parentItemId &&
            v.publicationState !== "draft" &&
            itemVisible(s, a, v) &&
            ((i.url && v.url && canonicalUrl(i.url) === canonicalUrl(v.url)) ||
              i.title.toLowerCase() === v.title.toLowerCase()),
        ),
      )
    )
      fail(
        409,
        "This destination already contains a matching wish. Review it or choose to add another copy.",
      );
  }
  const result: string[] = [];
  for (const item of selected) {
    let next: Item;
    if (p.operation === "copy") {
      next = copied(item, destination, a);
      s.items.push(next);
      for (const child of item.kind === "group" ? groupProducts(s, item) : []) {
        if (child.deletedAt || child.publicationState === "draft") continue;
        const product = copied(child, destination, a);
        product.parentItemId = next.id;
        s.items.push(product);
      }
    } else {
      next = item;
      for (const member of members(s, item)) {
        member.listId = destination.id;
        member.recipientIds = destination.ownerIds.slice();
        member.lastEditorId = a.id;
        touch(member);
      }
    }
    result.push(next.id);
    emitActivity(
      s,
      "wishlist",
      s.people.flatMap((person) =>
        person.userId && followsItem(s, person.userId, next)
          ? [person.userId]
          : [],
      ),
      { itemId: next.id, listId: destination.id, actorId: a.id },
    );
  }
  destination.itemOrder = [
    ...(destination.itemOrder ??
      s.items
        .filter(
          (i) =>
            i.listId === destination.id &&
            !i.parentItemId &&
            !result.includes(i.id),
        )
        .map((i) => i.id)),
    ...result,
  ];
  touch(destination);
  if (p.operation === "move") {
    source.itemOrder = source.itemOrder?.filter((id) => !result.includes(id));
    touch(source);
  }
  return { ids: result, listId: destination.id };
}
