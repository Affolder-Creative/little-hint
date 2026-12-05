import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import {
  command,
  DomainError,
  giftView,
  stamp,
  world,
} from "../src/server/domain";
import { itemPage } from "../src/server/collections";
import { discussionAudience } from "../src/server/discussion-access";
import type { Item, List } from "../src/shared/model";
import { expectDialogFieldsToFit } from "./browser-helpers";

async function preview(page: Page, joint = false) {
  const f = fixture();
  const actor = f.actors[1];
  f.state.people[0].name = "Jordan";
  f.state.people[3].name = "Sam";
  f.lists[0].name = "Jordan’s Christmas";
  const birthday = command(f.state, f.actors[0], "lists.create", {
    name: "Jordan’s Birthday",
    ownerIds: [f.state.people[0].id],
    groupIds: [f.group.id],
    mode: "surprise",
  }) as List;
  const recipients = joint
    ? [f.state.people[0], f.state.people[3]]
    : [f.state.people[0]];
  const created = command(f.state, actor, "items.create", {
    title: "Seph Schlueter – Fingerprints (Vinyl)",
    description: "A favorite album for the collection.",
    recipientIds: recipients.map((p) => p.id),
    visibility: "hidden",
    groupIds: [f.group.id],
    quantity: 1,
    priceCents: 2500,
  }) as Item;
  const idea = f.state.items.find((i) => i.id === created.id)!;
  idea.spendingAllocations = recipients.map((p, index) => ({
    recipientId: p.id,
    share: joint ? (index ? 0.4 : 0.6) : 1,
    listId: index ? null : f.lists[0].id,
  }));
  await page.addInitScript(() =>
    localStorage.setItem("little-hint:install", "never"),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1/", "");
    try {
      if (path === "world")
        return route.fulfill({
          json: { ...world(f.state, actor), environment: "development" },
        });
      if (
        route.request().method() === "POST" &&
        path.startsWith("items/idea-reuse")
      )
        return route.fulfill({
          json: command(
            f.state,
            actor,
            path.replace("/", "."),
            route.request().postDataJSON(),
          ),
        });
      if (path === "items")
        return route.fulfill({
          json: await itemPage(
            f.state,
            actor,
            Object.fromEntries(url.searchParams),
            async () => {},
          ),
        });
      if (path.endsWith("/discussion-audience"))
        return route.fulfill({
          json: discussionAudience(f.state, actor, path.split("/")[1]),
        });
      if (/^items\/[^/]+$/.test(path)) {
        const item = f.state.items.find((i) => i.id === path.split("/")[1]);
        if (item)
          return route.fulfill({ json: giftView(f.state, actor, item) });
      }
      return route.fulfill({
        status: 404,
        json: { message: "Unavailable in preview" },
      });
    } catch (error) {
      return route.fulfill({
        status: error instanceof DomainError ? error.status : 400,
        json: { error: (error as Error).message },
      });
    }
  });
  return { ...f, actor, idea, birthday, recipients };
}

async function openAction(page: Page, title: string, action: string) {
  await page.getByLabel(`Actions for ${title}`, { exact: true }).click();
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

for (const width of [393, 768, 1440]) {
  for (const theme of ["light", "dark"]) {
    test(`copy and planned-list dialogs at ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const f = await preview(page);
      await page.setViewportSize({ width, height: 960 });
      await page.addInitScript(
        (value) => localStorage.setItem("little-hint:theme", value),
        theme,
      );
      await page.goto(`/gift/${f.idea.id}`);
      const reserve = page.getByRole("button", {
        name: "Reserve gift",
        exact: true,
      });
      const report = page.getByRole("button", {
        name: "Someone else bought this",
        exact: true,
      });
      await reserve.scrollIntoViewIfNeeded();
      const reserveBounds = (await reserve.boundingBox())!;
      const reportBounds = (await report.boundingBox())!;
      expect(reportBounds.y).toBeGreaterThanOrEqual(
        reserveBounds.y + reserveBounds.height + 8,
      );
      expect(Math.abs(reportBounds.x - reserveBounds.x)).toBeLessThanOrEqual(1);
      expect(reportBounds.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({
        path: info.outputPath("purchase-action-spacing.png"),
      });
      await openAction(page, f.idea.title, "Copy gift idea");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Visible to only you");
      await expectDialogFieldsToFit(page);
      await page.screenshot({ path: info.outputPath("copy-gift-idea.png") });
      expect(
        (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
      ).toEqual([]);
      await dialog
        .getByRole("combobox", { name: "Plan the copy for", exact: true })
        .selectOption(f.birthday.id);
      await dialog
        .getByRole("button", { name: "Review copy", exact: true })
        .click();
      await expect(dialog).toContainText(f.birthday.name);
      await dialog
        .getByRole("button", { name: "Copy gift idea", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      const copy = f.state.items.find(
        (i) => i.title === f.idea.title && i.id !== f.idea.id,
      )!;
      expect(copy.visibility).toBe("private");
      expect(copy.archived).toBe(false);
      expect(copy.spendingAllocations?.[0].listId).toBe(f.birthday.id);
      await expect(page).toHaveURL(new RegExp(`/gift/${copy.id}$`));
      await openAction(page, copy.title, "Change planned list");
      await expect(dialog).toContainText("Sharing stays the same");
      await expectDialogFieldsToFit(page);
      await page.screenshot({
        path: info.outputPath("change-planned-list.png"),
      });
      expect(
        (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
      ).toEqual([]);
      await dialog
        .getByRole("combobox", { name: "Plan for a wish list", exact: true })
        .selectOption("");
      await dialog
        .getByRole("button", { name: "Review change", exact: true })
        .click();
      await dialog
        .getByRole("button", { name: "Save planned lists", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      expect(copy.spendingAllocations?.[0].listId ?? null).toBeNull();
      expect(f.idea.spendingAllocations?.[0].listId).toBe(f.lists[0].id);
    });
  }
}

test("joint idea keeps recipient shares with separate planned lists", async ({
  page,
}) => {
  const f = await preview(page, true);
  await page.goto(`/gift/${f.idea.id}`);
  await openAction(page, f.idea.title, "Change planned list");
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Plan for Jordan", exact: true })
    .selectOption(f.birthday.id);
  await dialog
    .getByRole("combobox", { name: "Plan for Sam", exact: true })
    .selectOption(f.lists[3].id);
  await dialog
    .getByRole("button", { name: "Review change", exact: true })
    .click();
  await expect(dialog).toContainText(f.birthday.name);
  await expect(dialog).toContainText(f.lists[3].name);
  await dialog
    .getByRole("button", { name: "Save planned lists", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  expect(f.idea.spendingAllocations).toMatchObject([
    { recipientId: f.recipients[0].id, share: 0.6, listId: f.birthday.id },
    { recipientId: f.recipients[1].id, share: 0.4, listId: f.lists[3].id },
  ]);
  expect(f.idea.visibility).toBe("hidden");
});

test("archived copy reviews duplicates and recovers from a stale destination", async ({
  page,
}) => {
  const f = await preview(page);
  f.idea.archived = true;
  const matching = { ...f.idea, ...stamp(), archived: false };
  f.state.items.push(matching);
  await page.goto(`/gift/${f.idea.id}`);
  await openAction(page, f.idea.title, "Copy gift idea");
  const dialog = page.getByRole("dialog");
  const select = dialog.getByRole("combobox", {
    name: "Plan the copy for",
    exact: true,
  });
  await select.selectOption(f.birthday.id);
  await dialog
    .getByRole("button", { name: "Review copy", exact: true })
    .click();
  const save = dialog.getByRole("button", {
    name: "Copy gift idea",
    exact: true,
  });
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Copy anyway, keeping the matching gifts").check();
  f.state.lists.find((list) => list.id === f.birthday.id)!.revision++;
  await save.click();
  await expect(select).toHaveValue(f.birthday.id);
  await expect(dialog.getByRole("alert")).toContainText("changed");
  expect(
    f.state.items.filter((item) => item.title === f.idea.title),
  ).toHaveLength(2);
  await dialog
    .getByRole("button", { name: "Review copy", exact: true })
    .click();
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Copy anyway, keeping the matching gifts").check();
  await save.click();
  await expect(dialog).toHaveCount(0);
  const copies = f.state.items.filter((item) => item.title === f.idea.title);
  expect(copies).toHaveLength(3);
  expect(copies[2]).toMatchObject({ archived: false, visibility: "private" });
  expect(f.idea.archived).toBe(true);
});
