import { commandWithAudience as command } from "./discussion-command";
import { discussionAudience } from "../src/server/discussion-access";
import { test, expect, webkit, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { spendingHistory, spendingView } from "../src/server/spending";
import { itemPage } from "../src/server/collections";
import { shoppingChoices } from "../src/client/shopping-context";
import { stagingFixtures } from "../src/server/staging-fixtures";
import { stamp, world } from "../src/server/domain";

async function setup(page: Page) {
  const { state, actors } = stagingFixtures();
  const actor = actors[0];
  const visible = world(state, actor);
  const gift = state.items.find((item) =>
    visible.items.some(
      (view) => view.id === item.id && !view.isRecipient && !view.archived,
    ),
  )!;
  const originalListId = gift.listId;
  delete gift.listId;
  gift.creatorId = actor.id;
  gift.visibility = "private";
  gift.title = "A thoughtful gift idea";
  gift.priceCents = null;
  gift.url = "https://shop.example/gift";
  gift.description =
    "A saved gift without a price. Its description stays close to the price label.";
  gift.image = "/api/v1/media/photo-fixture";
  const ownList = visible.lists.find((list) => list.canEdit && !list.archived)!;
  for (const status of ["running", "complete", "failed"] as const) {
    command(state, actor, "imports.create", {
      url: `https://shop.example/${status}`,
      draft: { listId: ownList.id, fields: {}, touched: [] },
    });
    const job = state.imports.at(-1)!;
    job.status = status;
    if (status === "complete")
      job.result = {
        title: "A ready-to-review gift with a longer product name",
        priceCents: 4500,
      };
  }
  await page.addInitScript(() =>
    localStorage.setItem("little-hint:install", "never"),
  );
  await page.route("**/api/**", async (route) => {
    const adminPath = new URL(route.request().url()).pathname;
    if (adminPath === "/api/v1/admin/administrators")
      return route.fulfill({ json: [] });
    if (adminPath === "/api/v1/admin/groups")
      return route.fulfill({ json: { rows: [], total: 0 } });
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1/", "");
    if (/^items\/[^/]+\/discussion-audience$/.test(path)) {
      const q = Object.fromEntries(url.searchParams);
      return route.fulfill({
        json: discussionAudience(
          state,
          actor,
          path.split("/")[1],
          q.commentId,
          { ...q, ordinary: q.ordinary === "true" },
        ),
      });
    }
    if (path === "items" && route.request().method() === "GET")
      return route.fulfill({
        json: await itemPage(
          state,
          actor,
          Object.fromEntries(url.searchParams),
          async () => {},
        ),
      });
    if (path === "admin/profiles")
      return route.fulfill({ json: { rows: [], total: 0 } });
    if (path === "world")
      return route.fulfill({
        json: {
          ...world(state, actor),
          giftPreferences: [],
          environment: "test",
          priceChecksEnabled: true,
        },
      });
    if (path.startsWith("media/"))
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="white"/><rect x="90" y="150" width="220" height="160" fill="#dce4d6"/><text x="200" y="240" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#486348">Photo fixture</text></svg>',
      });
    if (path.startsWith("imports/") && route.request().method() === "GET")
      return route.fulfill({
        json: state.imports.find((job) => job.id === path.split("/").at(-1)),
      });
    if (["imports/update", "imports/retry", "imports/discard"].includes(path)) {
      return route.fulfill({
        json: command(
          state,
          actor,
          path.replace("/", "."),
          route.request().postDataJSON(),
        ),
      });
    }
    if (path === "spending")
      return route.fulfill({ json: spendingView(state, actor) });
    if (
      path === "buying/contributions" ||
      path === "buying/cancelled" ||
      path === "buying/contribution-offers"
    )
      return route.fulfill({ json: { rows: [], nextCursor: null } });
    if (path === "reservations")
      return route.fulfill({
        json: command(
          state,
          actor,
          "reservations.create",
          route.request().postDataJSON(),
        ),
      });
    if (path === "admin/jobs")
      return route.fulfill({
        json: {
          workerLastSeen: Date.now(),
          imports: [],
          notifications: [],
          backupProvider: "external",
          prices: {
            enabled: true,
            time: "03:00",
            zone: "America/Indiana/Indianapolis",
            pending: 1,
            failed: 19,
            dailyUsed: 7,
            daily: 100,
            monthlyUsed: 20,
            monthly: 3000,
            providerUsage: [
              { source: "brightdata-scraper", count: 9 },
              { source: "brightdata-unlocker", count: 11 },
            ],
            lastRun: Date.now(),
          },
        },
      });
    if (path === "account/closure")
      return route.fulfill({
        json: {
          candidates: [{ id: actors[1].id, name: actors[1].name }],
          requests: [],
          blockers: [
            {
              kind: "admin",
              id: "admin",
              title: "Hand off app administration",
              detail:
                "Another account must accept administration before the last administrator can leave.",
              href: "/settings?section=security",
            },
            {
              kind: "group",
              id: "group",
              title: "Transfer your family group",
              detail:
                "Ask another member to accept ownership in Family groups.",
              href: "/settings?section=groups",
            },
            {
              kind: "commitments",
              id: "gifts",
              title: "Settle your gift commitments",
              detail:
                "Resolve unpurchased reservations and pledged or sent contributions.",
              href: "/buying",
            },
          ],
        },
      });
    if (path === "push")
      return route.fulfill({ json: { publicKey: null, devices: [] } });
    return route.fulfill({ json: [] });
  });
  return { state, actor, gift, originalListId };
}

for (const [width, theme] of [
  [320, "dark"],
  [393, "light"],
  [768, "light"],
  [1440, "dark"],
] as const) {
  test(`refined browsing, help, drafts, and administration at ${width}px ${theme}`, async ({
    page,
  }, info) => {
    const { state, actor, gift } = await setup(page);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    const capture = async (name: string) => {
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`${name}.png`),
        fullPage: true,
      });
    };
    await page.goto("/");
    await expect(page.locator(".browse-summary")).toContainText(
      "Available to give",
    );
    await expect(
      page.locator(".gift-kind").filter({ hasText: "Gift idea" }).first(),
    ).toBeVisible();
    await capture("home");
    await page.getByRole("button", { name: /^Sort & filter/ }).click();
    await page
      .getByRole("combobox", { name: "Item type", exact: true })
      .selectOption("idea");
    const people = page.getByRole("combobox", { name: "People", exact: true });
    const recipient = state.people.find(
      (person) => person.id === gift.recipientIds[0],
    )!;
    await people.fill(recipient.name);
    await expect(
      page
        .getByRole("listbox", { name: "People", exact: true })
        .getByRole("option")
        .first(),
    ).toContainText(recipient.name);
    await page.keyboard.press("Enter");
    await expect(
      page
        .getByRole("listbox", { name: "People", exact: true })
        .getByRole("option")
        .first(),
    ).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: "Sort & filter" }),
    ).toBeVisible();
    await capture("filters");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(
      page.locator(".gift-kind").filter({ hasText: /^Wish$/ }),
    ).toHaveCount(0);
    await page.getByRole("searchbox").fill(gift.title);
    await expect(page.locator(".browse-summary")).toContainText(
      "Search includes taken-care-of gifts",
    );
    await page.goto(`/gift/${gift.id}`);
    await expect(page.locator(".detail-price")).toHaveText("Price not added");
    await expect(
      page.getByText("Price not yet checked", { exact: true }),
    ).toHaveCount(0);
    await expect(page.locator(".price-controls")).toHaveCount(0);
    const metadata = await page.locator(".description").evaluate((el) => {
      const price = document
        .querySelector(".item-price")!
        .getBoundingClientRect();
      const status = document
        .querySelector(".gift-detail-info > .status")!
        .getBoundingClientRect();
      return {
        priceBeforeStatus: price.bottom <= status.top,
        descriptionGap: el.getBoundingClientRect().top - status.bottom,
      };
    });
    expect(metadata.priceBeforeStatus).toBe(true);
    expect(metadata.descriptionGap).toBeLessThanOrEqual(20);
    await capture("missing-price");
    gift.priceCents = 4500;
    await page.reload();
    const help = page.getByRole("button", {
      name: "About price-drop notifications",
    });
    const check = page.getByLabel("Notify me of price drops", { exact: true });
    await help.click();
    await expect(check).not.toBeChecked();
    await expect(
      page.getByRole("dialog", { name: "Price-drop notifications" }),
    ).toContainText("5% and $1");
    await capture("price-help");
    await page.keyboard.press("Escape");
    await expect(help).toBeFocused();
    await expect(
      page.getByRole("dialog", { name: "Price-drop notifications" }),
    ).not.toBeVisible();
    await page.goto("/lists");
    await expect(page.locator(".draft-row")).toHaveCount(3);
    const ready = page.locator(".draft-ready");
    await expect(ready.getByRole("link")).toHaveAttribute("target", "_blank");
    await expect(ready.getByRole("link")).toHaveAttribute(
      "href",
      "https://shop.example/complete",
    );
    await expect(
      page
        .locator(".draft-needs-details")
        .getByRole("button", { name: "Add details" }),
    ).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".working-dots > span").first()).toHaveCSS(
      "animation-name",
      "none",
    );
    await capture("drafts");
    await ready.getByRole("button", { name: "Review and add" }).click();
    await page
      .getByLabel("Item name", { exact: true })
      .fill("My saved draft title");
    await expect(page.locator(".draft-save-feedback")).toHaveText(
      "Private draft saved",
    );
    const before = await page
      .getByRole("button", { name: "Save draft" })
      .boundingBox();
    await page.waitForTimeout(600);
    await expect(page.locator(".draft-save-feedback")).toHaveText(
      "Private draft saved",
    );
    const after = await page
      .getByRole("button", { name: "Save draft" })
      .boundingBox();
    expect(after).toEqual(before);
    await capture("draft-editor");
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await page.goto("/settings?section=admin");
    await expect(
      page.getByRole("region", { name: "Background jobs" }),
    ).toContainText("Worker active");
    await page.getByText("Provider attempts", { exact: true }).click();
    await capture("jobs");
    await page.goto("/settings?section=security");
    await page
      .getByRole("button", { name: "Close account", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Resolve these first" })
      .scrollIntoViewIfNeeded();
    await expect(
      page.getByRole("link", { name: "Open family groups", exact: true }),
    ).toBeVisible();
    await capture("closure");
    expect(
      (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
    ).toEqual([]);
  });
}

for (const [width, kind] of [
  [393, "idea"],
  [1440, "wish"],
] as const) {
  test(`reservation context and Buying confirmation for ${kind} at ${width}px`, async ({
    page,
  }, info) => {
    const {
      state,
      actor,
      gift: fixtureGift,
      originalListId,
    } = await setup(page);
    if (kind === "wish") {
      expect(originalListId).toBeDefined();
      fixtureGift.listId = originalListId;
    }
    const gift = world(state, actor).items.find(
      (item) =>
        (kind !== "wish" || Boolean(item.listId)) &&
        !item.isRecipient &&
        !item.archived &&
        (item.available ?? 0) > 0 &&
        shoppingChoices(world(state, actor), item).length > 0,
    )!;
    expect(gift).toBeDefined();
    if (kind === "idea") {
      const item = state.items.find((item) => item.id === gift.id)!;
      delete item.listId;
      item.visibility = "private";
      item.creatorId = actor.id;
    }
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/gift/${gift.id}`);
    const selector = page
      .locator(".reserve-panel")
      .getByLabel("Buying for", { exact: true });
    await expect(selector).toBeVisible();
    await expect(selector).toHaveAccessibleDescription(
      "Choose an exchange or a separate gift to set who can read your notes.",
    );
    await expect(page.locator(".back-link + .gift-detail")).toBeVisible();
    await selector.selectOption("ordinary");
    await selector.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("reservation-context.png") });
    await page.clock.install();
    await page
      .getByRole("button", { name: "Reserve gift", exact: true })
      .click();
    const toast = page.locator(".toast");
    const link = toast.getByRole("link", { name: "Open Buying", exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/buying");
    await page.clock.fastForward(6000);
    await expect(link).toBeVisible();
    await link.hover();
    await page.clock.runFor(100);
    await page.clock.fastForward(11000);
    await expect(link).toBeVisible();
    await link.focus();
    await page.mouse.move(0, 0);
    await page.clock.runFor(100);
    await page.clock.fastForward(11000);
    await expect(link).toBeVisible();
    await page.screenshot({
      path: info.outputPath("reservation-confirmation.png"),
    });
    await link.click();
    await expect(page).toHaveURL(/\/buying$/);
    await expect(
      page.getByRole("heading", { name: "Your gift plans", exact: true }),
    ).toBeVisible();
    await expect(toast).toHaveCount(0);
  });
}

test("draft review stays clean across repeated save-and-reopen cycles", async ({
  page,
}) => {
  const { state, actor } = await setup(page);
  const job = state.imports.find((j) => j.status === "complete")!;
  job.draft!.kind = "idea";
  job.draft!.recipientId = world(state, actor).people.find(
    (p) => p.userId && p.userId !== actor.id,
  )!.id;
  delete job.draft!.listId;
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/imports/update")) writes++;
  });
  await page.goto(`/people/${job.draft!.recipientId}?tab=ideas`);
  const dialog = page.getByRole("dialog");
  for (let cycle = 0; cycle < 3; cycle++) {
    await page.getByRole("button", { name: "Review and add" }).click();
    await expect(
      dialog.getByLabel("Gift idea name", { exact: true }),
    ).toHaveValue(cycle ? "My revised gift" : job.result!.title!);
    const before = writes;
    await page.waitForTimeout(1200);
    expect(writes).toBe(before);
    await expect(dialog.locator(".draft-save-feedback")).toHaveCount(0);
    if (!cycle)
      await dialog
        .getByLabel("Gift idea name", { exact: true })
        .fill("My revised gift");
    await dialog.getByRole("button", { name: "Save for later" }).click();
    await expect(dialog).toHaveCount(0);
  }
  expect(writes).toBe(1);
  expect(job.draft!.fields.title).toBe("My revised gift");
});

test("draft saves serialize edits made during a slow request and recover from real conflicts", async ({
  page,
}) => {
  const { state, actor } = await setup(page);
  const job = state.imports.find((j) => j.status === "complete")!;
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  await page.route("**/api/v1/imports/update", async (route) => {
    writes++;
    if (writes === 1) await delay;
    try {
      await route.fulfill({
        json: command(
          state,
          actor,
          "imports.update",
          route.request().postDataJSON(),
        ),
      });
    } catch (e) {
      await route.fulfill({
        status: 409,
        json: { error: (e as Error).message },
      });
    }
  });
  await page.goto(`/lists/${job.draft!.listId}`);
  await page.getByRole("button", { name: "Review and add" }).click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByLabel("Item name", { exact: true });
  await name.fill("First edit");
  await expect.poll(() => writes).toBe(1);
  await name.fill("Latest edit during save");
  await page.getByRole("button", { name: "Close dialog" }).click();
  release();
  await expect(dialog).toHaveCount(0);
  expect(job.draft!.fields.title).toBe("Latest edit during save");
  expect(writes).toBe(2);
  await page.getByRole("button", { name: "Review and add" }).click();
  await expect(name).toHaveValue("Latest edit during save");
  command(state, actor, "imports.update", {
    id: job.id,
    revision: job.draft!.revision,
    fields: { ...job.draft!.fields, title: "Changed in another session" },
    touched: ["title"],
  });
  await name.fill("Unsaved local edit");
  await expect(dialog.getByRole("alert")).toContainText("newer changes");
  const failedWrites = writes;
  await page.waitForTimeout(1400);
  expect(writes).toBe(failedWrites);
  await expect(name).toHaveValue("Unsaved local edit");
  await dialog.getByRole("button", { name: "Reload latest" }).click();
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(name).toHaveValue("Unsaved local edit");
  await dialog.getByRole("button", { name: "Reload latest" }).click();
  await dialog
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await expect(name).toHaveValue("Changed in another session");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(dialog).toHaveCount(0);
});

for (const engine of ["chromium", "webkit"] as const)
  test(`touch People selection survives focus moving to a portaled option in ${engine}`, async ({
    browser: chromiumBrowser,
    baseURL,
  }) => {
    const safari =
      engine === "webkit"
        ? await webkit.launch({
            executablePath: webkit.executablePath(),
            channel: "",
          })
        : undefined;
    const browser = safari ?? chromiumBrowser;
    const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 393, height: 700 },
      baseURL,
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    if (safari)
      await page.route("**/*", async (route) => {
        if (route.request().resourceType() !== "document")
          return route.continue();
        const response = await route.fetch();
        const headers = response.headers();
        // CI serves HTTP. WebKit otherwise upgrades built assets to HTTPS.
        if (headers["content-security-policy"])
          headers["content-security-policy"] = headers[
            "content-security-policy"
          ].replace(/upgrade-insecure-requests;?/g, "");
        await route.fulfill({ response, headers });
      });
    try {
      const { state, gift } = await setup(page);
      const person = state.people.find((p) => p.id === gift.recipientIds[0])!;
      await page.goto("/");
      await page.getByRole("button", { name: /^Sort & filter/ }).tap();
      const input = page.getByRole("combobox", { name: "People", exact: true });
      await input.fill(person.name);
      const option = page.getByRole("option", {
        name: person.name,
        exact: true,
      });
      await option.tap();
      await expect(option).toHaveAttribute("aria-selected", "true");
      await expect(
        page.getByRole("dialog").locator(".purchase-chip"),
      ).toContainText([person.name]);
      await page.getByRole("button", { name: "Done", exact: true }).tap();
      await page.getByRole("button", { name: /^Sort & filter/ }).tap();
      await expect(
        page.getByRole("dialog").locator(".purchase-chip"),
      ).toContainText([person.name]);
    } finally {
      await context.close();
      await safari?.close();
    }
  });

for (const [width, theme] of [
  [320, "light"],
  [393, "dark"],
  [768, "light"],
  [1440, "light"],
] as const) {
  test(`polished Buying, security and member menus at ${width}px ${theme}`, async ({
    page,
  }, info) => {
    const { state, actor, gift } = await setup(page);
    state.reservations = [];
    command(state, actor, "reservations.create", {
      itemId: gift.id,
      quantity: 1,
      ordinary: true,
    });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.route("**/*list-user-passkeys*", (route) =>
      route.fulfill({
        json: [
          {
            id: "key",
            name: "1Password on my personal phone",
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    );
    await page.goto("/buying");
    const row = page.locator(".buying-row").filter({ hasText: gift.title });
    await expect(row.getByRole("heading").getByRole("link")).toHaveAttribute(
      "href",
      `/gift/${gift.id}`,
    );
    const help = row.getByRole("button", { name: "About only me" });
    await help.locator(".private-idea-badge").click();
    await expect(
      page.getByRole("dialog", { name: "Only me", exact: true }),
    ).toContainText(
      "Only you can open this idea and its gift plans in Little Hint. Anyone with its link can preview its name, photo, and description.",
    );
    await page.screenshot({
      path: info.outputPath("buying-help.png"),
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    await expect(help).toBeFocused();
    await help.locator(".info-help-icon").click();
    await page.getByRole("button", { name: "Close help" }).click();
    await expect(help).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("dialog", { name: "Only me", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await row.locator("summary").click();
    await expect(
      row.getByRole("button", { name: "Cancel reservation", exact: true }),
    ).toHaveClass(/danger/);
    await page.screenshot({
      path: info.outputPath("buying-menu.png"),
      fullPage: true,
    });
    await page.goto("/settings?section=security");
    await expect(
      page.getByRole("heading", { name: "Passkeys", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".passkey-label")).toHaveText(
      "1Password on my personal phone",
    );
    const keyRow = page.locator(".passkey-row");
    const keyMenu = keyRow.locator("summary");
    const nameBounds = await keyRow.locator(".passkey-label").boundingBox();
    const menuBounds = await keyMenu.boundingBox();
    expect(menuBounds!.x).toBeGreaterThan(nameBounds!.x + nameBounds!.width);
    expect(menuBounds!.height).toBeGreaterThanOrEqual(44);
    await expect(keyRow).toHaveCSS("border-top-width", "0px");
    await keyMenu.click();
    await expect(keyRow.getByRole("button", { name: /^Rename/ })).toBeVisible();
    await expect(
      keyRow.getByRole("button", { name: /^Remove passkey/ }),
    ).toHaveClass(/danger/);
    await expect(
      keyRow.getByRole("button", { name: /^Remove passkey/ }),
    ).toHaveCSS(
      "color",
      theme === "dark" ? "rgb(255, 177, 162)" : "rgb(159, 51, 39)",
    );
    const separators = await keyRow
      .locator(".entry-actions-content")
      .evaluate(
        (menu) =>
          Array.from(menu.querySelectorAll("*")).filter(
            (element) =>
              parseFloat(getComputedStyle(element).borderTopWidth) > 0,
          ).length,
      );
    expect(separators).toBe(1);
    await page.screenshot({
      path: info.outputPath("security-menu.png"),
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    await expect(keyMenu).toBeFocused();
    await page.screenshot({
      path: info.outputPath("security.png"),
      fullPage: true,
    });
    await page.goto("/settings?section=groups");
    const member = page
      .locator(".member-list > div")
      .filter({ has: page.locator("summary") })
      .first();
    const identity = await member
      .locator(":scope > span:not(.avatar)")
      .boundingBox();
    const trigger = await member.locator("summary").boundingBox();
    expect(trigger!.x).toBeGreaterThan(identity!.x);
    expect(trigger!.y).toBeLessThan(identity!.y + identity!.height);
    await member.locator("summary").click();
    await expect(
      member.getByRole("button", { name: /^Transfer ownership to/ }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath("member-menu.png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

test("administration searches on demand and keeps the selected profile current after renaming", async ({
  page,
}) => {
  await setup(page);
  const profiles = Array.from({ length: 120 }, (_, n) => ({
    id: `profile-${n}`,
    revision: 1,
    name: `Directory Person ${String(n).padStart(3, "0")}`,
    managed: true,
    admin: false,
  }));
  let searches = 0;
  await page.route("**/api/v1/admin/profiles?*", async (route) => {
    searches++;
    const query = new URL(route.request().url()).searchParams;
    const found = profiles.filter((p) =>
      p.name.toLowerCase().includes(query.get("search")!.toLowerCase()),
    );
    const page = Number(query.get("page"));
    await route.fulfill({
      json: {
        rows: found.slice((page - 1) * 24, page * 24),
        total: found.length,
      },
    });
  });
  await page.route("**/api/v1/admin/profiles/update", async (route) => {
    const body = route.request().postDataJSON();
    const p = profiles.find((p) => p.id === body.id)!;
    expect(body.revision).toBe(p.revision);
    p.name = body.name;
    p.revision++;
    await route.fulfill({ json: p });
  });
  await page.goto("/settings?section=admin");
  const directory = page.getByRole("region", { name: "Users and profiles" });
  await expect(directory).toContainText("Start typing");
  expect(searches).toBe(0);
  await directory.getByRole("searchbox").fill("Directory");
  await expect(directory.locator(".admin-profile-match")).toHaveCount(24);
  await directory.getByRole("button", { name: "Next", exact: true }).click();
  await expect(directory.locator(".admin-profile-match").first()).toHaveText(
    "Directory Person 024Managed profile",
  );
  await directory.locator(".admin-profile-match").first().click();
  await directory.getByRole("button", { name: /^Edit name for/ }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill("Renamed Person");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(directory.locator(".admin-profile-detail")).toContainText(
    "Renamed Person",
  );
  await directory.getByRole("button", { name: /^Edit name for/ }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill("Renamed Again");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(directory.locator(".admin-profile-detail")).toContainText(
    "Renamed Again",
  );
});

test("passkey menus rename, recover from failure, and restore focus after removal", async ({
  page,
}) => {
  await setup(page);
  let keys = [
    { id: "first", name: "Phone" },
    { id: "second", name: "Laptop" },
  ];
  let fail = true;
  await page.route("**/*list-user-passkeys*", (route) =>
    route.fulfill({ json: keys }),
  );
  await page.route("**/*update-passkey", (route) => {
    const data = route.request().postDataJSON();
    keys = keys.map((key) =>
      key.id === data.id ? { ...key, name: data.name } : key,
    );
    return route.fulfill({ json: { status: true } });
  });
  await page.route("**/*delete-passkey", (route) => {
    if (fail)
      return route.fulfill({ status: 500, json: { message: "Try again" } });
    keys = keys.filter((key) => key.id !== route.request().postDataJSON().id);
    return route.fulfill({ json: { status: true } });
  });
  await page.goto("/settings?section=security");
  const first = page.locator(".passkey-row").first();
  await first.locator("summary").click();
  await first
    .getByRole("button", { name: "Rename Phone", exact: true })
    .click();
  await page.getByLabel("Passkey name", { exact: true }).fill("Personal phone");
  await page.getByRole("button", { name: "Save name", exact: true }).click();
  await expect(first.locator(".passkey-label")).toHaveText("Personal phone");
  await expect(first.locator("summary")).toBeFocused();
  await first.locator("summary").click();
  await first.getByRole("button", { name: /^Remove passkey/ }).click();
  await expect(first.getByRole("alert")).toBeVisible();
  await expect(page.locator(".passkey-row")).toHaveCount(2);
  fail = false;
  await first.getByRole("button", { name: /^Remove passkey/ }).click();
  await expect(page.locator(".passkey-row")).toHaveCount(1);
  await expect(first.locator("summary")).toBeFocused();
  // Let the next animation frame arrive before queued query notifications.
  // Focus must follow the committed list, even when rendering trails the response.
  await page.evaluate(() => {
    const schedule = window.setTimeout.bind(window);
    Reflect.set(
      window,
      "setTimeout",
      (handler: TimerHandler, delay?: number, ...args: unknown[]) =>
        schedule(handler, delay === 0 ? 100 : delay, ...args),
    );
  });
  await first.locator("summary").click();
  await first.getByRole("button", { name: /^Remove passkey/ }).click();
  await expect(page.locator(".passkey-row")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add a passkey", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByText("No passkeys yet. Add one on a trusted device."),
  ).toBeVisible();
});

test("managed profile creation keeps sharing compact", async ({
  page,
}, info) => {
  await setup(page);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/people");
  await page
    .getByRole("button", { name: "Managed profile", exact: true })
    .click();
  const group = page.locator(".profile-sharing");
  await expect(group.getByRole("checkbox")).not.toBeChecked();
  await expect(group).toHaveCSS("margin-top", "8px");
  await expect(group.locator("legend")).toHaveCSS("margin-bottom", "12px");
  await page.screenshot({
    path: info.outputPath("create-profile.png"),
    fullPage: true,
  });
  await group.getByRole("checkbox").check();
  await expect(
    group.getByRole("combobox", { name: "Find family groups" }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("create-profile-sharing.png"),
    fullPage: true,
  });
});

for (const width of [393, 1440]) {
  test(`lookup actions preserve edits and offer manual entry at ${width}px`, async ({
    page,
  }, info) => {
    const { state } = await setup(page);
    const job = state.imports.find((j) => j.status === "running")!;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/lists/${job.draft!.listId}`);
    await page.getByRole("button", { name: "Open draft", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const add = dialog.getByRole("button", {
      name: "Add to wish list",
      exact: true,
    });
    await expect(add).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "Save draft", exact: true }),
    ).toHaveCount(0);
    await dialog
      .getByLabel("Item name", { exact: true })
      .fill("Keep my manual title");
    await dialog.getByRole("button", { name: "Save for later" }).click();
    await expect(dialog).toHaveCount(0);
    expect(job.draft!.fields.title).toBe("Keep my manual title");
    expect(job.draft!.state).toBe("active");
    await page.getByRole("button", { name: "Open draft", exact: true }).click();
    await page.screenshot({
      path: info.outputPath("running-lookup.png"),
      fullPage: true,
    });
    await dialog
      .getByRole("button", { name: "Enter details manually" })
      .click();
    await expect(add).toBeEnabled();
    await expect(dialog.getByLabel("Item name", { exact: true })).toHaveValue(
      "Keep my manual title",
    );
    expect(job.draft!.state).toBe("discarded");
    job.status = "complete";
    job.result = { title: "Late shop result" };
    await dialog
      .getByLabel("Item name", { exact: true })
      .fill("Unsaved manual change");
    await dialog.getByRole("button", { name: "Close dialog" }).click();
    await expect(
      dialog.getByRole("button", { name: "Keep editing" }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog.getByLabel("Item name", { exact: true })).toHaveValue(
      "Unsaved manual change",
    );
  });
}

for (const [width, theme] of [
  [393, "light"],
  [768, "dark"],
  [1440, "light"],
] as const) {
  test(`event, reorder and spending context at ${width}px`, async ({
    page,
  }, info) => {
    const { state, actor } = await setup(page);
    await page.setViewportSize({ width, height: 1000 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    const event = state.groupEvents[0];
    event.eventDate = "2026-12-25";
    const list = state.lists.find(
      (l) =>
        l.groupEventId === event.id &&
        l.ownerIds.includes(
          state.people.find((p) => p.userId === actor.id)!.id,
        ),
    )!;
    command(state, actor, "items.create", {
      listId: list.id,
      title: "First wish",
    });
    command(state, actor, "items.create", {
      listId: list.id,
      title: "Second wish",
    });
    await page.goto(`/lists/${list.id}`);
    await expect(page.locator(".event-list-context h2 svg")).toHaveCount(0);
    await expect(page.locator(".event-date svg")).toHaveCount(1);
    await expect(page.locator(".event-date")).toContainText(
      "December 25, 2026",
    );
    await page.screenshot({
      path: info.outputPath("event-header.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: /^Sort & filter/ }).click();
    await page.getByRole("button", { name: "Reorder items" }).click();
    const save = page.getByRole("button", { name: "Save order", exact: true });
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    const a = (await save.boundingBox())!,
      b = (await cancel.boundingBox())!;
    expect(a.x).toBeLessThan(b.x);
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    await page.screenshot({
      path: info.outputPath("reorder.png"),
      fullPage: true,
    });
    await cancel.click();
    command(state, actor, "spending.settings", {
      enabled: true,
      summaries: true,
    });
    await page.route("**/api/v1/spending/history?*", async (route) =>
      route.fulfill({
        json: spendingHistory(
          state,
          actor,
          Object.fromEntries(new URL(route.request().url()).searchParams),
        ),
      }),
    );
    await page.goto(
      `/buying/spending?person=${list.ownerIds[0]}&event=${event.id}&list=${list.id}`,
    );
    const scope = page.locator(".spending-scope-summary dd");
    await expect(page.locator(".spending-scope-summary dt")).toHaveText([
      "Person",
      "Occasion",
      "Wish list",
    ]);
    await expect(scope).toHaveCount(3);
    await expect(scope.nth(2)).toHaveText(list.name);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath("spending-scope.png"),
      fullPage: true,
    });
  });
}

for (const width of [320, 390]) {
  test(`enlarged navigation preserves whole labels and settings location at ${width}px`, async ({
    page,
  }) => {
    await setup(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/settings");
    const settings = page.locator(".mobile-settings");
    await expect(settings).toHaveAttribute("aria-current", "page");
    const nav = page.locator(".mobile-nav");
    await expect(nav).toBeVisible();
    const normalHeight = (await nav.boundingBox())!.height;
    await page.evaluate(() => {
      const sizes = [...document.querySelectorAll<HTMLElement>("body *")].map(
        (element) => ({
          element,
          size: parseFloat(getComputedStyle(element).fontSize),
        }),
      );
      for (const { element, size } of sizes)
        element.style.fontSize = `${size * 2}px`;
    });
    await expect
      .poll(async () => (await nav.boundingBox())!.height)
      .toBeGreaterThan(normalHeight);
    const layout = await nav.locator("a").evaluateAll((links) =>
      links.map((link) => {
        const label = link.querySelector("span")!;
        const range = document.createRange();
        range.selectNodeContents(label);
        const lines = [...range.getClientRects()];
        const box = link.getBoundingClientRect();
        return {
          lines: lines.length,
          width: box.width,
          height: box.height,
          left: box.left,
          right: box.right,
        };
      }),
    );
    for (const link of layout) {
      expect(link.lines).toBe(1);
      expect(link.width).toBeGreaterThanOrEqual(44);
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(link.left).toBeGreaterThanOrEqual(0);
      expect(link.right).toBeLessThanOrEqual(width);
    }
    await expect
      .poll(async () => {
        const measuredHeight = await page.evaluate(() =>
          parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue(
              "--mobile-nav-height",
            ),
          ),
        );
        return measuredHeight === Math.ceil((await nav.boundingBox())!.height);
      })
      .toBe(true);
    await nav.getByRole("link", { name: "People", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/people$/);
    await expect(settings).not.toHaveAttribute("aria-current", "page");
  });
}

for (const width of [320, 393, 1440]) {
  for (const theme of ["light", "dark"]) {
    test(`Buying shop links follow purchase state at ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const { state, actor, gift } = await setup(page);
      await page.addInitScript(
        (theme) => localStorage.setItem("little-hint:theme", theme),
        process.env.CARD_THEME ?? "light",
      );
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (theme) => localStorage.setItem("little-hint:theme", theme),
        theme,
      );
      state.reservations = state.reservations.filter(
        (r) => r.itemId !== gift.id,
      );
      const reservation = command(state, actor, "reservations.create", {
        itemId: gift.id,
        quantity: 1,
        ordinary: true,
      }) as { id: string };
      await page.route("**/api/v1/reservations/update", (route) =>
        route.fulfill({
          json: command(
            state,
            actor,
            "reservations.update",
            route.request().postDataJSON(),
          ),
        }),
      );
      await page
        .context()
        .route("https://shop.example/**", (route) =>
          route.fulfill({ body: "Shop fixture" }),
        );
      await page.goto("/buying");
      const row = page.locator(".buying-row").filter({ hasText: gift.title });
      const shop = row.getByRole("link", { name: /^Visit shop/ });
      const mark = row.getByRole("button", {
        name: `Mark ${gift.title} as purchased`,
      });
      await expect(shop).toBeVisible();
      await expect(mark).not.toBeVisible();
      const popupPromise = page.waitForEvent("popup");
      await shop.click();
      const popup = await popupPromise;
      await expect(popup).toHaveURL(gift.url);
      await popup.close();
      expect(
        state.reservations.find((r) => r.id === reservation.id)!.purchased,
      ).toBe(0);
      await row.locator("summary").focus();
      await page.keyboard.press("Enter");
      await expect(mark).toBeVisible();
      await page.screenshot({
        path: info.outputPath("buying-shop-menu.png"),
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      await mark.click();
      await expect(row).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /^Needs buying/ }),
      ).toBeFocused();
      await page.getByRole("button", { name: /^Purchased \(/ }).click();
      await expect(
        row.getByRole("button", { name: "Mark as in hand", exact: true }),
      ).toBeVisible();
      await expect(shop).not.toBeVisible();
      await row.locator("summary").click();
      await expect(shop).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(row.locator("summary")).toBeFocused();
      const saved = state.reservations.find((r) => r.id === reservation.id)!;
      saved.quantity = 3;
      saved.purchased = 1;
      gift.quantity = 3;
      await page.reload();
      await page.getByRole("button", { name: /^All \(/ }).click();
      await expect(shop).toBeVisible();
      const update = row.getByRole("button", {
        name: "Update purchase",
        exact: true,
      });
      await expect(update).not.toBeVisible();
      await row.locator("summary").click();
      await update.click();
      await expect(
        page.getByLabel("Quantity purchased", { exact: true }),
      ).toHaveValue("1");
      await page.keyboard.press("Escape");
      gift.url = "";
      await page.reload();
      await expect(shop).toHaveCount(0);
      await expect(update).toBeVisible();
      saved.quantity = 1;
      saved.purchased = 0;
      await page.reload();
      await expect(mark).toBeVisible();
      gift.url = "https://shop.example/gift";
      await page.reload();
      await row.locator("summary").click();
      await mark.click();
      await expect(row.locator("summary")).toBeFocused();
      gift.deletedAt = new Date().toISOString();
      await page.reload();
      await expect(shop).toHaveCount(0);
    });
  }
}

for (const engine of ["chromium", "webkit"]) {
  test(`Buying shop menu preserves spending and errors in ${engine}`, async ({
    page: chromiumPage,
  }, info) => {
    const browser =
      engine === "webkit"
        ? await webkit.launch({
            executablePath: webkit.executablePath(),
            channel: "",
          })
        : undefined;
    const page = browser
      ? await browser.newPage({
          // This test mocks the API; a worker would bypass page.route.
          serviceWorkers: "block",
          baseURL: String(info.project.use.baseURL),
          viewport: { width: 393, height: 852 },
        })
      : chromiumPage;
    if (browser)
      await page.route("**/*", async (route) => {
        if (route.request().resourceType() !== "document")
          return route.continue();
        const response = await route.fetch();
        const headers = response.headers();
        // CI serves HTTP. Match the existing WebKit fixture's asset handling.
        if (headers["content-security-policy"])
          headers["content-security-policy"] = headers[
            "content-security-policy"
          ].replace(/upgrade-insecure-requests;?/g, "");
        await route.fulfill({ response, headers });
      });
    try {
      const { state, actor, gift } = await setup(page);
      state.reservations = state.reservations.filter(
        (r) => r.itemId !== gift.id,
      );
      const reservation = command(state, actor, "reservations.create", {
        itemId: gift.id,
        quantity: 1,
        ordinary: true,
      }) as { id: string };
      const fail = true;
      await page.route("**/api/v1/spending/history?*", (route) =>
        route.fulfill({
          json: spendingHistory(
            state,
            actor,
            Object.fromEntries(new URL(route.request().url()).searchParams),
          ),
        }),
      );
      await page.route("**/api/v1/buying/reservations/*", (route) =>
        route.fulfill({
          json: world(state, actor).buying.find((r) => r.id === reservation.id),
        }),
      );
      await page.route("**/api/v1/reservations/update", (route) =>
        fail
          ? route.fulfill({ status: 400, json: { error: "Please try again." } })
          : route.fulfill({
              json: command(
                state,
                actor,
                "reservations.update",
                route.request().postDataJSON(),
              ),
            }),
      );
      await page.goto("/buying");
      const row = page.locator(".buying-row").filter({ hasText: gift.title });
      await row.locator("summary").click();
      await row
        .getByRole("button", { name: `Mark ${gift.title} as purchased` })
        .click();
      await expect(row.getByRole("alert")).toHaveText("Please try again.");
      await expect(row.locator("details")).toHaveAttribute("open", "");
      command(state, actor, "spending.settings", {
        enabled: true,
        summaries: true,
      });
      await page.reload();
      await page.route("**/api/v1/spending/purchase", (route) =>
        route.fulfill({
          json: command(
            state,
            actor,
            "spending.purchase",
            route.request().postDataJSON(),
          ),
        }),
      );
      await row.locator("summary").click();
      await row
        .getByRole("button", { name: `Mark ${gift.title} as purchased` })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Amount paid");
      await page.keyboard.press("Escape");
      await expect(row.locator("summary")).toBeFocused();
      await row.locator("summary").click();
      await row
        .getByRole("button", { name: `Mark ${gift.title} as purchased` })
        .click();
      await dialog
        .getByRole("button", { name: "Save purchase", exact: true })
        .click();
      await expect(row).toHaveCount(0);
      expect(
        state.reservations.find((r) => r.id === reservation.id)!.purchased,
      ).toBe(1);
    } finally {
      await browser?.close();
    }
  });
}

test("admins can change event participants without unlocking reveal settings", async ({
  page,
}) => {
  const { state, actor } = await setup(page);
  const event = state.groupEvents[0];
  const group = state.groups.find((group) => group.id === event.groupId)!;
  group.ownerId = group.memberIds.find((id) => id !== actor.id)!;
  group.eventLeaderIds = [];
  let submitted = false;
  await page.route("**/api/v1/group-events/update", (route) => {
    submitted = true;
    return route.fulfill({
      json: command(
        state,
        actor,
        "group-events.update",
        route.request().postDataJSON(),
      ),
    });
  });
  await page.goto(`/events/${event.id}`);
  await page
    .getByLabel(`Event actions for ${event.name}`, { exact: true })
    .click();
  await page.getByRole("button", { name: "Edit event", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("radio", { name: /Keep it a surprise/ }),
  ).toBeDisabled();
  const participant = dialog.locator('input[name="participantIds"]').first();
  await expect(participant).toBeEnabled();
  await participant.setChecked(!(await participant.isChecked()));
  await dialog.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(submitted).toBe(true);
});

for (const layout of ["compact", "large-photos"] as const) {
  for (const width of [320, 393, 650, 900, 1440]) {
    test(`gift context ${layout} at ${width}px`, async ({ page }, info) => {
      const { state, actor, gift } = await setup(page);
      await page.addInitScript(
        (theme) => localStorage.setItem("little-hint:theme", theme),
        process.env.CARD_THEME ?? "light",
      );
      await page.setViewportSize({ width, height: 1000 });
      await page.route("**/api/v1/world", (route) =>
        route.fulfill({
          json: {
            ...world(state, actor),
            giftPreferences: [],
            environment: "test",
            giftCardLayout: layout,
            giftCardLayoutMobile: layout,
          },
        }),
      );
      await page.goto("/");
      const card = page.locator(".gift-card").filter({ hasText: gift.title });
      await expect(card).toBeVisible();
      await expect(card).not.toContainText("Not on a wish list");
      if (layout === "large-photos" && width <= 650) {
        const gaps = await card.evaluate((el) => {
          const title = el
            .querySelector(".gift-title")!
            .getBoundingClientRect();
          const context = el
            .querySelector(".gift-context")!
            .getBoundingClientRect();
          const price = el.querySelector(".gift-meta")!.getBoundingClientRect();
          const help = el
            .querySelector(".info-help-trigger")!
            .getBoundingClientRect();
          return {
            above: context.top - title.bottom,
            below: price.top - context.bottom,
            target: help.height,
            titleClearance: help.top - title.bottom,
            priceClearance: price.top - help.bottom,
          };
        });
        expect(gaps.above).toBeCloseTo(0);
        expect(gaps.below).toBeCloseTo(0);
        expect(gaps.target).toBeGreaterThanOrEqual(44);
        expect(gaps.titleClearance).toBeGreaterThanOrEqual(0);
        expect(gaps.priceClearance).toBeGreaterThanOrEqual(0);
      }
      const overlaps = await page
        .locator(".gift-context-card .gift-context-line")
        .evaluateAll((rows) =>
          rows.some((row) => {
            const source = row
              .querySelector(".gift-source-list")
              ?.getBoundingClientRect();
            const trigger = row
              .querySelector("button")
              ?.getBoundingClientRect();
            return (
              source &&
              trigger &&
              Math.min(source.right, trigger.right) >
                Math.max(source.left, trigger.left) &&
              Math.min(source.bottom, trigger.bottom) >
                Math.max(source.top, trigger.top)
            );
          }),
        );
      expect(overlaps).toBe(false);
      const alignmentOffsets = await page
        .locator(".gift-context-card .gift-context-line:has(.gift-source-list)")
        .evaluateAll((rows) =>
          rows.map((row) => {
            const source = row
              .querySelector(".gift-source-list")!
              .getBoundingClientRect();
            const badge = row
              .querySelector(".gift-privacy-label")!
              .getBoundingClientRect();
            return badge.top >= source.bottom
              ? 0
              : Math.abs(
                  source.top + source.height / 2 - badge.top - badge.height / 2,
                );
          }),
        );
      expect(alignmentOffsets.length).toBeGreaterThan(0);
      for (const offset of alignmentOffsets)
        expect(offset).toBeLessThanOrEqual(1);
      if (layout === "compact" && width <= 650) {
        const targets = await page
          .locator(
            ".gift-context-card:has(.gift-source-list) .info-help-trigger",
          )
          .evaluateAll((buttons) =>
            buttons.map((button) => {
              const r = button.getBoundingClientRect();
              const source = button
                .closest(".gift-context-line")!
                .querySelector(".gift-source-list")!
                .getBoundingClientRect();
              return {
                width: r.width,
                height: r.height,
                gap:
                  r.top >= source.bottom
                    ? r.top - source.bottom
                    : r.left - source.right,
                rightGap:
                  button.closest(".gift-context-line")!.getBoundingClientRect()
                    .right - r.right,
              };
            }),
          );
        for (const target of targets) {
          expect(target.width).toBeGreaterThanOrEqual(44);
          expect(target.height).toBeGreaterThanOrEqual(44);
          expect(target.gap).toBeGreaterThanOrEqual(0);
          expect(target.rightGap).toBeGreaterThanOrEqual(-1);
        }
      }
      if (layout === "compact" && width <= 650) {
        const titleOverlap = await page
          .locator(".gift-card")
          .evaluateAll((cards) =>
            cards.some((card) => {
              const title = card
                .querySelector(".gift-title-link")
                ?.getBoundingClientRect();
              const button = card
                .querySelector(".gift-context button")
                ?.getBoundingClientRect();
              return (
                title &&
                button &&
                Math.min(title.right, button.right) >
                  Math.max(title.left, button.left) &&
                Math.min(title.bottom, button.bottom) >
                  Math.max(title.top, button.top)
              );
            }),
          );
        expect(titleOverlap).toBe(false);
      }
      const help = card.getByRole("button", {
        name: /About gift privacy: only me/i,
      });
      await help.click();
      await expect(
        page.getByRole("dialog", { name: /Gift privacy: Only me/ }),
      ).toContainText("Only you can open this idea");
      await page.keyboard.press("Escape");
      await expect(help).toBeFocused();
      expect(new URL(page.url()).pathname).toBe("/");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.evaluate(() => {
        (document.activeElement as HTMLElement)?.blur();
        window.scrollTo(0, 0);
      });
      await page.screenshot({
        path: info.outputPath(`cards-${layout}-${width}.png`),
        fullPage: true,
      });
      if (width === 393 || width === 1440) {
        await page.setViewportSize({ width, height: 2000 });
        await page
          .locator(".gift-grid")
          .screenshot({ path: info.outputPath(`grid-${layout}-${width}.png`) });
        await page.setViewportSize({ width, height: 1000 });
      }
      await card.locator(".gift-title-link").click();
      await expect(page.locator("h1")).toHaveText(gift.title);
      await expect(
        page.locator(".gift-detail-info .gift-context"),
      ).not.toContainText("Not on a wish list");
      await page.screenshot({
        path: info.outputPath(`detail-${layout}-${width}.png`),
        fullPage: true,
      });
    });
  }
}

test("gift context follows audiences, list membership, spending defaults and reveal dates", async ({
  page,
}) => {
  const { state, actor, gift, originalListId } = await setup(page);
  const list = state.lists.find((l) => l.id === originalListId)!;
  gift.spendingListId = list.id;
  await page.route("**/api/v1/world", (route) =>
    route.fulfill({
      json: {
        ...world(state, actor),
        giftPreferences: [],
        spendingEnabled: true,
      },
    }),
  );
  const context = page.locator(".gift-detail-info .gift-context");
  for (const [visibility, label] of [
    ["private", "Only me"],
    ["hidden", "Surprise"],
    ["restricted", "Surprise"],
    ["visible", "Visible to recipient"],
  ] as const) {
    gift.visibility = visibility;
    await page.goto(`/gift/${gift.id}`);
    await expect(context).toContainText(label);
    await expect(context).not.toContainText("Not on a wish list");
    await expect(context).toContainText(`For ${list.name}`);
  }
  gift.listId = list.id;
  list.mode = "transparent";
  await page.reload();
  await expect(context).toContainText("See the plans");
  await expect(context.getByRole("link", { name: list.name })).toHaveAttribute(
    "href",
    `/lists/${list.id}`,
  );
  await expect(context).not.toContainText("Your spending list");
  list.mode = "surprise";
  list.revealAfter = "2020-01-01";
  await page.reload();
  await expect(context).toContainText("Gift summary available");
  await context.getByRole("button").click();
  await expect(
    page.getByRole("dialog", { name: /Gift privacy:/ }),
  ).toContainText("can now see purchased gifts");
  await page.keyboard.press("Escape");
  const shop = page.locator(".shopping-offer-link").first();
  if (await shop.count()) {
    await shop.hover();
    const geometry = await shop.evaluate((el) => ({
      row: el.getBoundingClientRect().left,
      heading: el
        .closest("section")!
        .querySelector("h2")!
        .getBoundingClientRect().left,
      padding: parseFloat(getComputedStyle(el).paddingLeft),
    }));
    expect(geometry.heading - geometry.row).toBeCloseTo(12);
    expect(geometry.padding).toBe(12);
  }
});

test("card privacy explanations open on hover and stay available after clicking", async ({
  page,
}, info) => {
  const { gift } = await setup(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const card = page.locator(".gift-card").filter({ hasText: gift.title });
  await expect(card.locator(".gift-privacy-description")).toHaveCount(0);
  const trigger = card.getByRole("button", {
    name: /About gift privacy: only me/i,
  });
  const panel = page.getByRole("dialog", { name: /Gift privacy: Only me/ });
  await expect(panel).not.toBeVisible();
  await trigger.hover();
  await expect(panel).toBeVisible();
  await panel.hover();
  await expect(panel).toBeVisible();
  await page.getByRole("heading", { level: 1 }).hover();
  await expect(panel).not.toBeVisible();
  await trigger.click();
  await page.getByRole("heading", { level: 1 }).hover();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();
  await page.getByRole("button", { name: "Close help" }).click();
  await expect(panel).not.toBeVisible();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    scrollTo(0, 0);
  });
  await page.screenshot({
    path: info.outputPath("quiet-cards.png"),
    fullPage: true,
  });
});

test("gift layouts respond independently to the screen size", async ({
  page,
}, info) => {
  const { state, actor } = await setup(page);
  await page.route("**/api/v1/world", (route) =>
    route.fulfill({ json: { ...world(state, actor), giftPreferences: [] } }),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const grid = page.locator(".gift-grid");
  await expect(grid).toHaveClass(/gift-grid-compact/);
  await page.setViewportSize({ width: 650, height: 1000 });
  await expect(grid).toHaveClass(/gift-grid-large-photos/);
  await expect(grid).toHaveCSS("grid-template-columns", /\d+.* \d+/);
  await page.setViewportSize({ width: 651, height: 1000 });
  await expect(grid).toHaveClass(/gift-grid-compact/);
  await page.setViewportSize({ width: 393, height: 2000 });
  await expect(grid).toHaveClass(/gift-grid-large-photos/);
  await grid.screenshot({ path: info.outputPath("mobile-large-photos.png") });
  await page.reload();
  await expect(grid).toHaveClass(/gift-grid-large-photos/);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(grid).toHaveClass(/gift-grid-compact/);
});

for (const [width, theme, layout] of [
  [320, "dark", "compact"],
  [393, "light", "large-photos"],
  [768, "light", "compact"],
  [1440, "dark", "compact"],
] as const) {
  test(`private list ideas and stable recipient markers at ${width}px ${theme}`, async ({
    page,
  }, info) => {
    const { state, actor, gift, originalListId } = await setup(page);
    const list = state.lists.find((l) => l.id === originalListId)!;
    gift.spendingListId = list.id;
    state.items.push({
      ...gift,
      ...stamp(),
      title: "A wish for this list",
      listId: list.id,
      spendingListId: undefined,
      creatorId: state.people.find((p) => p.id === list.ownerIds[0])!.userId!,
    });
    state.reservations = [];
    await page.setViewportSize({ width, height: 950 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.route("**/api/v1/world", (route) =>
      route.fulfill({
        json: {
          ...world(state, actor),
          giftPreferences: [],
          giftCardLayout: layout,
          giftCardLayoutMobile: layout,
          spendingEnabled: false,
        },
      }),
    );
    await page.goto("/");
    const home = page.locator(".gift-card").filter({ hasText: gift.title });
    await expect(home.locator(".gift-type-icon")).toHaveCount(0);
    await page.getByRole("searchbox").fill(gift.title);
    await expect(page.locator(".gift-card")).toHaveCount(1);
    await expect(home.locator(".gift-type-icon")).toHaveCount(0);
    await page.goto(`/lists/${list.id}`);
    const filters = page.getByRole("group", { name: "Item type", exact: true });
    await expect(
      filters.getByRole("button", { name: "All", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    const idea = page.locator(".gift-card").filter({ hasText: gift.title });
    await expect(idea).toBeVisible();
    await expect(idea).toContainText(`For ${list.name}`);
    await expect(idea.locator(".gift-type-icon")).toHaveCount(
      list.ownerIds.length === 1 ? 1 : 0,
    );
    await filters.getByRole("button", { name: "Wishes", exact: true }).click();
    await expect(idea).toHaveCount(0);
    await filters
      .getByRole("button", { name: "Gift ideas", exact: true })
      .click();
    await expect(idea).toBeVisible();
    await page.reload();
    await expect(
      filters.getByRole("button", { name: "Gift ideas", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await filters.getByRole("button", { name: "All", exact: true }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath("combined-list.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Add gift idea", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Plan for a wish list, optional");
    if (list.ownerIds.length === 1)
      await expect(dialog.locator(".spending-allocations select")).toHaveValue(
        list.id,
      );
    await page.screenshot({ path: info.outputPath("idea-editor.png") });
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await idea.locator(".gift-title-link").click();
    const context = page.locator(".gift-detail-info .gift-context");
    await expect(page.locator(".gift-detail-info .gift-type-icon")).toHaveClass(
      /lucide-lightbulb/,
    );
    const help = context.getByRole("button", { name: /About gift privacy/ });
    const before = await context.boundingBox();
    await help.click();
    await expect(
      page.getByRole("dialog", { name: /Gift privacy/ }),
    ).toContainText(
      "Only you can open this idea and its gift plans in Little Hint.",
    );
    expect(
      await help.evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe("rgba(0, 0, 0, 0)");
    expect((await context.boundingBox())!.height).toBe(before!.height);
    expect((await help.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: info.outputPath("privacy-help.png"),
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    await expect(help).toBeFocused();
  });
}

test("paged list ideas and joint gifts keep marker context across filters and person pages", async ({
  page,
}) => {
  const { state, actor, gift, originalListId } = await setup(page);
  const list = state.lists.find((l) => l.id === originalListId)!;
  const first = state.people.find((p) => p.id === list.ownerIds[0])!;
  const second = state.people.find(
    (p) => p.userId && p.userId !== actor.id && p.id !== first.id,
  )!;
  gift.recipientIds = [first.id, second.id];
  gift.spendingAllocations = gift.recipientIds.map((recipientId) => ({
    recipientId,
    share: 1,
    listId: list.id,
  }));
  list.ownerIds = [first.id, second.id];
  state.reservations = [];
  await page.route("**/api/v1/world", (route) =>
    route.fulfill({
      json: {
        ...world(state, actor),
        items: [],
        buying: [],
        paged: true,
        giftPreferences: [],
        spendingEnabled: false,
      },
    }),
  );
  await page.goto(`/lists/${list.id}`);
  const card = page.locator(".gift-card").filter({ hasText: gift.title });
  await expect(card).toBeVisible();
  await page
    .getByRole("group", { name: "Item type", exact: true })
    .getByRole("button", { name: "Gift ideas", exact: true })
    .click();
  await expect(card.locator(".gift-type-icon")).toHaveCount(0);
  await expect(card).toContainText(first.name);
  await expect(card).toContainText(second.name);
  await page.goto(`/people/${second.id}?tab=ideas`);
  await expect(card.locator(".gift-type-icon")).toHaveClass(/lucide-lightbulb/);
  const color = [...second.name].reduce((n, c) => n + c.charCodeAt(0), 0) % 4;
  await expect(card.locator(".avatar")).toHaveClass(
    new RegExp(`color-${color}`),
  );
  await expect(card).toContainText(first.name);
  await expect(card).toContainText(second.name);
});

test("create and clear a private list association without spending tracking", async ({
  page,
}) => {
  const { state, actor, originalListId } = await setup(page);
  const list = state.lists.find((l) => l.id === originalListId)!;
  let previewRequests = 0;
  await page.route("**/api/v1/spending/assignment-preview", (route) => {
    previewRequests++;
    return route.fulfill({ status: 403, json: { error: "Tracking is off" } });
  });
  await page.route("**/api/v1/items", (route) =>
    route.fulfill({
      json: command(
        state,
        actor,
        "items.create",
        route.request().postDataJSON(),
      ),
    }),
  );
  await page.route("**/api/v1/items/update", (route) =>
    route.fulfill({
      json: command(
        state,
        actor,
        "items.update",
        route.request().postDataJSON(),
      ),
    }),
  );
  await page.goto(`/lists/${list.id}`);
  await page
    .getByRole("button", { name: "Add gift idea", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Gift idea name", { exact: true })
    .fill("A plan without spending");
  const other = world(state, actor).people.find(
    (person) =>
      person.userId &&
      person.userId !== actor.id &&
      !list.ownerIds.includes(person.id),
  )!;
  const recipientSearch = dialog.getByRole("combobox", {
    name: "Who is this idea for?",
    exact: true,
  });
  await recipientSearch.fill(other.name);
  await recipientSearch.press("Enter");
  await expect(
    dialog.getByLabel(`${other.name}'s wish list`, { exact: true }),
  ).toHaveValue("");
  await dialog
    .getByRole("button", { name: "Save gift idea", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "A plan without spending", exact: true }),
  ).toBeVisible();
  const saved = state.items.find(
    (item) => item.title === "A plan without spending",
  )!;
  expect(
    saved.spendingAllocations?.find((a) => a.recipientId === other.id)?.listId,
  ).toBeUndefined();
  saved.spendingAllocations![0].share = 5;
  saved.spendingAllocations![1].share = 2;
  await page.goto(`/lists/${list.id}`);
  const card = page
    .locator(".gift-card")
    .filter({ hasText: "A plan without spending" });
  await expect(card).toBeVisible();
  await card.locator(".gift-title-link").click();
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: `Remove ${other.name}`, exact: true })
    .click();
  await dialog.locator(".spending-allocations select").selectOption("");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".gift-detail-info .gift-source-list")).toHaveCount(
    0,
  );
  await page.goto(`/lists/${list.id}`);
  await expect(card).toHaveCount(0);
  expect(saved.spendingAllocations?.[0].share).toBe(5);
  // Removing the only positive share must remain saveable with controls hidden.
  saved.recipientIds.push(other.id);
  saved.spendingAllocations![0].share = 0;
  saved.spendingAllocations!.push({ recipientId: other.id, share: 2 });
  await page.goto(`/gift/${saved.id}`);
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: `Remove ${other.name}`, exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  expect(saved.spendingAllocations?.[0].share).toBe(1);
  expect(previewRequests).toBe(0);
});

for (const width of [393, 1440]) {
  test(`privacy disclosure keeps its position at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const { state, actor, gift, originalListId } = await setup(page);
    gift.listId = originalListId;
    const list = state.lists.find((l) => l.id === originalListId)!;
    list.mode = "surprise";
    list.revealAfter = "2030-12-26";
    await page.goto(`/gift/${gift.id}`);
    const trigger = page.locator(
      ".gift-detail-info .gift-context .info-help-trigger",
    );
    await trigger.click();
    const panel = page.getByRole("dialog", { name: /Gift privacy:/ });
    const disclosure = panel.locator("summary");
    const before = await disclosure.boundingBox();
    await disclosure.click();
    await expect(panel).toContainText("Contribution amounts");
    const after = await disclosure.boundingBox();
    expect(after!.x).toBeCloseTo(before!.x, 0);
    expect(after!.y).toBeCloseTo(before!.y, 0);
    await page.screenshot({
      path: info.outputPath("expanded-privacy.png"),
      fullPage: true,
    });
  });
}

test("Christmas caption stays on one line before privacy wraps", async ({
  page,
}, info) => {
  const { state, actor, gift, originalListId } = await setup(page);
  gift.listId = originalListId;
  const list = state.lists.find((l) => l.id === originalListId)!;
  list.name = "Christmas 2026";
  // Leave enough room for the caption alone across system fonts, but not its 44px help target.
  await page.setViewportSize({ width: 360, height: 900 });
  await page.route("**/api/v1/world", (route) =>
    route.fulfill({
      json: {
        ...world(state, actor),
        giftPreferences: [],
        environment: "test",
        giftCardLayout: "large-photos",
        giftCardLayoutMobile: "large-photos",
      },
    }),
  );
  await page.goto("/");
  const card = page.locator(".gift-card").filter({ hasText: gift.title });
  const source = card.locator(".gift-source-list");
  await expect(source).toHaveText("On Christmas 2026");
  const geometry = await source.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const help = el
      .parentElement!.querySelector("button")!
      .getBoundingClientRect();
    return {
      height: rect.height,
      lines: el.querySelector("a")!.getClientRects().length,
      bottom: rect.bottom,
      helpTop: help.top,
      targetWidth: help.width,
      iconInset:
        el
          .parentElement!.querySelector(".gift-privacy-label svg")!
          .getBoundingClientRect().left - rect.left,
    };
  });
  expect(geometry.iconInset).toBeCloseTo(0, 0);
  expect(geometry.targetWidth).toBeGreaterThanOrEqual(44);
  expect(geometry.lines).toBe(1);
  expect(geometry.helpTop).toBeCloseTo(geometry.bottom, 0);
  await card.screenshot({ path: info.outputPath("christmas-caption.png") });
  await card.locator(".gift-title-link").click();
  const context = page.locator(".gift-detail-info .gift-context");
  await expect(context.locator(".gift-privacy-description")).toHaveCount(0);
  await context.getByRole("button", { name: /About gift privacy/ }).click();
  await expect(
    page.getByRole("dialog", { name: /Gift privacy/ }),
  ).toContainText("Anyone with the link");
});
