import { expect, it } from "vitest";
import { command } from "../src/server/domain";
import { stagingFixtures } from "../src/server/staging-fixtures";
import { cancelledBuying } from "../src/server/buying-history";
import { reconcileAccess } from "../src/server/domain-access";
function setup() {
  const { state, actors } = stagingFixtures();
  const actor = actors.find((a) =>
    state.reservations.some((r) => r.buyerId === a.id && r.quantity > 0),
  )!;
  const reservation = state.reservations.find(
    (r) => r.buyerId === actor.id && r.quantity > 0,
  )!;
  reservation.quantity = 1;
  reservation.purchased = 0;
  delete reservation.inHandQuantity;
  delete reservation.givenQuantity;
  return { state, actors, actor, reservation };
}
it("records who cancelled and resolves their current name without inventing legacy attribution", () => {
  const f = setup();
  command(f.state, f.actor, "reservations.update", {
    id: f.reservation.id,
    revision: f.reservation.revision,
    quantity: 0,
    purchased: 0,
  });
  expect(f.reservation.cancellation).toMatchObject({
    actorId: f.actor.id,
    reason: "buyer",
  });
  const person = f.state.people.find((p) => p.userId === f.actor.id)!;
  person.name = "Updated name";
  const result = cancelledBuying(f.state, f.actor, {}).rows.find(
    (r) => r.id === f.reservation.id,
  )!;
  expect(result.cancellationActorName).toBe("Updated name");
  delete f.reservation.cancellation;
  expect(
    cancelledBuying(f.state, f.actor, {}).rows.find(
      (r) => r.id === f.reservation.id,
    )?.cancellationActorName,
  ).toBeUndefined();
});
it("records automatic access cancellation without assigning an unrelated buyer", () => {
  const f = setup();
  const item = f.state.items.find((i) => i.id === f.reservation.itemId)!;
  const list = f.state.lists.find((l) => l.id === item.listId)!;
  list.groupIds = [];
  reconcileAccess(f.state);
  expect(f.reservation.quantity).toBe(0);
  expect(f.reservation.cancellation).toMatchObject({ reason: "access" });
  expect(f.reservation.cancellation?.actorId).toBeUndefined();
});
it("attributes access revoked by a group owner to that owner", () => {
  const f = setup();
  const item = f.state.items.find((i) => i.id === f.reservation.itemId)!;
  const list = f.state.lists.find((l) => l.id === item.listId)!;
  const group = f.state.groups.find(
    (g) =>
      list.groupIds.includes(g.id) &&
      g.memberIds.includes(f.actor.id) &&
      g.ownerId !== f.actor.id,
  )!;
  const owner = f.actors.find((actor) => actor.id === group.ownerId)!;
  command(f.state, owner, "groups.remove", {
    groupId: group.id,
    userId: f.actor.id,
  });
  expect(f.reservation.quantity).toBe(0);
  expect(f.reservation.cancellation).toMatchObject({
    actorId: owner.id,
    reason: "access",
  });
});
