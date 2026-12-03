import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { stagingFixtures } from "../src/server/staging-fixtures";
import { emptyState, type Item, type List } from "../src/shared/model";
import { stamp } from "../src/server/domain-common";
import { command, DomainError, giftView, world } from "../src/server/domain";
import { itemPage } from "../src/server/collections";

async function preview(page: Page) {
  const fixture = stagingFixtures();
  const actor = fixture.actors[0];
  const person = fixture.state.people.find((p) => p.userId === actor.id)!;
  const state = emptyState();
  state.people.push(person);
  const source: List = {
    ...stamp(),
    name: "Birthday wishes",
    ownerIds: [person.id],
    pendingOwnerIds: [],
    groupIds: [],
    mode: "surprise",
    modeLocked: false,
    archived: false,
    description: "",
  };
  const destination: List = { ...source, ...stamp(), name: "Next year" };
  state.lists.push(source, destination);
  const item = (title: string): Item => ({
    ...stamp(),
    title,
    description: "A wish to keep",
    url: "",
    image: "",
    priceCents: 1200,
    currency: "USD",
    quantity: 1,
    creatorId: actor.id,
    recipientIds: [person.id],
    listId: source.id,
    visibility: "private",
    groupIds: [],
    tags: [],
    archived: false,
  });
  const archived = { ...item("Archived coffee maker"), archived: true };
  const planned = item("A planned wish");
  state.items.push(
    archived,
    planned,
    ...Array.from({ length: 25 }, (_, i) =>
      item(`Wish ${String(i + 1).padStart(2, "0")}`),
    ),
  );
  state.items.push({
    ...archived,
    ...stamp(),
    listId: destination.id,
    archived: false,
  });
  state.reservations.push({
    ...stamp(),
    itemId: planned.id,
    buyerId: fixture.actors[1].id,
    quantity: 1,
    purchased: 0,
    former: false,
    titleSnapshot: planned.title,
  });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1/", "");
    try {
      if (path === "world")
        return route.fulfill({
          json: { ...world(state, actor), environment: "development" },
        });
      if (
        route.request().method() === "POST" &&
        ["items/reuse", "items/reuse-options"].includes(path)
      )
        return route.fulfill({
          json: command(
            state,
            actor,
            path.replace("/", "."),
            route.request().postDataJSON(),
          ),
        });
      if (path === "items")
        return route.fulfill({
          json: await itemPage(
            state,
            actor,
            Object.fromEntries(url.searchParams),
            async () => {},
          ),
        });
      if (path.startsWith("items/")) {
        const found = state.items.find((i) => i.id === path.split("/")[1]);
        if (found)
          return route.fulfill({ json: giftView(state, actor, found) });
      }
      return route.fulfill({
        status: 404,
        json: { error: "Not in this fixture" },
      });
    } catch (error) {
      return route.fulfill({
        status: error instanceof DomainError ? error.status : 400,
        json: { error: (error as Error).message },
      });
    }
  });
  return { state, actor, source, destination, archived, planned };
}

for (const [width, theme] of [
  [393, "dark"],
  [1440, "light"],
] as const) {
  test(`wish reuse preserves history and reviews batch destinations at ${width}px`, async ({
    page,
  }, info) => {
    const f = await preview(page);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.goto(`/gift/${f.archived.id}`);
    await page
      .getByLabel(`Actions for ${f.archived.title}`, { exact: true })
      .click();
    await page
      .getByRole("button", { name: "Copy to another list", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Selected wish")).toContainText(
      f.archived.title,
    );
    await expect(
      dialog.getByRole("button", { name: "Change selection" }),
    ).toHaveCount(0);
    await expect(dialog.getByText("1 selected", { exact: true })).toHaveCount(
      0,
    );
    await page.screenshot({
      path: info.outputPath(`reuse-single-selection-${width}-${theme}.png`),
    });
    await dialog
      .getByRole("combobox", { name: "Destination wish list" })
      .fill("Next");
    await page.getByRole("option", { name: /Next year/ }).click();
    await dialog
      .getByRole("button", { name: "Review destination", exact: true })
      .click();
    await expect(
      dialog.getByRole("heading", { name: "Review destination" }),
    ).toBeFocused();
    await page.screenshot({
      path: info.outputPath(`reuse-single-${width}-${theme}.png`),
    });
    await dialog
      .getByRole("button", { name: "Copy wishes", exact: true })
      .click();
    await expect(dialog.getByRole("alert")).toContainText("matching wish");
    expect(
      f.state.items.filter((i) => i.listId === f.destination.id),
    ).toHaveLength(1);
    await dialog
      .getByRole("button", { name: "Review destination", exact: true })
      .click();
    await dialog
      .getByLabel("Add another entry if a matching wish already exists")
      .check();
    await dialog
      .getByRole("button", { name: "Copy wishes", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    expect(
      f.state.items.filter((i) => i.listId === f.destination.id),
    ).toHaveLength(2);
    expect(f.archived.archived).toBe(true);

    await page.goto(`/gift/${f.planned.id}`);
    await page
      .getByLabel(`Actions for ${f.planned.title}`, { exact: true })
      .click();
    await page
      .getByRole("button", { name: "Move to another list", exact: true })
      .click();
    await expect(
      dialog.getByText(/One or more selected wishes cannot be moved/),
    ).toBeVisible();
    await dialog
      .getByRole("combobox", { name: "Destination wish list" })
      .fill("Next");
    await page.getByRole("option", { name: /Next year/ }).click();
    await expect(
      dialog.getByRole("button", { name: "Review destination", exact: true }),
    ).toBeDisabled();
    expect(f.planned.listId).toBe(f.source.id);

    await page.goto(`/lists/${f.source.id}`);
    await page
      .getByLabel(`List actions for ${f.source.name}`, { exact: true })
      .click();
    await page
      .getByRole("button", { name: "Copy or move wishes", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Select all on this page", exact: true })
      .click();
    await expect(
      dialog.getByText("24 selected", { exact: true }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    await dialog.getByLabel("Wish 25", { exact: true }).check();
    await expect(
      dialog.getByText("25 selected", { exact: true }),
    ).toBeVisible();
    await dialog
      .getByRole("button", { name: "Create a new wish list", exact: true })
      .click();
    await dialog
      .getByLabel("List name", { exact: true })
      .fill("Wishes for later");
    await dialog
      .getByLabel("How should gifting work?", { exact: true })
      .selectOption("after-giving");
    await dialog
      .getByRole("button", { name: "Review destination", exact: true })
      .click();
    await expect(dialog).toContainText(
      "25 wishes will be copied to Wishes for later",
    );
    await expect(dialog).toContainText("Reveal after giving");
    await expect(dialog).toContainText("Plans and discussion stay private");
    expect(
      await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    expect(
      (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`reuse-batch-review-${width}-${theme}.png`),
    });
    await dialog
      .getByRole("button", { name: "Copy wishes", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    const created = f.state.lists.find((l) => l.name === "Wishes for later")!;
    expect(created.mode).toBe("after-giving");
    const copies = f.state.items.filter((i) => i.listId === created.id);
    expect(copies).toHaveLength(25);
    expect(copies.every((i) => !i.archived)).toBe(true);
    expect(f.state.reservations[0].itemId).toBe(f.planned.id);
  });
}
