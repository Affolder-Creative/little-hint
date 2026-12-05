import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyState, type Item, type List } from "../src/shared/model";
import type { IdeaReuseInput } from "../src/shared/idea-reuse";
import type { SpendingRecord } from "../src/shared/spending";
import { stamp } from "../src/server/domain-common";
import { command, giftView, idempotent } from "../src/server/domain";
import {
  canReuseIdea,
  ideaReuseOptions,
  ideaReuseReview,
  reuseIdea,
} from "../src/server/idea-reuse";

afterEach(() => vi.unstubAllEnvs());

function fixture() {
  const state = emptyState();
  const actors = ["Giver", "Denny", "Melanie"].map((name) => ({
    id: crypto.randomUUID(),
    name,
    email: `${name}@example.test`,
  }));
  const actor = actors[0];
  state.people = actors.map((a) => ({
    ...stamp(),
    name: a.name,
    userId: a.id,
    guardians: [],
  }));
  const group = {
    ...stamp(),
    name: "Family",
    ownerId: actor.id,
    memberIds: actors.map((a) => a.id),
  };
  state.groups.push(group);
  const people = state.people.slice(1);
  const lists: List[] = people.map((person) => ({
    ...stamp(),
    name: `${person.name} Christmas`,
    ownerIds: [person.id],
    pendingOwnerIds: [],
    groupIds: [group.id],
    mode: "surprise",
    modeLocked: true,
    revealPolicyLocked: true,
    archived: false,
    description: "",
  }));
  state.lists.push(...lists);
  const item: Item = {
    ...stamp(),
    title: "Coffee maker",
    description: "Blue please",
    descriptionRich: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Blue please" }] },
      ],
    },
    url: "https://example.test/coffee",
    image: "",
    priceCents: 2500,
    priceMaxCents: 3000,
    priceSource: "custom",
    currency: "USD",
    tags: ["kitchen"],
    priority: "most-wanted",
    quantity: 2,
    creatorId: actor.id,
    recipientIds: people.map((p) => p.id),
    visibility: "hidden",
    groupIds: [group.id],
    archived: false,
    spendingAllocations: people.map((p, index) => ({
      recipientId: p.id,
      share: index ? 2 : 3,
    })),
  };
  state.items.push(item);
  state.spendingSettings.push({
    ...stamp(),
    userId: actor.id,
    enabled: true,
    summaries: true,
  });
  const request = (
    operation: IdeaReuseInput["operation"] = "copy",
  ): IdeaReuseInput => ({
    id: item.id,
    sourceRevision: item.revision,
    operation,
    allocations: people.map((p, index) => ({
      recipientId: p.id,
      listId: lists[index].id,
    })),
  });
  const save = (body = request(), allowDuplicates = false) => {
    const review = ideaReuseReview(state, actor, body);
    return reuseIdea(state, actor, {
      ...body,
      reviewToken: review.token,
      allowDuplicates,
    });
  };
  const product = () => {
    item.kind = "group";
    const child: Item = {
      ...structuredClone(item),
      ...stamp(),
      title: "Coffee filters",
      url: "https://example.test/filters",
      kind: undefined,
      parentItemId: item.id,
      position: 0,
    };
    state.items.push(child);
    return child;
  };
  const record = (source = item, kind: "plan" | "purchase" = "plan") => {
    const reservation = {
      ...stamp(),
      itemId: source.id,
      buyerId: actor.id,
      quantity: 2,
      purchased: kind === "purchase" ? 1 : 0,
      former: false,
      titleSnapshot: source.title,
    };
    state.reservations.push(reservation);
    const record: SpendingRecord = {
      ...stamp(),
      ownerId: actor.id,
      title: source.title,
      recipientIds: source.recipientIds.slice(),
      recipientNames: people.map((p) => p.name),
      reservationId: reservation.id,
      quantity: 1,
      amountCents: 1000,
      date: kind === "purchase" ? "2026-12-01" : null,
      planningYear: 2026,
      kind,
      sharing: "private",
      splits: [1, 1],
      allocations: people.map((p) => ({ recipientId: p.id, share: 1 })),
      history: [],
    };
    state.spendingRecords.push(record);
    return record;
  };
  return {
    state,
    actor,
    actors,
    people,
    lists,
    item,
    request,
    save,
    product,
    record,
  };
}

describe("gift idea reuse", () => {
  it.each([false, true])(
    "copies an archived=%s idea with product details and fresh private planning",
    (archived) => {
      const f = fixture();
      f.item.archived = archived;
      f.item.archivedAt = "2026-12-01T00:00:00.000Z";
      f.item.spendingOccasionId = stamp().id;
      f.item.recipientsLocked = true;
      f.item.excludedUserIds = [f.actors[2].id];
      f.item.importedAt = "2026-11-01T00:00:00.000Z";
      f.item.pricing = {
        baseline: 2000,
        baselineLabel: "when added",
        generation: "old",
        checkedAt: "2026-12-01",
        status: "verified",
      };
      f.item.shoppingOffers = [
        {
          id: stamp().id,
          label: "Shop",
          note: "Blue",
          url: f.item.url,
          priceCents: 2500,
          pricing: f.item.pricing,
        },
      ];
      f.item.primaryOfferId = f.item.shoppingOffers[0].id;
      f.item.images = ["/api/v1/media/first", "/api/v1/media/second"];
      f.item.image = f.item.images[0];
    f.state.priceWatches.push({
        ...stamp(),
        userId: f.actor.id,
        itemId: f.item.id,
        generation: "old",
        reference: 2000,
      });
      f.record(f.item, "purchase");
      const before = structuredClone(f.state);
      const result = f.save();
      const copy = f.state.items.find((i) => i.id === result.id)!;
      expect(copy).toMatchObject({
        title: f.item.title,
        description: f.item.description,
        descriptionRich: f.item.descriptionRich,
        url: f.item.url,
        image: f.item.image,
        images: f.item.images,
        priceCents: 2500,
        priceMaxCents: 3000,
        priceSource: "custom",
        quantity: 2,
        tags: ["kitchen"],
        priority: "most-wanted",
        currency: "USD",
        creatorId: f.actor.id,
        recipientIds: f.item.recipientIds,
        archived: false,
        visibility: "private",
        groupIds: [],
        spendingAllocations: f.people.map((p, index) => ({
          recipientId: p.id,
          share: index ? 2 : 3,
          listId: f.lists[index].id,
        })),
      });
      expect(copy.shoppingOffers?.[0]).toMatchObject({
        label: "Shop",
        note: "Blue",
        url: f.item.url,
        priceCents: 2500,
      });
      expect(copy.shoppingOffers?.[0].id).not.toBe(f.item.primaryOfferId);
      expect(copy.primaryOfferId).toBe(copy.shoppingOffers?.[0].id);
      expect(copy.shoppingOffers?.[0].pricing).toBeUndefined();
      for (const key of [
        "archivedAt",
        "spendingOccasionId",
        "recipientsLocked",
        "excludedUserIds",
        "importedAt",
        "pricing",
        "listId",
        "spendingListId",
      ])
        expect(copy).not.toHaveProperty(key);
      expect({
        ...f.state,
        items: f.state.items.filter((i) => i.id !== copy.id),
      }).toEqual(before);
    },
  );

  it("uses creator-only root access for options, review, save and the projection", () => {
    const f = fixture();
    const other = f.actors[1];
    f.state.people[1].admin = true;
    f.item.visibility = "visible";
    expect(giftView(f.state, f.actor, f.item).canReuseIdea).toBe(true);
    expect(giftView(f.state, other, f.item).canReuseIdea).toBe(false);
    const review = ideaReuseReview(f.state, f.actor, f.request());
    for (const action of [
      () => ideaReuseOptions(f.state, other, { id: f.item.id }),
      () => ideaReuseReview(f.state, other, f.request()),
      () =>
        reuseIdea(f.state, other, {
          ...f.request(),
          reviewToken: review.token,
        }),
    ])
      expect(action).toThrow("Gift idea not available");
    const child = f.product();
    expect(canReuseIdea(f.state, f.actor, child)).toBe(false);
    expect(() => ideaReuseOptions(f.state, f.actor, { id: child.id })).toThrow(
      "Gift idea not available",
    );
    f.item.publicationState = "draft";
    expect(canReuseIdea(f.state, f.actor, f.item)).toBe(false);
    f.item.publicationState = "published";
    f.item.deletedAt = "2026-12-01";
    expect(canReuseIdea(f.state, f.actor, f.item)).toBe(false);
    delete f.item.deletedAt;
    f.item.listId = f.lists[0].id;
    expect(canReuseIdea(f.state, f.actor, f.item)).toBe(false);
  });

  it("requires exactly the existing recipients and validates each destination", () => {
    const f = fixture();
    const valid = f.request();
    for (const allocations of [
      valid.allocations.slice(1),
      [valid.allocations[0], valid.allocations[0]],
      [...valid.allocations, { recipientId: stamp().id, listId: null }],
      valid.allocations.map((a) => ({ ...a, listId: f.lists[0].id })),
    ]) {
      expect(() =>
        ideaReuseReview(f.state, f.actor, { ...valid, allocations }),
      ).toThrow();
    }
    f.lists[0].groupIds = [];
    expect(() => ideaReuseReview(f.state, f.actor, valid)).toThrow();
    expect(
      ideaReuseOptions(f.state, f.actor, { id: f.item.id }).destinations.map(
        (l) => l.id,
      ),
    ).not.toContain(f.lists[0].id);
    f.lists[0].groupIds = f.state.groups.map((g) => g.id);
    f.lists[0].archived = true;
    expect(
      ideaReuseOptions(f.state, f.actor, { id: f.item.id }).destinations[0]
        .archived,
    ).toBe(true);
    expect(f.save(valid).id).toBeTruthy();
  });

  it("allows no wish list without changing stored shares or requiring any destinations", () => {
    const f = fixture();
    f.state.lists = [];
    const request = {
      ...f.request(),
      allocations: f.people.map((p) => ({
        recipientId: p.id,
        listId: null,
        share: 999,
      })),
    };
    const result = f.save(request);
    expect(
      f.state.items.find((i) => i.id === result.id)?.spendingAllocations,
    ).toEqual(
      f.people.map((p, index) => ({ recipientId: p.id, share: index ? 2 : 3 })),
    );
  });

  it("copies the complete group with fresh product and offer IDs", () => {
    const f = fixture();
    const child = f.product();
    child.shoppingOffers = [
      { id: stamp().id, label: "Shop", url: child.url, priceCents: 1000 },
    ];
    child.primaryOfferId = child.shoppingOffers[0].id;
    f.state.items.push({ ...child, ...stamp(), deletedAt: "2026-12-01" });
    const result = f.save();
    const children = f.state.items.filter((i) => i.parentItemId === result.id);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({
      title: child.title,
      position: 0,
      visibility: "private",
      groupIds: [],
      recipientIds: child.recipientIds,
    });
    expect(children[0].id).not.toBe(child.id);
    expect(children[0].shoppingOffers?.[0].id).not.toBe(child.primaryOfferId);
    expect(children[0].spendingAllocations).toEqual(
      f.state.items.find((i) => i.id === result.id)?.spendingAllocations,
    );
  });

  it("excludes the whole source group and private or draft matches from duplicate review", () => {
    const f = fixture();
    f.product();
    f.state.items.push({
      ...f.item,
      ...stamp(),
      creatorId: f.actors[1].id,
      visibility: "private",
      kind: undefined,
    });
    f.state.items.push({
      ...f.item,
      ...stamp(),
      publicationState: "draft",
      kind: undefined,
    });
    expect(ideaReuseReview(f.state, f.actor, f.request()).duplicates).toEqual(
      [],
    );
    const match = {
      ...f.item,
      ...stamp(),
      kind: undefined,
      url: `${f.item.url}?utm_source=link`,
      title: "Another coffee maker",
    };
    f.state.items.push(match);
    const request = f.request();
    const review = ideaReuseReview(f.state, f.actor, request);
    expect(review.duplicates).toEqual([{ id: match.id, title: match.title }]);
    expect(() =>
      reuseIdea(f.state, f.actor, { ...request, reviewToken: review.token }),
    ).toThrow("Copy anyway");
    expect(
      reuseIdea(f.state, f.actor, {
        ...request,
        reviewToken: review.token,
        allowDuplicates: true,
      }).id,
    ).toBeTruthy();
  });

  it.each(["source", "child", "destination", "duplicate", "access"])(
    "rejects a stale %s without any writes",
    (change) => {
      const f = fixture();
      const child = f.product();
      const body = f.request();
      const review = ideaReuseReview(f.state, f.actor, body);
      if (change === "source") f.item.revision++;
      if (change === "child") child.revision++;
      if (change === "destination") f.lists[0].revision++;
      if (change === "duplicate") f.state.items.push({ ...f.item, ...stamp() });
      if (change === "access") f.lists[0].groupIds = [];
      const before = structuredClone(f.state);
      expect(() =>
        reuseIdea(f.state, f.actor, { ...body, reviewToken: review.token }),
      ).toThrow();
      expect(f.state).toEqual(before);
    },
  );

  it("replays the same atomic command without creating a second copy or alerts", () => {
    const f = fixture();
    const body = f.request();
    const request = {
      ...body,
      reviewToken: ideaReuseReview(f.state, f.actor, body).token,
    };
    const key = "idea_copy_retry_123456";
    const first = idempotent(
      f.state,
      f.actor,
      key,
      "items.idea-reuse",
      request,
    );
    const second = idempotent(
      f.state,
      f.actor,
      key,
      "items.idea-reuse",
      request,
    );
    expect(second).toMatchObject(first!);
    expect(f.state.items).toHaveLength(2);
    expect(f.state.notices).toEqual([]);
    expect(f.state.reservations).toEqual([]);
    expect(f.state.spendingRecords).toEqual([]);
    expect(() =>
      idempotent(f.state, f.actor, key, "items.idea-reuse", {
        ...request,
        allowDuplicates: true,
      }),
    ).toThrow("could not confirm");
  });

  it("keeps shared uploaded photos when the original idea is permanently deleted", () => {
    const f = fixture();
    const media = { ...stamp(), userId: f.actor.id, file: "test.webp" };
    f.state.media.push(media);
    f.item.image = `/api/v1/media/${media.id}`;
    f.item.images = [f.item.image];
    const result = f.save();
    command(f.state, f.actor, "items.trash", {
      id: f.item.id,
      revision: f.item.revision,
    });
    command(f.state, f.actor, "items.purge", {
      id: f.item.id,
      revision: f.item.revision,
    });
    expect(f.state.items.find((i) => i.id === result.id)?.image).toBe(
      `/api/v1/media/${media.id}`,
    );
    expect(f.state.media[0].deletedAt).toBeUndefined();
  });
});

describe("change planned lists", () => {
  it("reviews child plans and purchases and fills only their unassigned shares and refunds", () => {
    const f = fixture();
    const child = f.product();
    const plan = f.record(child);
    const purchase = f.record(child, "purchase");
    const oldList = { ...f.lists[0], ...stamp(), name: "Earlier birthday" };
    f.state.lists.push(oldList);
    purchase.allocations![0].listId = oldList.id;
    const refund: SpendingRecord = {
      ...structuredClone(purchase),
      ...stamp(),
      kind: "refund",
      sourceId: purchase.id,
      amountCents: -100,
    };
    f.state.spendingRecords.push(refund);
    const alreadyAssigned = f.record(child);
    alreadyAssigned.allocations?.forEach((a, index) => {
      a.listId = f.lists[index].id;
    });
    const unchanged = structuredClone(alreadyAssigned);
    const request = f.request("assign");
    const review = ideaReuseReview(f.state, f.actor, request);
    expect(review.records.map((r) => r.id)).toEqual([plan.id, purchase.id]);
    expect(
      reuseIdea(f.state, f.actor, { ...request, reviewToken: review.token }).id,
    ).toBe(f.item.id);
    expect(f.state.items).toHaveLength(2);
    expect(f.item.visibility).toBe("hidden");
    expect(child.spendingAllocations).toEqual(f.item.spendingAllocations);
    expect(plan.allocations?.map((a) => a.listId)).toEqual(
      f.lists.slice(0, 2).map((l) => l.id),
    );
    expect(plan.allocations?.map((a) => a.share)).toEqual([1, 1]);
    expect(purchase.allocations?.map((a) => a.listId)).toEqual([
      oldList.id,
      f.lists[1].id,
    ]);
    expect(refund.allocations).toEqual(purchase.allocations);
    expect(alreadyAssigned).toEqual(unchanged);
  });

  it.each(["purchase", "refund"])(
    "requires another review after a %s changes",
    (change) => {
      const f = fixture();
      const purchase = f.record(f.product(), "purchase");
      const refund: SpendingRecord = {
        ...structuredClone(purchase),
        ...stamp(),
        kind: "refund",
        sourceId: purchase.id,
        amountCents: -100,
      };
      f.state.spendingRecords.push(refund);
      const request = f.request("assign");
      const review = ideaReuseReview(f.state, f.actor, request);
      (change === "refund" ? refund : purchase).revision++;
      const before = structuredClone(f.state);
      expect(() =>
        reuseIdea(f.state, f.actor, { ...request, reviewToken: review.token }),
      ).toThrow("Review your choices again");
      expect(f.state).toEqual(before);
    },
  );

  it.each(["account", "deployment"])(
    "organizes the idea while %s spending is off without changing finances",
    (setting) => {
      const f = fixture();
      const child = f.product();
      f.record(child);
      if (setting === "account") f.state.spendingSettings[0].enabled = false;
      else vi.stubEnv("SPENDING_ENABLED", "false");
      const before = structuredClone(f.state.spendingRecords);
      const request = f.request("assign");
      expect(ideaReuseReview(f.state, f.actor, request).records).toEqual([]);
      f.save(request);
      expect(f.item.spendingAllocations?.map((a) => a.listId)).toEqual(
        f.lists.map((l) => l.id),
      );
      expect(child.spendingAllocations).toEqual(f.item.spendingAllocations);
      expect(f.state.spendingRecords).toEqual(before);
    },
  );

  it("clears private list defaults without relocating existing spending", () => {
    const f = fixture();
    const record = f.record();
    f.item.spendingAllocations?.forEach((a, index) => {
      a.listId = f.lists[index].id;
    });
    record.allocations = structuredClone(f.item.spendingAllocations);
    const before = structuredClone(record);
    f.save({
      ...f.request("assign"),
      allocations: f.people.map((p) => ({ recipientId: p.id, listId: null })),
    });
    expect(f.item.spendingAllocations?.every((a) => !a.listId)).toBe(true);
    expect(record).toEqual(before);
  });

  it("continues to save wish editor updates with unchanged empty planning fields", () => {
    const f = fixture();
    f.item.listId = f.lists[0].id;
    f.item.creatorId = f.actors[1].id;
    f.item.recipientIds = [f.people[0].id];
    delete f.item.spendingAllocations;
    f.item.spendingListId = null;
    command(f.state, f.actors[1], "items.update", {
      ...f.item,
      description: "After",
      descriptionRich: null,
      spendingListId: null,
    });
    expect(f.item.description).toBe("After");
  });
});
