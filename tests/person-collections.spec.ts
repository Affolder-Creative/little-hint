import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import { command, world } from "../src/server/domain";
import { itemPage } from "../src/server/collections";
import type { Item } from "../src/shared/model";

async function setup(
  page: Page,
  options: {
    shared?: boolean;
    admin?: boolean;
    paged?: boolean;
    viewerIndex?: number;
  } = {},
) {
  const f = fixture();
  const giver = f.actors[1];
  const viewerIndex = options.viewerIndex ?? 0;
  const viewer = f.actors[viewerIndex];
  if (options.admin) f.state.people[viewerIndex].admin = true;
  const idea = command(f.state, giver, "items.create", {
    title: options.shared ? "Shared reading idea" : "Secret reading idea",
    recipientIds: [f.state.people[0].id],
    visibility: options.shared ? "visible" : "hidden",
    groupIds: [f.group.id],
  }) as Item;
  command(f.state, giver, "reservations.create", {
    itemId: f.item.id,
    quantity: 1,
    ordinary: true,
    expectedListMode: "surprise",
  });
  command(f.state, giver, "reservations.update", {
    ...f.state.reservations[0],
    purchased: 1,
  });
  await page.addInitScript(() =>
    localStorage.setItem("little-hint:install", "never"),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1/", "");
    if (path === "world") {
      const data = world(f.state, viewer);
      return route.fulfill({
        json: options.paged
          ? { ...data, paged: true, items: [], buying: [] }
          : data,
      });
    }
    if (path === "items")
      return route.fulfill({
        json: await itemPage(
          f.state,
          viewer,
          Object.fromEntries(url.searchParams),
          async () => {},
        ),
      });
    if (path === "admin/administrators" || path === "imports")
      return route.fulfill({ json: [] });
    if (path.startsWith("buying/"))
      return route.fulfill({ json: { rows: [], nextCursor: null } });
    return route.fulfill({
      status: 404,
      json: { error: "Not available in this preview" },
    });
  });
  return { ...f, idea, person: f.state.people[0] };
}

for (const paged of [false, true]) {
  test(`own empty ideas tab is omitted and deep link normalized, paged=${paged}`, async ({
    page,
  }) => {
    const f = await setup(page, { paged });
    await page.goto(`/people/${f.person.id}?tab=ideas&keep=yes`);
    await expect(
      page.getByRole("heading", { name: "On my wish lists" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tablist", { name: "Items and gift ideas" }),
    ).toHaveCount(0);
    await expect(page).toHaveURL(
      new RegExp(`/people/${f.person.id}\\?keep=yes$`),
    );
    await expect(page.getByText("Secret reading idea")).toHaveCount(0);
    await expect(
      page.getByText("Wishes from your wish lists, gathered in one place."),
    ).toBeVisible();
  });
  test(`explicit shared ideas stay accessible after an empty search, paged=${paged}`, async ({
    page,
  }) => {
    const f = await setup(page, { paged, shared: true });
    await page.goto(`/people/${f.person.id}?tab=ideas`);
    await expect(
      page.getByRole("tab", { name: "Gift ideas shared with you" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByText("Gift ideas others have chosen to share with you."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Shared reading idea", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("searchbox", { name: "Search gift ideas" })
      .fill("no matching title");
    await expect(
      page.getByRole("tab", { name: "Gift ideas shared with you" }),
    ).toBeVisible();
    await expect(page.getByText("Secret reading idea")).toHaveCount(0);
  });
}

test("other people's collections explain visibility and authorized admin reasons", async ({
  page,
}) => {
  const f = await setup(page, { viewerIndex: 1, admin: true });
  await page.goto(`/people/${f.person.id}`);
  await expect(
    page.getByText(
      "Wishes from Recipient’s wish lists that you can access, gathered in one place.",
    ),
  ).toBeVisible();
  await page.getByLabel("Actions for Audit surprise", { exact: true }).click();
  const group = page.getByRole("group", {
    name: "Admin override",
    exact: true,
  });
  await expect(
    group.getByText(
      "This gift is marked as purchased. These actions require an admin review and reason.",
    ),
  ).toBeVisible();
  await group
    .getByRole("button", { name: "Archive item…", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Archive with admin override" }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: /Reason for override/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Gift ideas for Recipient" }).click();
  await expect(
    page.getByText(
      "Ideas you’ve saved or that others have shared with you for Recipient. Each idea has its own sharing settings.",
    ),
  ).toBeVisible();
});

for (const width of [320, 768, 1440])
  for (const theme of ["light", "dark"]) {
    test(`protected admin menu ${width}px ${theme}`, async ({ page }, info) => {
      const f = await setup(page, { admin: true });
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (theme) => localStorage.setItem("little-hint:theme", theme),
        theme,
      );
      await page.goto(`/people/${f.person.id}`);
      await page
        .getByLabel("Actions for Audit surprise", { exact: true })
        .click();
      const group = page.getByRole("group", {
        name: "Admin override",
        exact: true,
      });
      await expect(group).toBeVisible();
      await expect(
        group.getByRole("button", { name: "Archive item…", exact: true }),
      ).toBeEnabled();
      await expect(
        group.getByRole("button", { name: "Move to Trash…", exact: true }),
      ).toBeEnabled();
      await expect(
        group.getByRole("button", { name: "Move to Trash…", exact: true }),
      ).toHaveCSS("border-top-width", "0px");
      await expect(group.getByText(/marked as purchased/)).toHaveCount(0);
      await expect(
        page.locator(".entry-actions-content button:disabled"),
      ).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(
        "Secret reading idea",
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`admin-menu-${width}-${theme}.png`),
        fullPage: false,
      });
      const results = await new AxeBuilder({ page })
        .include(".admin-override-actions")
        .analyze();
      expect(results.violations).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(
        page.getByLabel("Actions for Audit surprise", { exact: true }),
      ).toBeFocused();
    });
  }
