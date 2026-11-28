import { expect, it, vi } from "vitest";
vi.mock("../src/server/db", () => ({
  hydrateCollectionItems: vi.fn(async () => {}),
  readCollectionState: vi.fn(),
}));
import { itemPage } from "../src/server/collections";
import { stamp, world } from "../src/server/domain";
import { stagingFixtures } from "../src/server/staging-fixtures";
import type { Item } from "../src/shared/model";
import { browseListIds, matchesBrowseLists } from "../src/shared/list-ideas";

function setup() {
  const { state, actors } = stagingFixtures();
  const actor = actors[0];
  const visible = world(state, actor);
  const wish = state.items.find((i) =>
    visible.items.some(
      (v) => v.id === i.id && !v.isRecipient && !v.archived && v.listId,
    ),
  )!;
  const list = state.lists.find((l) => l.id === wish.listId)!;
  const secondList = { ...list, ...stamp(), name: "Another list" };
  state.lists.push(secondList);
  const idea: Item = {
    ...wish,
    ...stamp(),
    listId: undefined,
    creatorId: actor.id,
    visibility: "private" as const,
    spendingListId: list.id,
    title: "Assigned idea",
  };
  state.items = [
    wish,
    { ...wish, ...stamp(), listId: secondList.id, title: "Other list wish" },
    idea,
    { ...idea, ...stamp(), spendingListId: null, title: "Unassigned idea" },
  ];
  state.reservations = [];
  return { state, actor, actors, list, secondList, idea, wish };
}
it("combines people and wish-list filters before pagination with local parity", async () => {
  const f = setup();
  f.state.items.push(
    ...Array.from({ length: 25 }, (_, index) => ({
      ...f.wish,
      ...stamp(),
      title: `Wish ${index}`,
    })),
  );
  const page = await itemPage(f.state, f.actor, {
    scope: "home",
    lists: f.list.id,
    people: f.wish.recipientIds.join(","),
    page: 2,
  });
  expect(page.total).toBe(27);
  expect(page.rows).toHaveLength(3);
  expect(page.lists?.map((list) => list.id)).toEqual(
    expect.arrayContaining([f.list.id, f.secondList.id]),
  );
  const local = world(f.state, f.actor);
  const authorized = new Set(local.lists.map((l) => l.id));
  const matching = local.items.filter((item) =>
    matchesBrowseLists(browseListIds(item, authorized), [f.list.id]),
  );
  expect(matching).toHaveLength(page.total);
  const both = await itemPage(f.state, f.actor, {
    lists: `${f.list.id},${f.secondList.id}`,
  });
  expect(both.total).toBe(28);
  const unassigned = await itemPage(f.state, f.actor, { lists: "unassigned" });
  expect(unassigned.rows.map((i) => i.title)).toEqual(["Unassigned idea"]);
  const person = await itemPage(f.state, f.actor, {
    scope: "person",
    id: f.wish.recipientIds[0],
    tab: "wishes",
    lists: f.secondList.id,
  });
  expect(person.rows.map((i) => i.title)).toEqual(["Other list wish"]);
});
it("does not expose another creator's private spending association through list filters", async () => {
  const f = setup();
  f.idea.creatorId = f.actors[1].id;
  f.idea.visibility = "visible";
  f.idea.groupIds = f.list.groupIds;
  f.state.items = [f.idea];
  const page = await itemPage(f.state, f.actor, { lists: f.list.id });
  expect(page.total).toBe(0);
  expect(page.lists).toEqual([]);
  expect(page.hasUnassigned).toBe(true);
  const unassigned = await itemPage(f.state, f.actor, { lists: "unassigned" });
  expect(unassigned.rows).toHaveLength(1);
  expect(unassigned.rows[0].spendingListId).toBeUndefined();
});
it("ignores stale/inaccessible and removed-recipient idea associations", () => {
  const f = setup();
  expect(browseListIds(f.idea, new Set())).toEqual([]);
  expect(
    browseListIds(
      {
        ...f.idea,
        spendingListId: null,
        spendingAllocations: [
          { recipientId: "removed", listId: f.list.id, share: 1 },
        ],
      },
      new Set([f.list.id]),
    ),
  ).toEqual([]);
});
