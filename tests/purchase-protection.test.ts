import { describe, expect, it } from "vitest";
import { commandWithAudience as command } from "./discussion-command";
import { draw, fixture } from "./privacy-fixture";
import { archiveDueLists, giftView } from "../src/server/domain";
import { protection } from "../src/server/purchase-protection";
import type { Actor, Item, Reservation } from "../src/shared/model";

function setup(purchased = 1) {
  const f = fixture();
  const [owner, buyer] = f.actors;
  const reserve = (item = f.item, actor = buyer, count = purchased) => {
    const created = command(f.state, actor, "reservations.create", {
      itemId: item.id,
      quantity: 2,
      ordinary: true,
    }) as Reservation;
    const reservation = f.state.reservations.find((r) => r.id === created.id)!;
    if (count)
      command(f.state, actor, "reservations.update", {
        ...reservation,
        purchased: count,
      });
    return reservation;
  };
  const reservation = reserve();
  const run = (
    action: string,
    row: { id: string; revision: number } = f.item,
    extra = {},
    actor: Actor = owner,
  ) => command(f.state, actor, action, { ...row, ...extra });
  return { ...f, owner, buyer, reserve, reservation, run };
}

describe("recipient removal preserves private purchases", () => {
  it.each([0, 1, 2])(
    "uses the same controls with %i purchased units",
    (count) => {
      const f = setup(count);
      expect(protection(f.state, f.owner, "items", f.item.id)).toEqual({
        canArchive: true,
        canTrash: true,
        canPurge: true,
        overrideOperations: [],
      });
      f.run("items.archive", f.item, { archived: true });
      f.run("items.trash");
      expect(f.item.archived).toBe(true);
      expect(f.item.deletedAt).toBeTruthy();
      expect(f.reservation.purchased).toBe(count);
      expect(f.reservation.quantity).toBe(2);
      f.run("items.restore");
      f.run("items.archive", f.item, { archived: false });
      expect(giftView(f.state, f.buyer, f.item).available).toBe(
        f.item.quantity - 2,
      );
    },
  );

  it("preserves purchase history through permanent item and list removal", () => {
    for (const kind of ["items", "lists"] as const) {
      const f = setup();
      const row = kind === "items" ? f.item : f.lists[0];
      f.run(`${kind}.trash`, row);
      f.run(`${kind}.purge`, row);
      expect(f.state.items.some((i) => i.id === f.item.id)).toBe(false);
      expect(f.state.reservations).toContain(f.reservation);
      expect(f.reservation).toMatchObject({
        purchased: 1,
        quantity: 2,
        sourceState: "removed",
      });
    }
  });

  it("archives whole collections independently of purchases and scheduled cleanup", () => {
    const f = setup();
    const list = f.lists[0];
    f.run("lists.update", list, { archived: true });
    expect(giftView(f.state, f.owner, f.item).archived).toBe(true);
    f.run("lists.update", list, { archived: false });
    list.archiveAfter = "2000-01-01";
    archiveDueLists(f.state);
    expect(list.archived).toBe(true);
    expect(f.reservation.purchased).toBe(1);
    f.run("lists.trash", list);
    expect(list.deletedAt).toBeTruthy();
  });

  it("removes a purchased product from a group while retaining its plan", () => {
    const f = setup(0);
    const created = command(f.state, f.owner, "items.create", {
      kind: "group",
      listId: f.item.listId,
      title: "A complete set",
      products: [
        { title: "Purchased product", quantity: 2 },
        { title: "Other product" },
      ],
    }) as Item;
    const parent = f.state.items.find((i) => i.id === created.id)!;
    const [purchased, other] = f.state.items.filter(
      (i) => i.parentItemId === parent.id,
    );
    const reservation = f.reserve(purchased, f.buyer, 1);
    f.run("items.update", parent, { products: [other] });
    expect(purchased.deletedAt).toBeTruthy();
    expect(reservation.purchased).toBe(1);
    f.run("items.trash", parent);
    expect(parent.deletedAt).toBeTruthy();
  });

  it("can wrap a purchased wish without revealing its status", () => {
    const f = setup();
    f.run("items.update", f.item, {
      kind: "group",
      archived: true,
      products: [{ ...f.item }, { title: "Another product" }],
    });
    expect(f.reservation.purchased).toBe(1);
  });

  it("keeps recipient controls identical in surprise and transparent modes", () => {
    const f = setup();
    const before = protection(f.state, f.owner, "items", f.item.id);
    f.lists[0].mode = "transparent";
    expect(protection(f.state, f.owner, "items", f.item.id)).toEqual(before);
    expect(before.message).toBeUndefined();
  });

  it("does not expose secret exchange purchases through recipient maintenance", () => {
    const f = fixture();
    const { giver, giverId, exchange } = draw(f);
    const created = command(f.state, giver, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
      exchangeId: exchange.id,
      giverId,
    }) as Reservation;
    const r = f.state.reservations.find((r) => r.id === created.id)!;
    command(f.state, giver, "reservations.update", { ...r, purchased: 1 });
    expect(protection(f.state, f.actors[0], "items", f.item.id)).toMatchObject({
      canTrash: true,
      overrideOperations: [],
    });
  });

  it("keeps recipient admin actions uniform but retains nonrecipient purchase protection", () => {
    const f = setup();
    f.state.people[0].admin = true;
    f.state.people[2].admin = true;
    expect(
      protection(f.state, f.owner, "items", f.item.id).overrideOperations,
    ).toEqual([]);
    expect(() =>
      f.run("items.trash", f.item, { force: true }, f.actors[2]),
    ).toThrow();
    f.run("items.trash");
    expect(f.item.deletedAt).toBeTruthy();
  });

  it("still protects a creator's own purchased gift idea", () => {
    const f = setup(0);
    const created = command(f.state, f.buyer, "items.create", {
      title: "My private gift idea",
      recipientIds: f.item.recipientIds,
      visibility: "private",
      quantity: 2,
    }) as Item;
    const idea = f.state.items.find((i) => i.id === created.id)!;
    f.reserve(idea, f.buyer, 1);
    expect(() => f.run("items.trash", idea, {}, f.buyer)).toThrow(/purchased/i);
  });

  it("does not grant removal rights to shoppers without edit access", () => {
    const f = setup();
    expect(giftView(f.state, f.actors[3], f.item).lifecycle).toEqual({
      canArchive: false,
      canTrash: false,
      canPurge: false,
      overrideOperations: [],
    });
  });
});
