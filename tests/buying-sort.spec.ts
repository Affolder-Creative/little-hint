import { test, expect } from "@playwright/test";
import { stagingFixtures } from "../src/server/staging-fixtures";
import { world, stamp } from "../src/server/domain";
import { sortBuying, type BuyingSort } from "../src/shared/buying-sort";
import { pageRows } from "../src/shared/pagination";
for (const width of [320, 390, 768, 1440])
  test(`Buying sort remembers selection at ${width}px`, async ({
    page,
  }, info) => {
    const { state, actors } = stagingFixtures();
    const data = world(state, actors[1]);
    const base = data.buying[0];
    data.buying = Array.from({ length: 30 }, (_, n) => ({
      ...base,
      id: `reservation-${n}`,
      createdAt: new Date(Date.UTC(2026, 0, n + 1)).toISOString(),
      titleSnapshot: `Gift ${String(n).padStart(2, "0")}`,
      quantity: 1,
      purchased: 0,
    }));
    data.spendingAvailable = false;
    data.paged = true;
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path.endsWith("/buying/active")) {
        await route.fulfill({
          json: {
            ...pageRows(
              sortBuying(
                data.buying,
                (url.searchParams.get("sort") || "newest") as BuyingSort,
              ),
              Number(url.searchParams.get("page")) || 1,
            ),
            counts: { all: 30, needsBuying: 30, purchased: 0 },
          },
        });
        return;
      }
      if (path.endsWith("/organization/update")) {
        const body = route.request().postDataJSON();
        data.organization = [
          {
            ...stamp(),
            userId: data.me.id,
            scope: "buying",
            sort: body.sort,
            order: [],
          },
        ];
      }
      await route.fulfill({
        json: path.endsWith("/world")
          ? data
          : path.includes("/spending")
            ? { settings: { enabled: false } }
            : { rows: [], nextCursor: null },
      });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/buying");
    const sort = page.getByLabel("Sort gift plans");
    await expect(sort).toHaveValue("newest");
    await expect(page.locator(".buying-row h2").first()).toHaveText("Gift 29");
    await sort.selectOption("oldest");
    await expect(page.locator(".buying-row h2").first()).toHaveText("Gift 00");
    await page.reload();
    await expect(sort).toHaveValue("oldest");
    await sort.selectOption("name-desc");
    await expect(page.locator(".buying-row h2").first()).toHaveText("Gift 29");
    const navigation = page.getByRole("navigation", {
      name: "Results pages above",
    });
    const countBox = await navigation.getByRole("status").boundingBox();
    const sortBox = await sort.boundingBox();
    const previousBox = await navigation
      .getByRole("button", { name: "Previous" })
      .boundingBox();
    const nextBox = await navigation
      .getByRole("button", { name: "Next" })
      .boundingBox();
    const select = navigation.getByRole("button", {
      name: "Select gifts",
      exact: true,
    });
    const selectBox = await select.boundingBox();
    expect(Math.abs(selectBox!.y - sortBox!.y)).toBeLessThan(2);
    if (width <= 650) expect(selectBox!.x).toBeGreaterThan(sortBox!.x);
    if (width > 650) {
      expect(
        Math.abs(
          countBox!.y + countBox!.height / 2 - sortBox!.y - sortBox!.height / 2,
        ),
      ).toBeLessThan(2);
      expect(sortBox!.x).toBeGreaterThanOrEqual(countBox!.x + countBox!.width);
    } else {
      expect(countBox!.y + countBox!.height).toBeLessThanOrEqual(sortBox!.y);
    }
    if (width <= 650) {
      const toolbar = (await page.locator(".buying-toolbar").boundingBox())!;
      expect(Math.abs(sortBox!.x - toolbar.x)).toBeLessThan(1);
    }
    const firstGift = (await page
      .locator(".buying-row")
      .first()
      .boundingBox())!;
    expect(
      firstGift.y - (previousBox!.y + previousBox!.height),
    ).toBeGreaterThanOrEqual(12);
    expect(previousBox!.y).toBeGreaterThan(sortBox!.y + sortBox!.height);
    expect(Math.abs(previousBox!.y - nextBox!.y)).toBeLessThan(2);
    await page.screenshot({
      path: info.outputPath(`buying-sort-${width}-light.png`),
    });
    await page.evaluate(
      () => (document.documentElement.dataset.theme = "dark"),
    );
    await page.screenshot({
      path: info.outputPath(`buying-sort-${width}.png`),
    });
    await select.click();
    const master = navigation.getByRole("checkbox", {
      name: "Select this page",
    });
    const cancel = navigation.getByRole("button", { name: "Cancel selection" });
    await expect(master).toBeFocused();
    const masterLabel = await navigation
      .locator(".buying-page-selection > span")
      .boundingBox();
    expect(masterLabel!.height).toBeLessThan(26);
    const masterBox = await master.boundingBox();
    const toolbarBox = await page.locator(".buying-toolbar").boundingBox();
    expect(Math.abs(masterBox!.x - toolbarBox!.x)).toBeLessThan(1);
    const cancelBox = await cancel.boundingBox();
    if (width <= 650) {
      expect(
        Math.abs(
          cancelBox!.x + cancelBox!.width - selectBox!.x - selectBox!.width,
        ),
      ).toBeLessThan(1);
      expect(
        Math.abs(
          selectBox!.x +
            selectBox!.width -
            toolbarBox!.x -
            toolbarBox!.width +
            8,
        ),
      ).toBeLessThan(1);
    }
    expect(cancelBox!.height).toBeGreaterThanOrEqual(width <= 650 ? 36 : 44);
    await expect(cancel.locator("svg")).toHaveAttribute("aria-hidden", "true");
    if (width > 650) {
      const selectedSortBox = (await sort.boundingBox())!;
      const selectedCountBox = (await navigation
        .getByRole("status")
        .boundingBox())!;
      expect(
        Math.abs(
          cancelBox!.x - selectedCountBox.x - selectedCountBox.width - 16,
        ),
      ).toBeLessThan(1);
      expect(
        Math.abs(selectBox!.x - countBox!.x - countBox!.width - 16),
      ).toBeLessThan(1);
      expect(
        Math.abs(
          selectedSortBox.x +
            selectedSortBox.width -
            toolbarBox!.x -
            toolbarBox!.width,
        ),
      ).toBeLessThan(1);
    }
    expect(
      Math.abs(
        masterBox!.y +
          masterBox!.height / 2 -
          cancelBox!.y -
          cancelBox!.height / 2,
      ),
    ).toBeLessThan(2);
    const selectionCount = await navigation.getByRole("status").boundingBox();
    const selectionSort = await sort.boundingBox();
    if (width <= 650) {
      expect(
        Math.abs(
          selectionSort!.x +
            selectionSort!.width -
            cancelBox!.x -
            cancelBox!.width,
        ),
      ).toBeLessThan(1);
      expect(selectionSort!.height).toBeGreaterThanOrEqual(36);
      expect(
        Math.abs(selectionSort!.y - cancelBox!.y - cancelBox!.height - 4),
      ).toBeLessThan(1);
    }
    expect(
      Math.abs(
        selectionCount!.y +
          selectionCount!.height / 2 -
          selectionSort!.y -
          selectionSort!.height / 2,
      ),
    ).toBeLessThan(2);
    await page.screenshot({
      path: info.outputPath(`buying-selection-toolbar-${width}-dark.png`),
    });
    await page.evaluate(
      () => (document.documentElement.dataset.theme = "light"),
    );
    await page.screenshot({
      path: info.outputPath(`buying-selection-toolbar-${width}-light.png`),
    });
    await page
      .getByRole("checkbox", { name: "Select Gift 29", exact: true })
      .check();
    await expect(master).toBeChecked({ indeterminate: true });
    await navigation.getByRole("button", { name: "Next" }).click();
    await expect(navigation.getByRole("status")).toHaveText(
      "Showing 25–30 of 30",
    );
    await expect(master).not.toBeChecked();
    await expect(
      page.getByRole("region", { name: "Selected gifts" }),
    ).toContainText("1 gift selected");
    await sort.selectOption("name-asc");
    await expect(
      page.getByRole("region", { name: "Selected gifts" }),
    ).toContainText("1 gift selected");
    await cancel.click();
    await expect(select).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

for (const width of [320, 390, 768, 1440])
  test(`Buying tracks arrivals at ${width}px`, async ({ page }, info) => {
    const { state, actors } = stagingFixtures();
    const data = world(state, actors[1]);
    const base = data.buying[0];
    data.paged = false;
    data.spendingAvailable = false;
    data.spendingEnabled = true;
    data.buying = [
      {
        ...base,
        quantity: 1,
        purchased: 1,
        inHandQuantity: 0,
        titleSnapshot: "Ceramic pour-over set",
      },
      {
        ...base,
        id: "books",
        quantity: 4,
        purchased: 3,
        inHandQuantity: 2,
        titleSnapshot: "Books for a long winter evening",
      },
      {
        ...base,
        id: "scarf",
        quantity: 1,
        purchased: 1,
        inHandQuantity: 1,
        titleSnapshot: "Wool scarf",
      },
      {
        ...base,
        id: "legacy",
        quantity: 1,
        purchased: 1,
        inHandQuantity: undefined,
        titleSnapshot: "An older gift",
      },
    ];
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/buying/arrival")) {
        const body = route.request().postDataJSON();
        const r = data.buying.find((v) => v.id === body.id)!;
        r.inHandQuantity = body.inHandQuantity ?? undefined;
        r.revision++;
      }
      await route.fulfill({
        json: path.endsWith("/world")
          ? data
          : path.includes("/spending")
            ? {
                settings: { enabled: false },
                occasions: [],
                budgets: [],
                records: [
                  {
                    ...stamp(),
                    kind: "purchase",
                    ownerId: data.me.id,
                    title: "Books for a long winter evening",
                    recipientIds: base.item!.recipientIds,
                    recipientNames: base.item!.recipientNames,
                    splits: base.item!.recipientIds.map(() => 1),
                    quantity: 3,
                    amountCents: 5000,
                    date: "2026-11-19",
                    planningYear: 2026,
                    sharing: "private",
                    history: [],
                    canEdit: true,
                    canAssignList: true,
                  },
                ],
                total: 1,
              }
            : { rows: [], nextCursor: null },
      });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/buying");
    await page
      .getByRole("button", { name: "Purchased (4)", exact: true })
      .click();
    const filters = page.getByRole("group", { name: "Gift arrival status" });
    const more = page.getByRole("button", {
      name: "Scroll to more gift statuses",
    });
    if (width <= 390) {
      await expect(more).toBeVisible();
      await more.click();
      const given = filters.getByRole("button", { name: /^Given/ });
      await given.focus();
      const visible = (await page.locator(".filter-viewport").boundingBox())!;
      const bounds = (await given.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(visible.x - 1);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(
        visible.x + visible.width + 1,
      );
      await expect(
        filters.getByRole("button", { name: /^All purchased/ }),
      ).toHaveAttribute("aria-pressed", "true");
      await filters.getByRole("button", { name: /^All purchased/ }).focus();
    } else {
      await expect(more).not.toBeVisible();
    }
    await expect(
      page.getByText("Arrival not recorded", { exact: true }),
    ).toHaveCount(0);
    const completed = page
      .locator(".buying-row")
      .filter({ hasText: "Wool scarf" });
    await expect(
      completed.getByRole("button", { name: "Edit arrival", exact: true }),
    ).not.toBeVisible();
    await completed.locator("summary").click();
    await completed
      .getByRole("button", { name: "Edit arrival", exact: true })
      .click();
    await expect(page.getByLabel("Quantity in hand")).toHaveValue("1");
    await page.keyboard.press("Escape");
    const legacy = page
      .locator(".buying-row")
      .filter({ hasText: "An older gift" });
    await expect(legacy).toContainText("Awaiting arrival");
    await legacy
      .getByRole("button", { name: "Mark as in hand", exact: true })
      .click();
    await expect(legacy).toContainText("In hand");
    await expect(legacy.locator("summary")).toBeFocused();
    const partial = page
      .locator(".buying-row")
      .filter({ hasText: "Books for a long winter evening" });
    await partial.locator("summary").click();
    await partial
      .getByRole("button", { name: "Update purchase", exact: true })
      .click();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: "Update purchase", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Quantity purchased", { exact: true }),
    ).toHaveValue("3");
    await page
      .getByText("Wish lists for spending, optional", { exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath(`purchase-${width}-light.png`),
    });
    await page.evaluate(
      () => (document.documentElement.dataset.theme = "dark"),
    );
    await page.screenshot({
      path: info.outputPath(`purchase-${width}-dark.png`),
    });
    await page.evaluate(
      () => (document.documentElement.dataset.theme = "light"),
    );
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      fullPage: true,
      path: info.outputPath(`arrival-${width}-light.png`),
    });
    await page.evaluate(
      () => (document.documentElement.dataset.theme = "dark"),
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      fullPage: true,
      path: info.outputPath(`arrival-${width}-dark.png`),
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page
      .getByRole("group", { name: "Gift arrival status" })
      .getByRole("button", { name: /^Awaiting arrival/ })
      .click();
    await expect(page.locator(".buying-row")).toHaveCount(2);
    await page
      .getByRole("button", { name: "Mark as in hand", exact: true })
      .click();
    await expect(page.locator(".buying-row")).toHaveCount(1);
    await expect(
      page
        .getByRole("group", { name: "Gift arrival status" })
        .getByRole("button", { name: /^Awaiting arrival/ }),
    ).toBeFocused();
    await page
      .getByRole("button", { name: "Record arrival", exact: true })
      .click();
    await page.getByLabel("Quantity in hand").fill("3");
    await page
      .getByRole("button", { name: "Save arrival status", exact: true })
      .click();
    await expect(page.locator(".buying-row")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "No gifts awaiting arrival" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Select gifts", exact: true })
      .click();
    await expect(
      page.getByRole("checkbox", { name: "Select this page" }),
    ).toBeDisabled();
    await expect(page.getByLabel("Sort gift plans")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Cancel selection" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Cancel selection" }).click();
    await expect(
      page.getByRole("button", { name: "Select gifts", exact: true }),
    ).toBeFocused();
  });
