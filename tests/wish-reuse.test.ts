import { describe, expect, it } from "vitest";
import {
  emptyState,
  type Actor,
  type Item,
  type List,
  type Person,
} from "../src/shared/model";
import { stamp } from "../src/server/domain-common";
import { reuseWishes, wishReuseOptions } from "../src/server/wish-reuse";

function fixture() {
  const state = emptyState();
  const actor: Actor = {
    id: crypto.randomUUID(),
    email: "owner@example.test",
    name: "Owner",
  };
  const person: Person = {
    ...stamp(),
    name: actor.name,
    userId: actor.id,
    guardians: [],
  };
  state.people.push(person);
  const source: List = {
    ...stamp(),
    name: "Birthday",
    ownerIds: [person.id],
    pendingOwnerIds: [],
    groupIds: [],
    mode: "surprise",
    modeLocked: false,
    archived: false,
    description: "",
  };
  const target: List = { ...source, ...stamp(), name: "Christmas" };
  state.lists.push(source, target);
  const item: Item = {
    ...stamp(),
    title: "Coffee maker",
    description: "Blue please",
    url: "https://example.test/coffee",
    image: "",
    priceCents: 2500,
    currency: "USD",
    tags: ["kitchen"],
    quantity: 1,
    creatorId: actor.id,
    listId: source.id,
    recipientIds: [person.id],
    visibility: "private",
    groupIds: [],
    archived: false,
  };
  state.items.push(item);
  const request = () => ({
    sourceListId: source.id,
    sourceRevision: source.revision,
    operation: "copy",
    items: [{ id: item.id, revision: item.revision }],
    destinationId: target.id,
    destinationRevision: target.revision,
  });
  return { state, actor, person, source, target, item, request };
}
describe("wish reuse", () => {
  it("copies archived wishes as fresh active wishes without gift planning or price subscriptions", () => {
    const f = fixture();
    f.item.archived = true;
    f.source.archived = true;
    f.item.archivedAt = new Date().toISOString();
    f.item.pricing = {
      baseline: 2500,
      baselineLabel: "when added",
      generation: "old",
    };
    f.state.reservations.push({
      ...stamp(),
      itemId: f.item.id,
      buyerId: crypto.randomUUID(),
      quantity: 1,
      purchased: 1,
      former: false,
      titleSnapshot: f.item.title,
    });
    const result = reuseWishes(f.state, f.actor, f.request());
    const copy = f.state.items.find((i) => i.id === result.ids[0])!;
    expect(copy.id).not.toBe(f.item.id);
    expect(copy).toMatchObject({
      title: f.item.title,
      description: "Blue please",
      listId: f.target.id,
      archived: false,
    });
    expect(copy.archivedAt).toBeUndefined();
    expect(copy.pricing).toBeUndefined();
    expect(f.state.reservations).toHaveLength(1);
    expect(f.state.reservations[0].itemId).toBe(f.item.id);
    expect(f.item.archived).toBe(true);
  });
  it("moves an active wish with its identity and updates list ordering", () => {
    const f = fixture();
    f.source.itemOrder = [f.item.id];
    const result = reuseWishes(f.state, f.actor, {
      ...f.request(),
      operation: "move",
    });
    expect(result.ids).toEqual([f.item.id]);
    expect(f.item.listId).toBe(f.target.id);
    expect(f.source.itemOrder).toEqual([]);
    expect(f.target.itemOrder).toEqual([f.item.id]);
  });
  it("blocks moving cancelled history without revealing its cause", () => {
    const f = fixture();
    f.state.reservations.push({
      ...stamp(),
      itemId: f.item.id,
      buyerId: crypto.randomUUID(),
      quantity: 0,
      purchased: 0,
      former: false,
      titleSnapshot: f.item.title,
    });
    expect(
      wishReuseOptions(f.state, f.actor, { sourceListId: f.source.id }).items[0]
        .canMove,
    ).toBe(false);
    expect(() =>
      reuseWishes(f.state, f.actor, { ...f.request(), operation: "move" }),
    ).toThrow("cannot be moved");
    expect(f.item.listId).toBe(f.source.id);
  });
  it("rejects stale wishes, wrong recipients, and unauthorized administrators", () => {
    const f = fixture();
    expect(() =>
      reuseWishes(f.state, f.actor, {
        ...f.request(),
        items: [{ id: f.item.id, revision: -1 }],
      }),
    ).toThrow();
    f.target.ownerIds = [crypto.randomUUID()];
    expect(() => reuseWishes(f.state, f.actor, f.request())).toThrow();
    const admin = {
      id: crypto.randomUUID(),
      email: "admin@example.test",
      name: "Admin",
    };
    f.state.people.push({
      ...stamp(),
      userId: admin.id,
      name: admin.name,
      guardians: [],
      admin: true,
    });
    expect(() =>
      wishReuseOptions(f.state, admin, { sourceListId: f.source.id }),
    ).toThrow("not found");
  });
  it("checks only destination duplicates and requires explicit confirmation", () => {
    const f = fixture();
    f.state.items.push({ ...f.item, ...stamp(), listId: f.target.id });
    expect(() => reuseWishes(f.state, f.actor, f.request())).toThrow(
      "matching wish",
    );
    expect(
      reuseWishes(f.state, f.actor, { ...f.request(), allowDuplicates: true })
        .ids,
    ).toHaveLength(1);
  });
  it("copies a complete product group with new child and offer identities", () => {
    const f = fixture();
    f.item.kind = "group";
    const child = {
      ...f.item,
      ...stamp(),
      kind: undefined,
      parentItemId: f.item.id,
      title: "Filters",
      position: 0,
      shoppingOffers: [
        {
          id: crypto.randomUUID(),
          url: "https://example.test/filters",
          label: "Shop",
          priceCents: 500,
        },
      ],
    };
    f.state.items.push(child);
    const result = reuseWishes(f.state, f.actor, f.request());
    const products = f.state.items.filter(
      (i) => i.parentItemId === result.ids[0],
    );
    expect(products).toHaveLength(1);
    expect(products[0].id).not.toBe(child.id);
    expect(products[0].shoppingOffers?.[0].id).not.toBe(
      child.shoppingOffers[0].id,
    );
    expect(products[0].listId).toBe(f.target.id);
  });
  it("creates the destination in the reuse transaction after checking all move eligibility", () => {
    const f = fixture();
    const request = {
      ...f.request(),
      destinationId: undefined,
      destinationRevision: undefined,
      newList: { name: "Next year", mode: "surprise", groupIds: [] },
    };
    f.item.archived = true;
    expect(() =>
      reuseWishes(f.state, f.actor, { ...request, operation: "move" }),
    ).toThrow();
    expect(f.state.lists).toHaveLength(2);
    const result = reuseWishes(f.state, f.actor, request);
    expect(f.state.lists.find((l) => l.id === result.listId)?.name).toBe(
      "Next year",
    );
  });
  it("allows guardians and active co-managers but rejects revoked authority", () => {
    const f = fixture();
    const helper: Actor = {
      id: crypto.randomUUID(),
      email: "helper@example.test",
      name: "Helper",
    };
    f.state.people.push({
      ...stamp(),
      userId: helper.id,
      name: helper.name,
      guardians: [],
    });
    f.state.coManagement.push({
      ...stamp(),
      personId: f.person.id,
      ownerId: f.actor.id,
      helperId: helper.id,
      requestedBy: f.actor.id,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      status: "active",
    });
    expect(
      wishReuseOptions(f.state, helper, {
        sourceListId: f.source.id,
      }).destinations.map((l) => l.id),
    ).toContain(f.target.id);
    f.state.coManagement[0].status = "ended";
    expect(() => reuseWishes(f.state, helper, f.request())).toThrow(
      "not found",
    );
    f.person.guardians.push(helper.id);
    expect(reuseWishes(f.state, helper, f.request()).ids).toHaveLength(1);
  });
  it("validates every selected wish and every group member before moving anything", () => {
    const f = fixture();
    const group: Item = {
      ...f.item,
      ...stamp(),
      title: "Gift set",
      kind: "group",
    };
    const child: Item = {
      ...f.item,
      ...stamp(),
      title: "Accessory",
      parentItemId: group.id,
    };
    f.state.items.push(group, child);
    f.state.reservations.push({
      ...stamp(),
      itemId: child.id,
      buyerId: crypto.randomUUID(),
      quantity: 1,
      purchased: 0,
      former: false,
      titleSnapshot: child.title,
    });
    expect(() =>
      reuseWishes(f.state, f.actor, {
        ...f.request(),
        operation: "move",
        items: [
          { id: f.item.id, revision: f.item.revision },
          { id: group.id, revision: group.revision },
        ],
      }),
    ).toThrow("cannot be moved");
    expect(f.state.items.every((i) => i.listId === f.source.id)).toBe(true);
    expect(() =>
      reuseWishes(f.state, f.actor, {
        ...f.request(),
        items: [{ id: child.id, revision: child.revision }],
      }),
    ).toThrow("not found");
  });
  it("does not disclose another editor's private draft through duplicate checks", () => {
    const f = fixture();
    f.state.items.push({
      ...f.item,
      ...stamp(),
      listId: f.target.id,
      publicationState: "draft",
      draftOwnerId: crypto.randomUUID(),
    });
    expect(reuseWishes(f.state, f.actor, f.request()).ids).toHaveLength(1);
  });
  it("offers new-list sharing only with groups the actor can currently share to", () => {
    const f = fixture();
    const former = {
      ...stamp(),
      name: "Former family",
      ownerId: crypto.randomUUID(),
      memberIds: [],
    };
    const current = {
      ...stamp(),
      name: "Current family",
      ownerId: f.actor.id,
      memberIds: [f.actor.id],
    };
    f.state.groups.push(former, current);
    f.source.groupIds = [former.id];
    expect(
      wishReuseOptions(f.state, f.actor, {
        sourceListId: f.source.id,
      }).groups.map((g) => g.id),
    ).toEqual([current.id]);
  });
});
