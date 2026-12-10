import { describe, it, expect } from "vitest";
import { fixture } from "./privacy-fixture";
import { command, world, giftView, giftSummary } from "../src/server/domain";
import { commandWithAudience } from "./discussion-command";
import {
  reviewPolicyOverride,
  applyPolicyOverride,
} from "../src/server/admin-gifting-policy";
import { reconcileListPolicies } from "../src/server/list-policy";
import { receivedGiftRows } from "../src/server/giving";
import type { Item, Mode } from "../src/shared/model";

function setup(revealAfter?: string) {
  const f = fixture(revealAfter);
  f.state.people[0].admin = true;
  f.state.people[2].admin = true;
  const request = (mode: Mode = "transparent") => ({
    kind: "lists",
    id: f.lists[0].id,
    mode,
  });
  const apply = (mode: Mode = "transparent", actor = f.actors[2]) => {
    const p = request(mode);
    const review = reviewPolicyOverride(f.state, actor, p);
    return applyPolicyOverride(f.state, actor, {
      ...p,
      token: review.token,
      reason: "Correct occasion privacy",
      confirmation: "OVERRIDE",
      confirmRecipient: true,
      confirmScheduleRemoval: true,
    });
  };
  return { ...f, request, apply };
}
describe("reviewed gifting overrides", () => {
  it("requires current app admin role and content access, including at confirmation", () => {
    const f = setup();
    expect(() =>
      reviewPolicyOverride(f.state, f.actors[1], f.request()),
    ).toThrow("administration");
    const review = reviewPolicyOverride(f.state, f.actors[2], f.request());
    f.group.memberIds = f.group.memberIds.filter((id) => id !== f.actors[2].id);
    expect(() =>
      applyPolicyOverride(f.state, f.actors[2], {
        ...f.request(),
        token: review.token,
        reason: "Correction",
        confirmation: "OVERRIDE",
      }),
    ).toThrow("not available");
    f.state.people[0].admin = false;
    expect(() =>
      reviewPolicyOverride(f.state, f.actors[0], f.request()),
    ).toThrow("administration");
  });
  it("requires extra self-list confirmation without exposing activity", () => {
    const f = setup();
    const review = reviewPolicyOverride(f.state, f.actors[0], f.request());
    expect(review.recipient).toBe(true);
    expect(() =>
      applyPolicyOverride(f.state, f.actors[0], {
        ...f.request(),
        token: review.token,
        reason: "Correction",
        confirmation: "OVERRIDE",
      }),
    ).toThrow("Confirm");
    f.apply("transparent", f.actors[0]);
    expect(f.lists[0].modeLocked).toBe(false);
    for (const actor of f.actors) {
      const list = world(f.state, actor).lists.find(
        (l) => l.id === f.lists[0].id,
      )!;
      expect(list.policyOverride).toEqual({
        oldMode: "surprise",
        newMode: "transparent",
      });
      expect(JSON.stringify(list)).not.toContain("Correction");
    }
    expect(f.state.notificationBatches).toHaveLength(0);
  });
  it("reprojects existing plans, keeps historical notes private, and never clears the lock", () => {
    const f = setup();
    commandWithAudience(f.state, f.actors[1], "comments.create", {
      itemId: f.item.id,
      body: "Secret note",
    });
    const before = {
      revision: f.lists[0].revision,
      createdAt: f.lists[0].createdAt,
    };
    commandWithAudience(f.state, f.actors[1], "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
    });
    expect(f.lists[0]).toMatchObject(before);
    const plans = structuredClone(f.state.reservations);
    f.apply();
    expect(f.lists[0].modeLocked).toBe(true);
    expect(
      f.state.reservations.map(({ id, quantity, purchased, buyerId }) => ({
        id,
        quantity,
        purchased,
        buyerId,
      })),
    ).toEqual(
      plans.map(({ id, quantity, purchased, buyerId }) => ({
        id,
        quantity,
        purchased,
        buyerId,
      })),
    );
    expect(
      JSON.stringify(giftView(f.state, f.actors[0], f.item)),
    ).not.toContain("Secret note");
    f.state.reservations = [];
    reconcileListPolicies(f.state);
    expect(() =>
      command(f.state, f.actors[0], "lists.update", {
        ...f.lists[0],
        mode: "surprise",
      }),
    ).toThrow("Gifting mode");
  });
  it("requires confirmed schedule removal, including an already open summary", () => {
    const f = setup("2020-01-01");
    f.lists[0].revealExchangeGivers = true;
    const p = f.request("after-giving");
    const review = reviewPolicyOverride(f.state, f.actors[2], p);
    expect(review.removeSchedule).toBe(true);
    expect(() =>
      applyPolicyOverride(f.state, f.actors[2], {
        ...p,
        token: review.token,
        reason: "Correction",
        confirmation: "OVERRIDE",
      }),
    ).toThrow("summary");
    f.apply("after-giving");
    expect(f.lists[0]).toMatchObject({
      revealAfter: null,
      revealExchangeGivers: false,
      modeLocked: false,
    });
    expect(() => giftSummary(f.state, f.actors[0], f.lists[0].id)).toThrow();
  });
  it("binds reviews to actor, requested mode, current policy and complete event scope", () => {
    const f = setup();
    const p = f.request();
    const review = reviewPolicyOverride(f.state, f.actors[2], p);
    for (const patch of [{ mode: "after-giving" }, {}]) {
      if (!Object.keys(patch).length) f.apply("after-giving");
      expect(() =>
        applyPolicyOverride(f.state, f.actors[2], {
          ...p,
          ...patch,
          token: review.token,
          reason: "Correction",
          confirmation: "OVERRIDE",
        }),
      ).toThrow("Review");
    }
    const created = command(f.state, f.actors[0], "group-events.create", {
      name: "Event",
      groupId: f.group.id,
      participantIds: f.state.people.slice(0, 2).map((p) => p.id),
      mode: "surprise",
    }) as { id: string };
    const event = f.state.groupEvents.find((e) => e.id === created.id)!;
    const linked = f.state.lists.filter((l) => l.groupEventId === event.id);
    const wish = command(f.state, f.actors[0], "items.create", {
      listId: linked[0].id,
      title: "Event gift",
    }) as Item;
    commandWithAudience(f.state, f.actors[1], "reservations.create", {
      itemId: wish.id,
      quantity: 1,
    });
    command(f.state, f.actors[0], "group-events.update", {
      ...event,
      participantIds: [f.state.people[1].id],
    });
    const target = { kind: "group-events", id: event.id, mode: "transparent" };
    const preview = reviewPolicyOverride(f.state, f.actors[0], target);
    expect(preview.recipient).toBe(true); // Includes the archived former participant.
    applyPolicyOverride(f.state, f.actors[0], {
      ...target,
      token: preview.token,
      reason: "Correction",
      confirmation: "OVERRIDE",
      confirmRecipient: true,
    });
    expect(
      linked.every(
        (l) => l.mode === "transparent" && l.modeLocked && l.policyOverride,
      ),
    ).toBe(true);
    expect(linked[0].archived).toBe(true);
  });
  it("rejects stale offer and purchase edits, including a round trip back to the same mode", () => {
    const f = setup();
    commandWithAudience(f.state, f.actors[1], "contribution-offers.create", {
      itemId: f.item.id,
      amountCents: 100,
    });
    const offer = f.state.contributionOffers[0];
    f.apply("transparent");
    f.apply("surprise");
    expect(() =>
      command(f.state, f.actors[1], "contribution-offers.update", {
        id: offer.id,
        revision: offer.revision,
        amountCents: 200,
      }),
    ).toThrow("Gifting policy changed");
    expect(offer.amountCents).toBe(100);
    command(f.state, f.actors[1], "contribution-offers.update", {
      id: offer.id,
      revision: offer.revision,
      amountCents: 200,
      expectedPolicyRevisions: { [f.lists[0].id]: f.lists[0].policyRevision },
    });
    expect(f.lists[0].modeLocked).toBe(false);
  });
  it("keeps the overridden receipt policy after source deletion and preserves ordinary arrival edits", () => {
    const f = setup();
    commandWithAudience(f.state, f.actors[1], "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
    });
    const r = f.state.reservations[0];
    command(f.state, f.actors[1], "reservations.update", {
      ...r,
      purchased: 1,
    });
    command(f.state, f.actors[1], "buying.given", {
      id: r.id,
      revision: r.revision,
      source: "reservation",
      givenQuantity: 1,
      inHandQuantity: 0,
    });
    f.apply("transparent");
    expect(receivedGiftRows(f.state, f.actors[0])).toHaveLength(1);
    f.apply("surprise");
    expect(() =>
      command(f.state, f.actors[1], "spending.update-purchase", {
        reservationId: r.id,
      }),
    ).toThrow("Gifting policy changed");
    command(f.state, f.actors[1], "buying.arrival", {
      id: r.id,
      revision: r.revision,
      source: "reservation",
      inHandQuantity: 0,
    });
    f.state.items = f.state.items.filter((i) => i.id !== f.item.id);
    f.state.lists = f.state.lists.filter((l) => l.id !== f.lists[0].id);
    expect(receivedGiftRows(f.state, f.actors[0])).toHaveLength(0);
    expect(f.state.receivedGifts[0].mode).toBe("surprise");
  });
});
