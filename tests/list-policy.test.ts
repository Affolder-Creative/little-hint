import { describe, expect, it } from "vitest";
import { fixture } from "./privacy-fixture";
import { commandWithAudience } from "./discussion-command";
import { command, giftView, world } from "../src/server/domain";
import {
  migrateListPolicies,
  reconcileListPolicies,
} from "../src/server/list-policy";
import type { Item } from "../src/shared/model";
import { listIcons, isListIconKey } from "../src/shared/list-icons";

describe("access-based gifting policy", () => {
  it("allows private preparation and locks an empty list when sharing starts", () => {
    const f = fixture();
    const list = command(f.state, f.actors[0], "lists.create", {
      name: "Private preparation",
      ownerIds: [f.state.people[0].id],
      groupIds: [],
      mode: "surprise",
    }) as (typeof f.lists)[number];
    command(f.state, f.actors[0], "lists.update", {
      ...list,
      mode: "transparent",
    });
    expect(list.modeLocked).toBe(false);
    command(f.state, f.actors[0], "lists.update", {
      ...list,
      mode: "surprise",
      groupIds: [f.group.id],
    });
    expect(list).toMatchObject({ modeLocked: true, revealPolicyLocked: true });
    expect(() =>
      command(f.state, f.actors[0], "lists.update", {
        ...list,
        mode: "transparent",
      }),
    ).toThrow("Gifting mode");
    expect(f.state.items.filter((i) => i.listId === list.id)).toEqual([]);
  });

  it.each(["reservation", "offer", "discussion", "purchase"])(
    "stays locked through %s without changing the recipient view",
    (kind) => {
      const f = fixture();
      const list = f.lists[0];
      const before = giftView(f.state, f.actors[0], f.item);
      if (kind === "reservation")
        commandWithAudience(f.state, f.actors[1], "reservations.create", {
          itemId: f.item.id,
          quantity: 1,
        });
      if (kind === "offer")
        commandWithAudience(
          f.state,
          f.actors[1],
          "contribution-offers.create",
          { itemId: f.item.id, amountCents: 2500 },
        );
      if (kind === "discussion")
        commandWithAudience(f.state, f.actors[1], "comments.create", {
          itemId: f.item.id,
          body: "An invisible plan",
        });
      if (kind === "purchase") {
        command(f.state, f.actors[1], "spending.settings", {
          enabled: true,
          summaries: true,
        });
        commandWithAudience(f.state, f.actors[1], "spending.purchase", {
          itemId: f.item.id,
          itemRevision: f.item.revision,
          title: f.item.title,
          recipientIds: list.ownerIds,
          amountCents: 1000,
          date: "2026-11-27",
          quantity: 1,
        });
      }
      expect(list.modeLocked).toBe(true);
      // Hidden activity must not change recipient controls.
      expect({
        ...giftView(f.state, f.actors[0], f.item),
        lifecycle: undefined,
      }).toEqual({ ...before, lifecycle: undefined });
      const dto = world(f.state, f.actors[0]).lists.find(
        (l) => l.id === list.id,
      )!;
      expect(dto.modeLocked).toBe(true);
      expect(dto).not.toHaveProperty("lockReason");
      expect(dto).not.toHaveProperty("lockedAt");
      // Physical deletion also cannot reverse the historical promise.
      f.state.reservations = [];
      f.state.contributions = [];
      f.state.contributionOffers = [];
      f.state.comments = [];
      command(f.state, f.actors[0], "lists.update", {
        ...list,
        groupIds: [],
        archived: true,
      });
      expect(() =>
        command(f.state, f.actors[0], "lists.update", {
          ...list,
          mode: "transparent",
        }),
      ).toThrow("Gifting mode can no longer be changed.");
    },
  );

  it("keeps the existing access lock through wishes, drafts, views and private organization", () => {
    const f = fixture();
    command(f.state, f.actors[0], "items.create", {
      listId: f.lists[0].id,
      title: "Unfinished wish",
      publicationState: "draft",
    });
    command(f.state, f.actors[1], "watches.update", {
      itemId: f.item.id,
      watching: true,
    });
    command(f.state, f.actors[1], "items.create", {
      title: "Private thought",
      recipientIds: f.lists[0].ownerIds,
      visibility: "private",
      spendingAllocations: [
        {
          recipientId: f.lists[0].ownerIds[0],
          share: 1,
          listId: f.lists[0].id,
        },
      ],
    });
    world(f.state, f.actors[1]);
    reconcileListPolicies(f.state);
    expect(f.lists[0].modeLocked).toBe(true);
  });

  it.each([
    "reservations.create",
    "contribution-offers.create",
    "spending.purchase",
  ])(
    "rejects missing or stale reviewed mode for %s without activity",
    (action) => {
      const f = fixture(undefined, "transparent");
      command(f.state, f.actors[1], "spending.settings", {
        enabled: true,
        summaries: true,
      });
      const body = {
        itemId: f.item.id,
        itemRevision: f.item.revision,
        quantity: 1,
        amountCents: 1000,
        title: f.item.title,
        recipientIds: f.lists[0].ownerIds,
        date: "2026-11-27",
      };
      for (const expectedListMode of [undefined, "surprise"]) {
        expect(() =>
          command(f.state, f.actors[1], action, { ...body, expectedListMode }),
        ).toThrow("Gifting settings changed.");
        expect(f.lists[0].modeLocked).toBe(true);
        expect(f.state.reservations).toHaveLength(0);
        expect(f.state.contributionOffers).toHaveLength(0);
      }
      command(f.state, f.actors[1], action, {
        ...body,
        expectedListMode: "transparent",
      });
      expect(f.lists[0].modeLocked).toBe(true);
    },
  );

  it("locks every event list at creation, including for event leaders", () => {
    const f = fixture();
    const created = command(f.state, f.actors[0], "group-events.create", {
      groupId: f.group.id,
      name: "Celebration",
      mode: "surprise",
      participantIds: f.state.people.slice(0, 2).map((p) => p.id),
    }) as { id: string };
    const event = f.state.groupEvents.find((e) => e.id === created.id)!;
    const lists = f.state.lists.filter((l) => l.groupEventId === event.id);
    expect(event.modeLocked).toBe(true);
    expect(lists.every((l) => l.modeLocked)).toBe(true);
    command(f.state, f.actors[0], "groups.event-leaders", {
      groupId: f.group.id,
      revision: f.group.revision,
      userIds: [f.actors[2].id],
    });
    for (const actor of [f.actors[0], f.actors[2]])
      expect(() =>
        command(f.state, actor, "group-events.update", {
          ...event,
          mode: "transparent",
        }),
      ).toThrow("Gifting mode");
    command(f.state, f.actors[2], "group-events.update", {
      ...event,
      name: "Renamed celebration",
    });
    expect(event.name).toBe("Renamed celebration");
  });

  it("preserves legacy locks without locking untouched private lists", () => {
    const f = fixture();
    f.lists[0].modeLocked = true;
    f.lists[1].groupIds = [];
    f.lists[1].modeLocked = false;
    delete f.lists[1].revealPolicyLocked;
    migrateListPolicies(f.state);
    expect(f.lists[0]).toMatchObject({
      modeLocked: true,
      revealPolicyLocked: true,
    });
    expect(f.lists[1]).toMatchObject({
      modeLocked: false,
      revealPolicyLocked: false,
    });
  });
});

describe("list icons", () => {
  it("persists only bundled keys and allows reset without changing privacy", () => {
    const f = fixture();
    const list = f.lists[0];
    expect(list.iconKey).toBeUndefined();
    for (const icon of listIcons) expect(isListIconKey(icon.key)).toBe(true);
    command(f.state, f.actors[0], "lists.update", {
      ...list,
      iconKey: "fire-extinguisher",
    });
    expect(
      world(f.state, f.actors[0]).lists.find((l) => l.id === list.id)?.iconKey,
    ).toBe("fire-extinguisher");
    expect(() =>
      command(f.state, f.actors[0], "lists.update", {
        ...list,
        iconKey: "unknown",
      }),
    ).toThrow();
    command(f.state, f.actors[0], "lists.update", { ...list, iconKey: null });
    expect(list.iconKey).toBeNull();
    expect(list.modeLocked).toBe(true);
  });
});
