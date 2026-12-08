import { discussionAudience } from "../src/server/discussion-access";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import { commandWithAudience as command } from "./discussion-command";
import { world } from "../src/server/domain";
import {
  spendingHistory,
  spendingView,
  spendingAssignmentPreview,
} from "../src/server/spending";
import type { FriendEntry, Item } from "../src/shared/model";

async function setup(page: Page, withList = false) {
  const f = fixture(),
    actor = f.actors[1];
  const run = (action: string, body: unknown) =>
    command(f.state, actor, action, body);
  run("spending.settings", { enabled: true, summaries: true });
  const friend = withList
    ? undefined
    : (run("friends.create", { name: "Kate Carpenter" }) as FriendEntry);
  const idea = run("items.create", {
    title: "Socks That Protect River Otters",
    recipientIds: [friend?.personId ?? f.state.people[0].id],
    friendEntryId: friend?.id,
    visibility: "private",
    quantity: 1,
    ...(withList ? { spendingListId: f.lists[0].id } : {}),
  }) as Item;
  const occasion = run("spending.occasion", {
    name: "Christmas 2026",
    shared: false,
  }) as { id: string };
  const purchase = run("spending.purchase", {
    itemId: idea.id,
    itemRevision: idea.revision,
    title: idea.title,
    recipientIds: idea.recipientIds,
    amountCents: 1707,
    date: "2026-11-30",
    quantity: 1,
  }) as { id: string };
  await page.addInitScript(() =>
    localStorage.setItem("little-hint:install", "never"),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace("/api/v1/", "");
    try {
      if (/^items\/[^/]+\/discussion-audience$/.test(path)) {
        const q = Object.fromEntries(url.searchParams);
        return route.fulfill({
          json: discussionAudience(
            f.state,
            actor,
            path.split("/")[1],
            q.commentId,
            { ...q, ordinary: q.ordinary === "true" },
          ),
        });
      }
      if (path === "world")
        return route.fulfill({ json: world(f.state, actor) });
      if (path === "spending")
        return route.fulfill({ json: spendingView(f.state, actor) });
      if (path === "spending/history")
        return route.fulfill({
          json: spendingHistory(
            f.state,
            actor,
            Object.fromEntries(url.searchParams),
          ),
        });
      if (path === "spending/assignment-preview")
        return route.fulfill({
          json: spendingAssignmentPreview(
            f.state,
            actor,
            route.request().postDataJSON(),
          ),
        });
      if (route.request().method() !== "GET")
        return route.fulfill({
          json: run(path.replaceAll("/", "."), route.request().postDataJSON()),
        });
      if (path.startsWith("buying/"))
        return route.fulfill({
          json: { rows: [], total: 0, nextCursor: null },
        });
      return route.fulfill({ json: [] });
    } catch (error) {
      return route.fulfill({
        status: 409,
        json: { error: (error as Error).message },
      });
    }
  });
  const open = async () => {
    await page.goto("/buying");
    await page.getByRole("button", { name: /^Purchased \(/ }).click();
    await page
      .getByLabel(`More actions for ${idea.title}`, { exact: true })
      .click();
    await page
      .getByRole("button", { name: "Update purchase", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
  };
  return { ...f, actor, idea, occasion, purchase, open };
}

for (const [width, theme] of [
  [320, "light"],
  [390, "dark"],
  [768, "light"],
  [1440, "dark"],
] as const) {
  test(`personal occasion on a friend's purchase ${width}px ${theme}`, async ({
    page,
  }, info) => {
    const f = await setup(page);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await f.open();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByLabel("Personal occasion", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText("Kate Carpenter's wish list", { exact: true }),
    ).toHaveCount(0);
    await dialog
      .getByLabel("Personal occasion", { exact: true })
      .selectOption(f.occasion.id);
    await dialog
      .getByRole("heading", { name: "Organize this gift" })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath(`personal-occasion-${width}-${theme}.png`),
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const accessibility = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .analyze();
    expect(
      accessibility.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      ),
    ).toEqual([]);
    await dialog
      .getByRole("button", { name: "Save purchase", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    expect(
      f.state.spendingRecords.find((r) => r.id === f.purchase.id)?.occasionId,
    ).toBe(f.occasion.id);
    await f.open();
    await expect(
      dialog.getByLabel("Personal occasion", { exact: true }),
    ).toHaveValue(f.occasion.id);
    await dialog
      .getByLabel("Personal occasion", { exact: true })
      .selectOption("");
    await dialog
      .getByRole("button", { name: "Save purchase", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    expect(
      f.state.spendingRecords.find((r) => r.id === f.purchase.id)?.occasionId,
    ).toBeUndefined();
  });
}

test("adds an occasion inline and keeps an assigned occasion visible alongside a list", async ({
  page,
}) => {
  const f = await setup(page, true);
  await f.open();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByLabel("Personal occasion", { exact: true }),
  ).toBeHidden();
  await dialog.getByText("Add a personal occasion", { exact: true }).click();
  await dialog
    .getByRole("button", { name: "Add personal occasion", exact: true })
    .click();
  await dialog.getByLabel("New occasion name").fill("Kate's birthday");
  await dialog
    .getByRole("button", { name: "Add occasion", exact: true })
    .click();
  await expect(
    dialog.getByLabel("Personal occasion", { exact: true }),
  ).not.toHaveValue("");
  await dialog
    .getByRole("button", { name: "Save purchase", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  const saved = f.state.spendingRecords.find((r) => r.id === f.purchase.id)!;
  expect(saved.listId).toBe(f.lists[0].id);
  expect(saved.occasionId).toBe(
    f.state.spendingOccasions.find((o) => o.name === "Kate's birthday")?.id,
  );
  await f.open();
  await expect(
    dialog.getByLabel("Personal occasion", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByLabel("Personal occasion", { exact: true }),
  ).toHaveValue(saved.occasionId!);
});

test("reviews an existing purchase before applying an idea's new default", async ({
  page,
}) => {
  const f = await setup(page);
  await page.goto(`/gift/${f.idea.id}`);
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Personal occasion", { exact: true })
    .selectOption(f.occasion.id);
  const apply = dialog.getByRole("checkbox", {
    name: "Also apply to my existing plans and purchases without a personal occasion",
    exact: true,
  });
  await expect(apply).not.toBeChecked();
  await apply.check();
  await expect(
    dialog.getByText(`${f.idea.title} · Purchase`, { exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  expect(
    f.state.items.find((i) => i.id === f.idea.id)?.spendingOccasionId,
  ).toBe(f.occasion.id);
  expect(
    f.state.spendingRecords.find((r) => r.id === f.purchase.id)?.occasionId,
  ).toBe(f.occasion.id);
});

test("Spending pairs current and historical event members and repairs stale links", async ({
  page,
}, info) => {
  const f = await setup(page, true);
  const current = f.state.people[0].id;
  const historical = f.state.people[1].id;
  const unrelated = f.state.people[2].id;
  const event = {
    ...f.state.lists[0],
    id: "11111111-1111-4111-8111-111111111111",
    name: "Current event",
    groupId: f.state.groups[0].id,
    participantIds: [current],
    mode: "surprise" as const,
    archived: false,
    description: "",
    timeZone: "UTC",
    revealExchangeGivers: false,
  };
  f.state.groupEvents.push(event);
  const record = f.state.spendingRecords.find((r) => r.id === f.purchase.id)!;
  record.recipientIds = [historical];
  record.recipientNames = [f.state.people[1].name];
  record.allocations = [
    {
      recipientId: historical,
      share: 1,
      eventId: event.id,
      eventName: event.name,
    },
  ];
  await page.goto("/buying/spending");
  const person = page.getByLabel("Person", { exact: true });
  const occasion = page.getByLabel("Occasion", { exact: true });
  await occasion.selectOption("event:" + event.id);
  await expect(person.locator("option")).toHaveCount(3);
  await expect(
    person.locator('option[value="' + historical + '"]'),
  ).toHaveCount(1);
  await expect(person.locator('option[value="' + unrelated + '"]')).toHaveCount(
    0,
  );
  await person.selectOption(historical);
  await expect(
    occasion.locator('optgroup[label="Group events"] option'),
  ).toHaveCount(1);
  await occasion.selectOption("");
  await person.selectOption(unrelated);
  await expect(occasion.locator('optgroup[label="Group events"]')).toHaveCount(
    0,
  );
  await page.goto(
    "/buying/spending?event=" + event.id + "&person=" + unrelated,
  );
  await expect(person).toHaveValue("");
  await expect(occasion).toHaveValue("event:" + event.id);
  await expect(
    page.getByRole("status").filter({ hasText: "Person filter cleared" }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("linked-spending-filters.png"),
    fullPage: true,
  });
});
