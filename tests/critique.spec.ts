import { syncSpending } from "../src/server/spending";
import { newPreference } from "../src/server/gift-discovery";
import { command as rawCommand, DomainError } from "../src/server/domain";
import { mentionCandidates } from "../src/server/activity";
import { discussionAudience } from "../src/server/discussion-access";
import { notificationTopics } from "../src/shared/notifications";
import { itemPage } from "../src/server/collections";
import { monetaryPlans } from "../src/server/monetary-gifts";
import {
  cancelledBuying,
  contributionHistory,
} from "../src/server/buying-history";
import {
  test,
  expect,
  chromium,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { stagingFixtures } from "../src/server/staging-fixtures";
import { world, giftView } from "../src/server/domain";
import { commandWithAudience as command } from "./discussion-command";
import {
  emptyState,
  type List,
  type Group,
  type Person,
  type Item,
} from "../src/shared/model";
import { discoveryConfig } from "./gift-discovery-fixture";
import { smsInfo } from "../src/server/sms-provider";

for (const width of [320, 393, 1440]) {
  test(`purchase and exchange actions stay grouped at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state, actor } = await preview(page, 1);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/buying");
    const row = page
      .locator(".buying-row")
      .filter({
        has: page.getByRole("button", { name: /^Mark .* as purchased$/ }),
      })
      .first();
    await expect(row).toBeVisible();
    const more = row.locator("summary");
    await expect(more).toContainText("More actions");
    await expect(
      row.getByRole("button", { name: "Cancel reservation", exact: true }),
    ).not.toBeVisible();
    await more.focus();
    await page.keyboard.press("Enter");
    const menu = row.locator(".entry-actions-content");
    await expect
      .poll(async () => (await menu.boundingBox())!.x)
      .toBeGreaterThanOrEqual(19);
    await expect
      .poll(async () => {
        const bounds = (await menu.boundingBox())!;
        return bounds.x + bounds.width;
      })
      .toBeLessThanOrEqual(width - 19);
    await row
      .getByRole("button", { name: "Update purchase", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText("Quantity purchased");
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await page.screenshot({
      path: testInfo.outputPath(`purchase-actions-${width}.png`),
      fullPage: true,
    });

    // This actor is an event leader; delivery visibility follows the same permission.
    const exchange = world(state, actor).exchanges.find(
      (e) => e.canManage && e.status === "drawn",
    )!;
    await page.route("**/api/v1/world", (route) =>
      route.fulfill({
        json: {
          ...world(state, actor),
          giftCardLayout: "large-photos",
          environment: "development",
          exchanges: world(state, actor).exchanges.map((e) => ({
            ...e,
            delivery: { sent: 4, pending: 0, failed: 0 },
          })),
        },
      }),
    );
    await page.goto("/exchanges");
    const panel = page.locator(`#exchange-${exchange.id}`);
    const controls = panel.locator(".exchange-controls");
    const assignment = panel.locator(".assignments");
    expect(
      (await controls.boundingBox())!.y +
        (await controls.boundingBox())!.height,
    ).toBeLessThanOrEqual((await assignment.boundingBox())!.y);
    await expect(panel.locator(".exchange-notifications")).not.toHaveAttribute(
      "open",
    );
    await panel
      .getByLabel(`Exchange actions for ${exchange.name}`, { exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Cancel exchange", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Purchase history will be kept.",
    );
    await page.keyboard.press("Escape");
    await expect(
      panel.getByLabel(`Exchange actions for ${exchange.name}`, {
        exact: true,
      }),
    ).toBeFocused();
    await panel.locator(".exchange-notifications summary").click();
    await expect(panel.getByText(/Notifications: 4 processed/)).toBeVisible();
    for (const theme of ["light", "dark"]) {
      await page.evaluate(
        (theme) => (document.documentElement.dataset.theme = theme),
        theme,
      );
      await page.screenshot({
        path: testInfo.outputPath(`exchange-actions-${width}-${theme}.png`),
        fullPage: true,
      });
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
    expect(
      (await new AxeBuilder({ page }).include("#main").analyze()).violations,
    ).toEqual([]);
    await page.unroute("**/api/v1/world");
    await page.route("**/api/v1/world", (route) =>
      route.fulfill({
        json: {
          ...world(state, actor),
          giftCardLayout: "large-photos",
          environment: "development",
          exchanges: world(state, actor).exchanges.map((e) => ({
            ...e,
            delivery: { sent: 2, pending: 1, failed: 1 },
          })),
        },
      }),
    );
    await page.reload();
    await expect(panel.locator(".exchange-notifications")).toHaveAttribute(
      "open",
    );
    await expect(
      panel.locator(".exchange-notifications summary"),
    ).toContainText("1 failed");
  });
}

async function preview(
  page: Page,
  actorIndex = 0,
  solo = false,
  smsEnabled = false,
) {
  process.env.TELEGRAM_ENABLED = "true";
  process.env.TELEGRAM_BOT_TOKEN = "fixture";
  process.env.TELEGRAM_BOT_NAME = "fixture_bot";
  process.env.SMS_ENABLED = String(smsEnabled);
  process.env.SMS_PROVIDER = smsEnabled ? "textbelt" : "none";
  process.env.TEXTBELT_API_KEY = "fixture";
  const fixture = stagingFixtures();
  const actor = fixture.actors[actorIndex];
  if (solo) {
    const person = fixture.state.people.find((p) => p.userId === actor.id)!;
    Object.assign(fixture.state, emptyState());
    fixture.state.people.push(person);
  }
  const paths: Record<string, string> = {
    imports: "imports.create",
    "imports/update": "imports.update",
    "imports/discard": "imports.discard",
    "imports/retry": "imports.retry",
    preferences: "preferences.update",
    follows: "follows.update",
    invitations: "invitations.create",
    "invitations/revoke": "invitations.revoke",
    groups: "groups.create",
    items: "items.create",
    "items/update": "items.update",
    comments: "comments.create",
    "comments/update": "comments.update",
    "comments/delete": "comments.delete",
    "contribution-offers": "contribution-offers.create",
    reservations: "reservations.create",
    "reservations/update": "reservations.update",
    lists: "lists.create",
    "lists/update": "lists.update",
    "lists/reorder": "lists.reorder",
    "organization/update": "organization.update",
    "group-events": "group-events.create",
    exchanges: "exchanges.create",
    "exchanges/update": "exchanges.update",
    "exchanges/draw": "exchanges.draw",
  };
  await page.route("**/api/**", async (route) => {
    const adminPath = new URL(route.request().url()).pathname;
    if (adminPath === "/api/v1/admin/administrators")
      return route.fulfill({ json: [] });
    if (adminPath === "/api/v1/admin/groups")
      return route.fulfill({ json: { rows: [], total: 0 } });
    const url = new URL(route.request().url());
    const path = url.pathname;
    const query = Object.fromEntries(url.searchParams);
    if (/^\/api\/v1\/items\/[^/]+\/mention-candidates$/.test(path)) {
      return route.fulfill({
        json: mentionCandidates(
          fixture.state,
          actor,
          path.split("/")[4],
          query.q,
          query.commentId,
          { ...query, ordinary: query.ordinary === "true" },
        ),
      });
    }
    if (/^\/api\/v1\/items\/[^/]+\/discussion-audience$/.test(path)) {
      try {
        return route.fulfill({
          json: discussionAudience(
            fixture.state,
            actor,
            path.split("/")[4],
            query.commentId,
            { ...query, ordinary: query.ordinary === "true" },
          ),
        });
      } catch (error) {
        return route.fulfill({
          status: 409,
          json: {
            error: error instanceof Error ? error.message : "Unavailable",
          },
        });
      }
    }
    if (
      /^\/api\/v1\/items\/[^/]+$/.test(path) &&
      route.request().method() === "GET"
    ) {
      const item = fixture.state.items.find(
        (i) => i.id === path.split("/").pop(),
      );
      if (item)
        return route.fulfill({ json: giftView(fixture.state, actor, item) });
    }
    if (path === "/api/v1/items" && route.request().method() === "GET")
      return route.fulfill({
        json: await itemPage(fixture.state, actor, query, async () => {}),
      });
    if (path === "/api/v1/buying/cancelled")
      return route.fulfill({
        json: cancelledBuying(fixture.state, actor, query),
      });
    if (path === "/api/v1/monetary")
      return route.fulfill({ json: monetaryPlans(fixture.state, actor) });
    if (path === "/api/v1/buying/contribution-offers")
      return route.fulfill({ json: { rows: [], nextCursor: null } });
    if (path === "/api/v1/buying/contributions")
      return route.fulfill({
        json: contributionHistory(fixture.state, actor, query),
      });
    if (path === "/api/v1/world")
      return route.fulfill({
        json: {
          ...world(
            fixture.state,
            actor,
            route.request().headers()["x-little-hint-world"] === "compact",
          ),
          environment: "development",
          telegram: { available: true },
          sms: smsInfo(
            smsEnabled
              ? {
                  SMS_ENABLED: "true",
                  SMS_PROVIDER: "textbelt",
                  TEXTBELT_API_KEY: "fixture",
                  PAID_DAILY_LIMIT: "50",
                  SMS_ALLOWED_EVENTS: "exchange,access",
                }
              : {},
          ),
        },
      });
    if (
      path.includes("list-sessions") ||
      path.includes("list-user-passkeys") ||
      path.endsWith("admin/settings")
    )
      return route.fulfill({ json: [] });
    if (path.endsWith("admin/jobs"))
      return route.fulfill({
        json: { workerLastSeen: Date.now(), imports: [], notifications: [] },
      });
    if (path === "/api/v1/push")
      return route.fulfill({ json: { publicKey: null, devices: [] } });
    if (
      path.startsWith("/api/v1/imports/") &&
      route.request().method() === "GET"
    )
      return route.fulfill({
        json: fixture.state.imports.find((j) => j.id === path.split("/").pop()),
      });
    const action = paths[path.replace("/api/v1/", "")];
    if (action && route.request().method() === "POST") {
      try {
        return route.fulfill({
          json: rawCommand(
            fixture.state,
            actor,
            action,
            route.request().postDataJSON(),
          ),
        });
      } catch (error) {
        return route.fulfill({
          status: error instanceof DomainError ? error.status : 400,
          json: { error: (error as Error).message },
        });
      }
    }
    return route.fulfill({
      status: 404,
      json: { error: "Not in this fixture" },
    });
  });
  return { ...fixture, actor };
}

for (const [width, theme] of [
  [320, "light"],
  [393, "dark"],
  [1440, "light"],
] as const) {
  test(`list icon picker and privacy review at ${width}px ${theme}`, async ({
    page,
  }, info) => {
    const { state } = await preview(page);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.goto("/lists");
    await page
      .getByRole("button", { name: "Create a list", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await page
      .getByLabel("List name", { exact: true })
      .fill("Job tools and weekend projects");
    const picker = page.getByRole("button", {
      name: "List icon Checklist (default)",
      exact: true,
    });
    await picker.click();
    await expect(page.getByLabel("Search list icons")).toBeFocused();
    expect(
      (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
    ).toEqual([]);
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`icon-picker-${width}-${theme}.png`),
    });
    await page.getByLabel("Search list icons").fill("not-an-icon");
    await expect(
      page.getByText("No matching icons. Try another word."),
    ).toBeVisible();
    await page.getByLabel("Search list icons").fill("fire");
    for (const name of ["Flame", "Axe", "Fire extinguisher"])
      await expect(
        page.getByRole("option", { name, exact: true }),
      ).toBeVisible();
    await page.getByLabel("Search list icons").fill("knitting");
    await expect(
      page.getByRole("option", { name: "Thread", exact: true }),
    ).toBeVisible();
    await page.getByLabel("Search list icons").fill("tools");
    const option = page.getByRole("option", { name: "Wrench", exact: true });
    await option.focus();
    await option.press("ArrowRight");
    await expect(
      page.getByRole("option", { name: "Hammer", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: "List icon Wrench", exact: true }),
    ).toBeFocused();
    await page.getByRole("radio", { name: /Keep it a surprise/ }).check();
    await page.getByLabel("Morgan family", { exact: true }).check();
    await page
      .getByRole("button", { name: "Create list", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Review before sharing" }),
    ).toBeVisible();
    await expect(dialog.locator(".sharing-review-facts")).toContainText(
      "Morgan family",
    );
    expect(
      (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
    ).toEqual([]);
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`sharing-review-${width}-${theme}.png`),
    });
    await page.getByRole("button", { name: "Confirm and save" }).click();
    await expect(dialog).not.toBeVisible();
    const list = state.lists.find(
      (l) => l.name === "Job tools and weekend projects",
    )!;
    expect(list.iconKey).toBe("wrench");
    await expect(page.locator(".lucide-wrench").first()).toBeVisible();
    await page.getByLabel(`List actions for ${list.name}`).click();
    await page.getByRole("button", { name: "Edit list", exact: true }).click();
    await page
      .getByRole("button", { name: "List icon Wrench", exact: true })
      .click();
    await page.getByLabel("Search list icons").press("Escape");
    await expect(dialog).toBeVisible();
    await expect(
      page.getByRole("button", { name: "List icon Wrench", exact: true }),
    ).toBeFocused();
    await page
      .getByRole("button", { name: "List icon Wrench", exact: true })
      .click();
    await page.getByRole("button", { name: "Use default checklist" }).click();
    await page.getByRole("button", { name: "Save list", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(list.iconKey).toBeNull();
    await page.getByLabel(`List actions for ${list.name}`).click();
    await page.getByRole("button", { name: "Edit list", exact: true }).click();
    await expect(
      page.getByRole("radio", { name: /See the plans/ }),
    ).toBeEnabled();
    await expect(dialog).not.toContainText(
      "Gifting mode can no longer be changed.",
    );
    await page.getByRole("button", { name: "Save list", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(list.mode).toBe("surprise");
    expect(list.modeLocked).toBe(false);
  });
}

test("a stale contribution form keeps its amount and requires reviewing the new mode", async ({
  page,
}) => {
  const f = await preview(page, 1);
  const owner = f.actors[0];
  const person = f.state.people.find((p) => p.userId === owner.id)!;
  const group = f.state.groups.find(
    (g) => g.memberIds.includes(owner.id) && g.memberIds.includes(f.actor.id),
  )!;
  const list = command(f.state, owner, "lists.create", {
    name: "New plans",
    ownerIds: [person.id],
    groupIds: [group.id],
    mode: "surprise",
  }) as List;
  const item = command(f.state, owner, "items.create", {
    listId: list.id,
    title: "A new project",
    priceCents: 10000,
  }) as Item;
  await page.goto(`/gift/${item.id}`);
  await page.getByLabel("Buying for", { exact: true }).selectOption("ordinary");
  await page
    .getByRole("button", { name: "Offer to contribute", exact: true })
    .click();
  await page.getByLabel("Your offer in USD").fill("25");
  // Exercise the existing mode-only review response as well as revision reviews.
  list.mode = "transparent";
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Offer to contribute", exact: true })
    .click();
  await expect(
    dialog.getByText("Gifting mode changed to See the plans."),
  ).toBeVisible();
  await expect(page.getByLabel("Your offer in USD")).toHaveValue("25");
  await expect(
    dialog.getByRole("button", { name: "Offer to contribute", exact: true }),
  ).toBeDisabled();
  expect(f.state.contributionOffers.some((o) => o.itemId === item.id)).toBe(
    false,
  );
  await page.getByRole("button", { name: "Use this gifting mode" }).click();
  await dialog
    .getByRole("button", { name: "Offer to contribute", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(
    f.state.contributionOffers.find((o) => o.itemId === item.id)?.amountCents,
  ).toBe(2500);
  expect(list.modeLocked).toBe(false); // An offer alone does not lock gifting mode.
});

for (const width of [320, 393, 1440]) {
  test(`compact browsing applies immediately and exposes active choices at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state } = await preview(page);
    await page.setViewportSize({ width, height: 852 });
    await page.goto("/");
    const toolbar = page.getByRole("button", { name: /^Sort & filter/ });
    await expect(page.getByLabel("Search items and gift ideas")).toBeVisible();
    await expect(page.getByLabel("Filter by tag")).toHaveCount(0);
    await toolbar.click();
    const dialog = page.getByRole("dialog");
    await page.getByLabel("Available to give", { exact: true }).check();
    await page
      .getByLabel("Sort by", { exact: true })
      .selectOption("price-desc");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(toolbar).toBeFocused();
    await expect(toolbar).toHaveText(/\(1\)/);
    await expect(page.locator(".browse-summary")).toContainText(
      "Price high–low",
    );
    await expect(page.locator(".browse-summary")).toContainText(
      "Available to give",
    );
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .click();
    await expect(page.locator(".browse-summary")).not.toContainText(
      "Available to give",
    );
    await expect(page.locator(".browse-summary")).toContainText(
      "Price high–low",
    );
    await toolbar.click();
    await page.route("**/api/v1/organization/update", (route) =>
      route.fulfill({ status: 503, json: { error: "Please try again" } }),
    );
    await page.getByLabel("Sort by", { exact: true }).selectOption("name-asc");
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(page.getByLabel("Sort by", { exact: true })).toHaveValue(
      "price-desc",
    );
    await page.getByRole("button", { name: "Done", exact: true }).click();
    for (const theme of ["light", "dark"]) {
      await page.evaluate(
        (theme) => localStorage.setItem("little-hint:theme", theme),
        theme,
      );
      await page.goto("/lists");
      await page.reload();
      await expect(
        page.getByLabel("Event actions for Family celebration"),
      ).toBeVisible();
      const eventActions = page.getByLabel(
        "Event actions for Family celebration",
      );
      await eventActions.click();
      const menu = page.locator(".entry-actions[open] .entry-actions-content");
      await expect(menu).toBeInViewport();
      await expect
        .poll(async () => (await menu.boundingBox())!.x)
        .toBeGreaterThanOrEqual(19);
      expect(
        (await menu.boundingBox())!.x + (await menu.boundingBox())!.width,
      ).toBeLessThanOrEqual(width - 19);
      await eventActions.press("Escape");
      await page.screenshot({
        path: testInfo.outputPath(`collections-${width}-${theme}.png`),
        fullPage: true,
      });
      const list = state.lists.find((list) => list.name === "Alex's wishes")!;
      await page.goto(`/lists/${list.id}`);
      await toolbar.click();
      await page.screenshot({
        path: testInfo.outputPath(`filters-${width}-${theme}.png`),
      });
      await expect(
        page.getByRole("dialog").getByLabel("Filter by tag"),
      ).toBeVisible();
      await expect(
        page.getByRole("dialog").locator("select").first(),
      ).toBeInViewport();
      await page.getByRole("button", { name: "Done", exact: true }).click();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    }
  });
}

for (const width of [1440, 390]) {
  test(`notification disclosures preserve choices and fit at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state, actor } = await preview(page, 0, false, true);
    const saved = command(state, actor, "preferences.update", {
      ...world(state, actor).preferences,
      pushEvents: ["mention", "wishlist"],
      channelEvents: {
        email: ["invitation"],
        telegram: ["mention", "wishlist"],
        sms: ["exchange"],
      },
      notificationDetails: {
        push: true,
        email: false,
        telegram: true,
        sms: false,
      },
    }) as (typeof state.preferences)[number];
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/settings?section=notifications");
    const settings = page.locator(".notification-settings");
    const topics = settings
      .locator("summary")
      .filter({ hasText: /^Customize topics/ });
    const privacy = settings
      .locator("summary")
      .filter({ hasText: /^Preview privacy/ });
    const delivery = settings.getByRole("group", {
      name: "Delivery channels",
      exact: true,
    });
    await expect(delivery.getByLabel(/Telegram/)).toBeDisabled();
    await expect(delivery.getByLabel(/Text messages/)).toBeDisabled();
    await expect(topics).toContainText(
      `Telegram 2/${notificationTopics.length}`,
    );
    await expect(settings.locator(".channel-topics")).not.toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`notification-settings-${width}.png`),
      fullPage: true,
    });
    await delivery.getByLabel("Email", { exact: true }).uncheck();
    await settings
      .getByRole("button", { name: "Save notification preferences" })
      .click();
    await expect(settings.getByRole("status")).toHaveText(
      "Notification preferences saved.",
    );
    expect(saved.channelEvents).toEqual({
      email: ["invitation"],
      telegram: ["mention", "wishlist"],
      sms: ["exchange"],
    });
    expect(saved.pushEvents).toEqual(["mention", "wishlist"]);
    expect(saved.notificationDetails).toEqual({
      push: true,
      email: false,
      telegram: true,
      sms: false,
    });
    expect(saved.email).toBe(false);
    await topics.focus();
    await page.keyboard.press("Enter");
    const mentions = settings.getByRole("group", {
      name: "Mentions",
      exact: true,
    });
    await mentions.getByLabel("Telegram", { exact: true }).uncheck();
    await expect(
      settings.getByText("Notification preferences saved."),
    ).toHaveCount(0);
    await topics.click();
    await privacy.click();
    await settings
      .locator(".notification-details")
      .getByLabel("Email", { exact: true })
      .check();
    await privacy.click();
    await settings
      .getByRole("button", { name: "Save notification preferences" })
      .click();
    await expect(settings.getByRole("status")).toHaveText(
      "Notification preferences saved.",
    );
    expect(saved.channelEvents?.telegram).toEqual(["wishlist"]);
    expect(saved.notificationDetails?.email).toBe(true);
    await page.reload();
    await expect(topics).toContainText(
      `Telegram 1/${notificationTopics.length}`,
    );
    await expect(privacy).toContainText("Push, Email, Telegram");
    await topics.click();
    await privacy.click();
    await settings.locator(".push-setup > summary").click();
    await expect(
      settings.getByText(
        "Push is not configured on this installation. Your in-app inbox still works.",
      ),
    ).toBeVisible();
    for (const label of await settings.locator("label.check:visible").all())
      expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: testInfo.outputPath(`notification-expanded-${width}.png`),
      fullPage: true,
    });
    expect(
      (
        await new AxeBuilder({ page })
          .include(".notification-settings")
          .analyze()
      ).violations,
    ).toEqual([]);
  });
}

test("notification save failures retain edits and connected channels stay configurable", async ({
  page,
}) => {
  const { state, actor } = await preview(page, 0, false, true);
  const saved = command(
    state,
    actor,
    "preferences.update",
    world(state, actor).preferences,
  ) as (typeof state.preferences)[number];
  Object.assign(saved, {
    chatId: "fixture-chat",
    phoneVerified: true,
    phone: "+13175551234",
    telegram: true,
    sms: true,
  });
  let fail = true;
  await page.route("**/api/v1/preferences", (route) =>
    fail
      ? route.fulfill({
          status: 400,
          json: { error: "Could not save. Try again." },
        })
      : route.fallback(),
  );
  await page.goto("/settings?section=notifications");
  const settings = page.locator(".notification-settings");
  const delivery = settings.getByRole("group", {
    name: "Delivery channels",
    exact: true,
  });
  await expect(delivery.getByLabel(/Telegram/)).toBeEnabled();
  await expect(delivery.getByLabel(/Text messages/)).toBeChecked();
  await delivery.getByLabel("Email", { exact: true }).uncheck();
  const save = settings.getByRole("button", {
    name: "Save notification preferences",
  });
  await save.click();
  await expect(settings.getByRole("alert")).toHaveText(
    "Could not save. Try again.",
  );
  await expect(delivery.getByLabel("Email", { exact: true })).not.toBeChecked();
  expect(saved.email).toBe(true);
  fail = false;
  await save.click();
  await expect(settings.getByRole("status")).toHaveText(
    "Notification preferences saved.",
  );
  expect(saved).toMatchObject({ email: false, telegram: true, sms: true });
  saved.smsOptOut = true;
  saved.sms = false;
  await page.reload();
  await expect(delivery.getByLabel(/Text messages/)).toBeDisabled();
  await expect(settings.getByText(/Reply START to the sender/)).toBeVisible();
});

test("follow inheritance names combined sources and explains list-dependent person choices", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const list = state.lists.find(
    (entry) => entry.groupIds.length && !entry.archived,
  )!;
  const firstGroup = state.groups.find((g) => g.id === list.groupIds[0])!;
  const secondGroup = command(state, actor, "groups.create", {
    name: "Holiday friends",
  }) as Group;
  list.groupIds.push(secondGroup.id);
  for (const [targetId, channels] of [
    [firstGroup.id, ["email"]],
    [secondGroup.id, ["push"]],
  ] as const)
    command(state, actor, "follows.update", {
      target: "group",
      targetId,
      following: true,
      channels,
    });
  command(state, actor, "follows.update", {
    target: "list",
    targetId: list.id,
    following: true,
    channels: null,
  });
  const personId = list.ownerIds[0];
  command(state, actor, "follows.update", {
    target: "person",
    targetId: personId,
    following: true,
    channels: null,
  });
  await page.goto("/settings?section=notifications");
  const listRow = page.locator(".setting-row").filter({
    has: page.getByRole("button", {
      name: `Edit notifications for ${list.name}`,
      exact: true,
    }),
  });
  await expect(listRow).toContainText(
    `Uses choices from ${firstGroup.name} and Holiday friends`,
  );
  await listRow.getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    `Uses choices from ${firstGroup.name} and Holiday friends: Push, Email.`,
  );
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  const person = state.people.find((p) => p.id === personId)!;
  await page
    .getByRole("button", {
      name: `Edit notifications for ${person.name}`,
      exact: true,
    })
    .click();
  await expect(dialog).toContainText(
    "Uses the first available custom choices for each wish list",
  );
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page
    .getByRole("button", {
      name: `Edit notifications for ${firstGroup.name}`,
      exact: true,
    })
    .click();
  await dialog.getByLabel("Updates for this follow").selectOption("inherit");
  await expect(dialog).toContainText("Uses your default channels:");
});

for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  const size = viewport.width === 390 ? "mobile" : "desktop";
  test(`standalone invitations and solo Home on ${size}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const { state } = await preview(page, 1, true);
    await page.goto("/");
    await expect(
      page.getByRole("button", {
        name: "Create your first wish list",
        exact: true,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`${size}-solo-home.png`),
      fullPage: true,
    });
    await page.goto("/settings?section=invitations");
    await expect(
      page.getByRole("heading", { name: "Invitations", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("You have no pending invitations to Little Hint."),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: "Invite someone to Little Hint",
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog")
      .getByLabel("Email address", { exact: true })
      .fill("friend@example.test");
    await page.screenshot({
      path: testInfo.outputPath(`${size}-invite-form.png`),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Send invitation", exact: true })
      .click();
    const confirmation = page.getByRole("dialog");
    await expect(confirmation.getByRole("status")).toContainText(
      "waiting to be emailed",
    );
    await expect(
      confirmation.getByRole("button", { name: /^(Share|Copy) sign-in link$/ }),
    ).toBeVisible();
    await confirmation
      .getByRole("button", { name: "Done", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(
      page.getByText("friend@example.test", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/pending family-group/)).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`${size}-invitations.png`),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page
      .getByRole("button", {
        name: "Invite someone to Little Hint",
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog")
      .getByLabel("Email address", { exact: true })
      .fill("friend@example.test");
    await page
      .getByRole("button", { name: "Send invitation", exact: true })
      .click();
    await expect(
      page.getByText(
        "You already have a pending invitation for this address.",
        { exact: true },
      ),
    ).toBeVisible();
    expect(state.invitations).toHaveLength(1);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    // Discard the duplicate form if its dirty-form guard is shown.
    const discard = page.getByRole("button", {
      name: "Discard changes",
      exact: true,
    });
    if (await discard.isVisible()) await discard.click();
    await page
      .getByRole("button", {
        name: "Cancel invitation to friend@example.test",
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel invitation", exact: true })
      .click();
    await expect(
      page.getByText("You have no pending invitations to Little Hint."),
    ).toBeVisible();
    expect(state.invitations[0].revoked).toBe(true);
    await page.goto("/");
    await page
      .getByRole("button", { name: "Create your first wish list", exact: true })
      .click();
    await page.getByLabel("List name", { exact: true }).fill("Private wishes");
    await page.getByRole("radio", { name: /Keep it a surprise/ }).check();
    await page
      .getByRole("button", { name: "Create list", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    expect(state.lists[0].groupIds).toEqual([]);
    await expect(
      page.getByRole("heading", {
        name: "Add a few things you would love",
        exact: true,
      }),
    ).toBeVisible();
  });
}

test("new shared lists require deliberate privacy and a review before saving", async ({
  page,
}) => {
  const { state } = await preview(page);
  await page.goto("/lists");
  await page
    .getByRole("button", { name: "Create a list", exact: true })
    .click();
  await expect(
    page.getByRole("radio", { name: /See the plans/ }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("radio", { name: /Keep it a surprise/ }),
  ).not.toBeChecked();
  await page.getByLabel("List name", { exact: true }).fill("Birthday thoughts");
  await page.getByRole("radio", { name: /Keep it a surprise/ }).check();
  await page.getByLabel("Morgan family", { exact: true }).check();
  await page.getByRole("button", { name: "Create list", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review before sharing" }),
  ).toBeVisible();
  await expect(
    page.getByText("Recipients cannot see gift plans or discussion."),
  ).toBeVisible();
  await expect(page.getByLabel("List name", { exact: true })).not.toBeVisible();
  expect(state.lists.some((l) => l.name === "Birthday thoughts")).toBe(false);
  await page.getByRole("button", { name: "Back to editing" }).click();
  await expect(page.getByLabel("List name", { exact: true })).toBeFocused();
  await expect(page.getByLabel("List name", { exact: true })).toHaveValue(
    "Birthday thoughts",
  );
  await expect(page.getByLabel("Morgan family", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Create list", exact: true }).click();
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(state.lists.find((l) => l.name === "Birthday thoughts")).toMatchObject(
    { mode: "surprise", modeLocked: false, revealPolicyLocked: true },
  );
});

test("Escape preserves dirty gift fields until the user chooses to discard", async ({
  page,
}) => {
  await preview(page);
  await page.goto("/lists");
  await page.getByRole("link", { name: /Alex's wishes/ }).click();
  const main = page.getByRole("main");
  const add = main.getByRole("button", { name: "Add item", exact: true });
  await expect(add).toBeVisible();
  await expect(main).toBeFocused();
  await add.click();
  await page.getByLabel("Item name", { exact: true }).fill("Do not lose this");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "Discard your changes?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Item name", { exact: true })).toHaveValue(
    "Do not lose this",
  );
  await expect(page.getByLabel("Item name", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(add).toBeFocused();
});

for (const method of ["arrows", "drag"] as const) {
  test(`reordering with ${method} protects changes on Escape, close and Cancel`, async ({
    page,
  }) => {
    const { state, actor } = await preview(page);
    const list = state.lists.find((l) => l.name === "Alex's wishes")!;
    command(state, actor, "items.create", {
      listId: list.id,
      title: "Second wish",
    });
    await page.goto(`/lists/${list.id}`);
    const titles = page.locator(".gift-card .gift-title");
    // allTextContents snapshots immediately; wait for the world query to render.
    await expect(titles).toHaveCount(2);
    const original = await titles.allTextContents();
    const open = page.getByRole("button", {
      name: "Reorder items",
      exact: true,
    });
    const dialog = page.getByRole("dialog");
    const names = dialog.locator(".reorder-list > li > span:not(.drag-handle)");
    const move = async () => {
      if (method === "arrows")
        await page
          .getByRole("button", { name: "Move Second wish up", exact: true })
          .click();
      else
        await dialog
          .locator(".drag-handle")
          .last()
          .dragTo(dialog.locator(".reorder-list > li").first());
    };
    await page.getByRole("button", { name: /^Sort & filter/ }).click();
    await open.click();
    await move();
    await expect(names).toHaveText([...original].reverse());
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Keep editing" }),
    ).toBeFocused();
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(names).toHaveText([...original].reverse());
    // Returning to the original order should make dismissal safe again.
    await page
      .getByRole("button", { name: "Move Second wish down", exact: true })
      .click();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^Sort & filter/ }),
    ).toBeFocused();

    for (const dismissal of ["Cancel", "Close dialog"]) {
      await page.getByRole("button", { name: /^Sort & filter/ }).click();
      await open.click();
      await move();
      await page.getByRole("button", { name: dismissal, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Discard your changes?" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Discard changes" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(".gift-card .gift-title")).toHaveText(original);
    }
    await page.getByRole("button", { name: /^Sort & filter/ }).click();
    await open.click();
    await move();
    await page.getByRole("button", { name: "Save order", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".gift-card .gift-title")).toHaveText(
      [...original].reverse(),
    );
    await page.reload();
    await expect(page.locator(".gift-card .gift-title")).toHaveText(
      [...original].reverse(),
    );
  });
}

test("dialogs return focus after Escape, close, save and removal of their opener", async ({
  page,
}) => {
  await preview(page);
  await page.goto("/lists");
  await page.getByRole("link", { name: /Alex's wishes/ }).click();
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Alex's wishes", exact: true }),
  ).toBeVisible();
  // Navigation focuses main after rendering. Wait for that handoff before
  // exercising keyboard focus, and exclude the always-present header action.
  await expect(main).toBeFocused();
  const add = main.getByRole("button", { name: "Add item", exact: true });
  for (const method of ["Escape", "Close dialog"]) {
    await add.focus();
    await expect(add).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    if (method === "Escape") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: method }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(add).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Skip to content" }),
    ).not.toBeFocused();
  }
  await add.click();
  await page.getByLabel("Item name", { exact: true }).fill("Keyboard wish");
  await page
    .getByRole("button", { name: "Add to wish list", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(add).toBeFocused();

  // Saving a device draft removes its invoking Review & add button.
  const { actor } = await preview(page);
  await page.evaluate((id) => {
    localStorage.setItem(`little-hint:draft-optin:${id}`, "yes");
    localStorage.setItem(
      `little-hint:drafts:${id}`,
      JSON.stringify([
        {
          id: "focus-draft",
          title: "Saved wish",
          url: "",
          description: "",
          savedAt: new Date().toISOString(),
        },
      ]),
    );
  }, actor.id);
  await page.goto("/settings?section=device");
  await page.getByRole("button", { name: "Review & add" }).click();
  await page.getByRole("button", { name: "Add to wish list" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review & add" })).toHaveCount(
    0,
  );
  await expect(page.locator("main")).toBeFocused();
});

test("editable field boundaries contrast with both themes without strengthening dividers", async ({
  page,
}) => {
  await preview(page);
  for (const theme of ["light", "dark"]) {
    await page.goto("/lists");
    await page.evaluate(
      (value) => localStorage.setItem("little-hint:theme", value),
      theme,
    );
    await page.reload();
    await page
      .getByRole("button", { name: "Create a list", exact: true })
      .click();
    const ratios = await page
      .getByLabel("List name", { exact: true })
      .evaluate((input) => {
        const root = getComputedStyle(document.documentElement);
        const rgb = (color: string) =>
          color.startsWith("#")
            ? color
                .slice(1)
                .match(/../g)!
                .map((hex) => parseInt(hex, 16))
            : color
                .match(/[\d.]+/g)!
                .slice(0, 3)
                .map(Number);
        const luminance = (color: string) =>
          rgb(color)
            .map((v) => v / 255)
            .map((v) =>
              v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
            )
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const border = getComputedStyle(input).borderTopColor;
        return {
          control: border,
          divider: root.getPropertyValue("--border").trim(),
          ratios: ["--paper", "--bg", "--soft"].map((name) => {
            const values = [
              luminance(border),
              luminance(root.getPropertyValue(name).trim()),
            ].sort((a, b) => b - a);
            return (values[0] + 0.05) / (values[1] + 0.05);
          }),
        };
      });
    expect(Math.min(...ratios.ratios)).toBeGreaterThanOrEqual(3);
    expect(ratios.divider).toBe(theme === "light" ? "#e6d9cf" : "#59453b");
    await page.keyboard.press("Escape");
  }
});

test("notification actions wrap with doubled text at phone widths", async ({
  page,
}, testInfo) => {
  await preview(page);
  for (const width of [320, 390])
    for (const theme of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/settings?section=notifications");
      await page.evaluate(
        (value) => localStorage.setItem("little-hint:theme", value),
        theme,
      );
      await page.reload();
      const save = page.getByRole("button", {
        name: "Save notification preferences",
      });
      await expect(save).toBeVisible();
      for (const summary of await page
        .locator(".notification-settings .notification-disclosure > summary")
        .all())
        await summary.click();
      await page.evaluate(() => {
        const sizes = Array.from(
          document.querySelectorAll<HTMLElement>("body *"),
        ).map(
          (element) =>
            [element, parseFloat(getComputedStyle(element).fontSize)] as const,
        );
        for (const [element, size] of sizes)
          element.style.fontSize = `${size * 2}px`;
      });
      await save.scrollIntoViewIfNeeded();
      const bounds = await save.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        await save.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: testInfo.outputPath(`notifications-200-${width}-${theme}.png`),
      });
    }
});

test("secondary actions retain 44px touch targets on phones and desktop", async ({
  page,
}, testInfo) => {
  const { state, actor } = await preview(page, 1);
  const gift = world(state, actor).items.find(
    (item) => !item.isRecipient && !item.archived,
  )!;
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [route, selector] of [
      ["/buying", ".entry-actions > summary"],
      [`/gift/${gift.id}`, ".back-link"],
      ["/exchanges", ".assignments a"],
      [
        "/settings?section=profile",
        ".profile-setting-row .entry-actions > summary",
      ],
    ]) {
      await page.goto(route);
      await expect(page.locator("main h1")).toBeVisible();
      const targets = page.locator(selector).filter({ visible: true });
      await expect(targets.first()).toBeVisible();
      expect(await targets.count()).toBeGreaterThan(0);
      for (const target of await targets.all()) {
        const box = await target.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.width).toBeGreaterThanOrEqual(44);
      }
      if (route.startsWith("/settings")) {
        await targets.first().click();
        const options = page
          .locator(".profile-setting-row .entry-actions-content button")
          .filter({ visible: true });
        await expect(options.first()).toBeVisible();
        for (const option of await options.all()) {
          const box = (await option.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
        }
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: testInfo.outputPath(
          `targets-${width}-${new URL(route, "http://local").pathname.replaceAll("/", "_")}.png`,
        ),
      });
    }
  }
});

test("contribution rows identify the payer and purchaser", async ({ page }) => {
  await preview(page, 1);
  await page.goto("/buying");
  await expect(
    page.getByText("Jamie Chen contributing to Sam Morgan's purchase"),
  ).toBeVisible();
  await expect(
    page.getByText("Riley Morgan contributing to Sam Morgan's purchase"),
  ).toBeVisible();
});

test("draft deletion is reversible and disabling drafts requires confirmation", async ({
  page,
}) => {
  const { actor } = await preview(page);
  await page.addInitScript(
    ({ id }) => {
      localStorage.setItem(`little-hint:draft-optin:${id}`, "yes");
      localStorage.setItem(
        `little-hint:drafts:${id}`,
        JSON.stringify([
          {
            id: "draft1",
            title: "A saved thought",
            url: "",
            description: "",
            savedAt: new Date().toISOString(),
          },
        ]),
      );
    },
    { id: actor.id },
  );
  await page.goto("/settings?section=device");
  await page
    .getByRole("button", { name: "Delete draft A saved thought" })
    .click();
  await page.getByRole("button", { name: "Undo deletion" }).click();
  await expect(
    page.getByRole("button", { name: "Delete draft A saved thought" }),
  ).toBeVisible();
  await page.getByLabel("Save wish-list drafts on this device").click();
  await expect(page.getByRole("dialog")).toContainText("1 saved draft");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByLabel("Save wish-list drafts on this device"),
  ).toBeChecked();
  await page.getByLabel("Save wish-list drafts on this device").click();
  await page
    .getByRole("button", { name: "Delete drafts and turn off" })
    .click();
  await expect(
    page.getByLabel("Save wish-list drafts on this device"),
  ).not.toBeChecked();
});

test("invitation URLs show only the intended invitation and its authorized identity", async ({
  page,
}) => {
  const { state, actors } = await preview(page, 4);
  const invitation = command(state, actors[0], "groups.invite", {
    groupId: state.groups[0].id,
    email: actors[4].email,
  }) as { id: string };
  await page.goto(`/invite/${invitation.id}`);
  await expect(
    page.getByRole("heading", { name: "Join Morgan family" }),
  ).toBeVisible();
  await expect(page.getByText(/Alex Morgan invited you/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Accept invitation" }),
  ).toHaveCount(1);
  await page.goto("/invite/unavailable");
  await expect(page.getByText(/may have expired/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Accept invitation" }),
  ).toHaveCount(0);
});

test("exchange exclusions use IDs and drafts can be reviewed and edited", async ({
  page,
}) => {
  const { state } = await preview(page);
  state.people[2].name = "Sam Morgan";
  await page.goto("/exchanges");
  await page
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  await page.getByLabel("Exchange name").fill("A reviewed draw");
  await page.locator(".exchange-matching > summary").click();
  await page
    .getByLabel("Giver", { exact: true })
    .selectOption(state.people[1].id);
  await page.getByLabel("Will not give to").selectOption(state.people[2].id);
  await page.getByRole("button", { name: "Add rule" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Review your exchange" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const saved = state.exchanges.find((e) => e.name === "A reviewed draw")!;
  expect(saved.exclusions).toEqual([[state.people[1].id, state.people[2].id]]);
  await page.getByRole("button", { name: "Edit exchange" }).click();
  await page.getByLabel("Exchange name").fill("A revised draw");
  await page.getByRole("button", { name: "Save exchange" }).click();
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(saved.name).toBe("A revised draw");
});

test("sharing dialogs fit desktop and phone in both themes", async ({
  page,
}) => {
  await preview(page);
  for (const width of [1280, 390])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/lists");
      await page
        .getByRole("button", { name: "Create a list", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(
        await page
          .getByRole("dialog")
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: `.local/critique-visual/p1-list-${width}-${colorScheme}.png`,
      });
      await page.getByRole("button", { name: "Close dialog" }).click();
    }
});

test("search recovery and person tabs work with a keyboard", async ({
  page,
}) => {
  const { state } = await preview(page);
  await page.goto("/");
  await page
    .getByRole("searchbox", { name: "Search items and gift ideas" })
    .fill("no matching gifts xyz");
  await expect(
    page.getByRole("heading", { name: "No matches found" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".gift-card").first()).toBeVisible();
  await page.goto(`/people/${state.people[1].id}`);
  await page.getByRole("tab", { name: "On their wish lists" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "Gift ideas for Sam" }),
  ).toBeFocused();
  await expect(page.getByRole("tabpanel")).toHaveAttribute(
    "aria-labelledby",
    "person-tab-ideas",
  );
  await expect(
    page.getByRole("heading", { name: "No gift ideas for Sam Morgan yet" }),
  ).toBeVisible();
  await page.keyboard.press("Home");
  await expect(
    page.getByRole("tab", { name: "On their wish lists" }),
  ).toBeFocused();
});

test("person pages link accessible wish lists and keep all items with their source", async ({
  page,
}) => {
  const { state, actor, actors } = await preview(page);
  const person = state.people.find((person) => person.userId === actors[2].id)!;
  const viewer = state.people.find((person) => person.userId === actor.id)!;
  const createList = (
    name: string,
    groupIds: string[],
    ownerIds = [person.id],
  ) =>
    command(state, actors[2], "lists.create", {
      name,
      ownerIds,
      groupIds,
      mode: "surprise",
      description: "Please choose something we can enjoy together.",
    }) as List;
  const empty = createList("Birthday plans", [state.groups[0].id]);
  const privateList = createList("Private plans", []);
  const pending = createList(
    "Pending shared ownership",
    [],
    [person.id, viewer.id],
  );
  const archived = createList("Past celebration", [state.groups[0].id]);
  archived.archived = true;
  // Pending invitations are present in the response but do not grant list access.
  expect(world(state, actor).lists.some((list) => list.id === pending.id)).toBe(
    true,
  );
  command(state, actor, "items.create", {
    title: "A private idea for Jamie",
    recipientIds: [person.id],
    visibility: "private",
  });
  await page.goto(`/people/${person.id}`);
  const links = page.getByRole("navigation", {
    name: "Wish lists for Jamie Chen",
  });
  await expect(links.getByRole("link")).toHaveCount(3);
  // The accessible name carries every visible label word: list name, then type.
  const birthday = links.getByRole("link", {
    name: "Birthday plans Wish list",
    exact: true,
  });
  await expect(birthday).toHaveAttribute("href", `/lists/${empty.id}`);
  await expect(birthday).toHaveAccessibleDescription("");
  for (const list of [privateList, pending, archived])
    await expect(
      links.getByRole("link", { name: `${list.name} Wish list`, exact: true }),
    ).toHaveCount(0);
  const card = (title: string) =>
    page
      .locator(".gift-card")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  await expect(card("Trail daypack")).toContainText("On Jamie's wishes");
  await expect(card("Celebration puzzle")).toContainText(
    "On Family celebration",
  );
  await expect(page.locator(".gift-card")).toHaveCount(2);
  await expect(page.locator(".gift-card .gift-title-link")).toHaveCount(2);
  await page
    .getByRole("searchbox", { name: "Search items", exact: true })
    .fill("Trail");
  await expect(page.locator(".gift-card")).toHaveCount(1);
  await expect(links.getByRole("link")).toHaveCount(3);
  await page
    .getByRole("searchbox", { name: "Search items", exact: true })
    .fill("");
  await expect(page.locator(".gift-card")).toHaveCount(2);
  await birthday.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Birthday plans", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(empty.description, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No items yet", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(links).toBeVisible();
  await card("Trail daypack").click();
  await expect(
    page.getByRole("heading", { name: "Trail daypack", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await page
    .getByRole("tab", { name: "Gift ideas for Jamie", exact: true })
    .click();
  await expect(links).toHaveCount(0);
  await expect(page.locator(".gift-source-list")).toHaveCount(0);
  await expect(
    page.getByRole("heading", {
      name: "A private idea for Jamie",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto("/");
  await expect(page.locator(".gift-card").first()).toBeVisible();
  await expect(page.locator(".gift-source-list").first()).toHaveText(/^On /);
});

test("person lists include private owned and managed lists and explain empty lists", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const me = state.people.find((person) => person.userId === actor.id)!;
  const managed = command(state, actor, "people.create", { name: "Casey" }) as {
    id: string;
  };
  for (const person of [me, { ...managed, name: "Casey" }]) {
    const list = command(state, actor, "lists.create", {
      name: `${person.name}'s private list`,
      ownerIds: [person.id],
      groupIds: [],
      mode: "surprise",
    }) as List;
    await page.goto(`/people/${person.id}`);
    const nav = page.getByRole("navigation", {
      name: `Wish lists for ${person.name}`,
    });
    await expect(
      nav.getByRole("link", { name: `${list.name} Wish list`, exact: true }),
    ).toHaveAttribute("href", `/lists/${list.id}`);
    if (person.id === managed.id) {
      await expect(
        page.getByRole("heading", {
          name: "No items on these wish lists yet",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Open a wish list above to add an item or read its notes.",
          { exact: true },
        ),
      ).toBeVisible();
    }
  }
  const other = state.people.find((person) => person.name === "Riley Morgan")!;
  state.items
    .filter((item) => item.recipientIds.includes(other.id))
    .forEach((item) => {
      item.archived = true;
    });
  await page.goto(`/people/${other.id}`);
  await page
    .getByLabel(`More actions for ${other.name}`, { exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Wish lists for Riley Morgan" }),
  ).toBeVisible();
  await expect(
    page.getByText("Open a wish list above to read its notes.", {
      exact: true,
    }),
  ).toBeVisible();
  state.lists
    .filter((list) => list.ownerIds.includes(other.id))
    .forEach((list) => {
      list.archived = true;
    });
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Wish lists for Riley Morgan" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", {
      name: "No wish-list items shared yet",
      exact: true,
    }),
  ).toBeVisible();
});

test("person list links and source names wrap across viewports and enlarged text", async ({
  page,
}, testInfo) => {
  const { state, actors } = await preview(page);
  const person = state.people.find((person) => person.userId === actors[2].id)!;
  const list = state.lists.find((list) => list.name === "Jamie's wishes")!;
  list.name = "Birthday wishes for our next adventure together";
  for (const name of [
    "Holiday plans",
    "A celebration with friends",
    "Holiday plans",
    "Weekend wishes",
    "Things for home",
    "Summer adventures",
    "A".repeat(100),
  ]) {
    command(state, actors[2], "lists.create", {
      name,
      ownerIds: [person.id],
      groupIds: [state.groups[0].id],
      mode: "surprise",
    });
  }
  for (const [width, theme] of [
    [1440, "light"],
    [768, "dark"],
    [390, "light"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/people/${person.id}`);
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.reload();
    const nav = page.getByRole("navigation", {
      name: "Wish lists for Jamie Chen",
    });
    // Exercise wider fallback-font metrics on macOS as well as Linux CI.
    if (width === 320)
      await page.addStyleTag({
        content: "body { font-family: Arial, sans-serif; }",
      });
    await expect(nav.getByRole("link")).toHaveCount(9);
    await expect(page.locator(".gift-source-list").first()).toHaveText(
      `On ${list.name}`,
    );
    for (const enlarged of [false, true]) {
      if (enlarged)
        await page.evaluate(() => {
          const sizes = Array.from(
            document.querySelectorAll<HTMLElement>("body *"),
          ).map(
            (element) =>
              [
                element,
                parseFloat(getComputedStyle(element).fontSize),
              ] as const,
          );
          for (const [element, size] of sizes)
            element.style.fontSize = `${size * 2}px`;
        });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      for (const link of await nav.getByRole("link").all()) {
        const bounds = await link.boundingBox();
        expect(bounds!.width).toBeGreaterThanOrEqual(44);
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
        expect(
          await link.evaluate(
            (element) => element.scrollWidth - element.clientWidth,
          ),
        ).toBeLessThanOrEqual(1);
      }
      for (const source of await page.locator(".gift-source-list").all()) {
        expect(
          await source.evaluate(
            (element) => element.scrollWidth - element.clientWidth,
          ),
        ).toBeLessThanOrEqual(1);
      }
      if (!enlarged || width === 320)
        await page.screenshot({
          path: testInfo.outputPath(
            `person-lists-${width}-${theme}${enlarged ? "-200" : ""}.png`,
          ),
          fullPage: true,
        });
    }
  }
});

test("event leaders create exchanges only in eligible groups and edit another organizer's draft", async ({
  page,
}) => {
  const { state, actors, actor } = await preview(page, 1);
  const otherGroup = command(state, actors[2], "groups.create", {
    name: "Members only group",
  }) as Group;
  otherGroup.memberIds.push(actor.id);
  await page.goto("/exchanges");
  await page
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const options = dialog
    .getByLabel("Family group", { exact: true })
    .locator("option");
  await expect(options).toHaveCount(1);
  await expect(options).toHaveAttribute("value", state.groups[0].id);
  await dialog.getByLabel("Exchange name").fill("Leader-created exchange");
  await dialog
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).not.toBeVisible();
  const exchange = state.exchanges.find(
    (e) => e.name === "Leader-created exchange",
  )!;
  expect(exchange.organizerId).toBe(actor.id);
  exchange.organizerId = actors[0].id;
  const panel = page.locator(`#exchange-${exchange.id}`);
  await panel
    .getByRole("button", { name: "Edit exchange", exact: true })
    .click();
  await dialog.getByLabel("Exchange name").fill("Leader-updated exchange");
  await dialog
    .getByRole("button", { name: "Save exchange", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).not.toBeVisible();
  expect(exchange.name).toBe("Leader-updated exchange");
  expect(exchange.organizerId).toBe(actors[0].id);
});

test("ordinary members see exchange guidance without creation or management controls", async ({
  page,
}) => {
  const { state, actor } = await preview(page, 3);
  state.exchanges[0].organizerId = actor.id;
  await page.goto("/exchanges");
  await expect(
    page.getByRole("heading", { name: "Family gift exchange", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create exchange", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".exchange-panel .actions")).toHaveCount(0);
  await expect(page.locator(".exchange-notifications")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Who you’re giving to" }),
  ).toBeVisible();
  state.exchanges = [];
  await page.reload();
  await expect(
    page.getByText(
      "A family-group owner, family admin, or event leader can create a gift exchange for your group.",
    ),
  ).toBeVisible();
});

test("revoked event leaders cannot submit a stale exchange form", async ({
  page,
}) => {
  const { state } = await preview(page, 1);
  await page.goto("/exchanges");
  await page
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Exchange name").fill("Revoked leader exchange");
  await dialog
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  state.groups[0].eventLeaderIds = [];
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    dialog.getByText(
      "Exchange management is not available for this family group.",
    ),
  ).toBeVisible();
  expect(
    state.exchanges.some((e) => e.name === "Revoked leader exchange"),
  ).toBe(false);
  await expect(
    dialog.getByText(
      "You can no longer manage exchanges in this family group. Close this form and refresh the page.",
    ),
  ).toBeVisible({ timeout: 25000 });
  await expect(
    dialog.getByRole("button", { name: "Confirm and save" }),
  ).toHaveCount(0);
});

test("basic exchanges keep matching rules collapsed and preserve defaults", async ({
  page,
}) => {
  const { state } = await preview(page);
  await page.goto("/exchanges");
  await page
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const details = dialog.locator(".exchange-matching");
  const summary = details.locator("summary");
  await expect(details).not.toHaveAttribute("open");
  await expect(summary).toContainText(
    "Avoid same-household matches · No individual matches blocked",
  );
  await expect(dialog.getByLabel("Giver", { exact: true })).not.toBeVisible();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("open", "");
  await page.keyboard.press("Space");
  await expect(details).not.toHaveAttribute("open");
  // Inspecting rules alone must not trigger the unsaved-changes guard.
  await expect(dialog.locator("form")).toHaveAttribute("data-dirty", "false");
  await dialog.getByLabel("Exchange name").fill("A simple exchange");
  await dialog
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  await expect(
    dialog.getByRole("region", { name: "Exchange review" }),
  ).toContainText("People sharing a household will not be matched.");
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).not.toBeVisible();
  expect(
    state.exchanges.find((e) => e.name === "A simple exchange"),
  ).toMatchObject({
    excludeHousehold: true,
    exclusions: [],
    count: 1,
  });
});

test("both-direction rules avoid duplicates and survive review, editing, and drawing", async ({
  page,
}) => {
  const { state } = await preview(page);
  const [first, second] = state.people.slice(1, 3);
  const previous = state.exchanges[0];
  await page.goto("/exchanges");
  await page
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const details = dialog.locator(".exchange-matching");
  const summary = details.locator("summary");
  await dialog.getByLabel("Exchange name").fill("Pair rules");
  await summary.click();
  await expect(
    dialog.getByRole("button", { name: "Add rule", exact: true }),
  ).toBeDisabled();
  const choose = async () => {
    await dialog.getByLabel("Giver", { exact: true }).selectOption(first.id);
    await dialog.getByLabel("Will not give to").selectOption(second.id);
  };
  await choose();
  await expect(dialog.getByLabel("Both directions")).not.toBeChecked();
  await dialog.getByRole("button", { name: "Add rule", exact: true }).click();
  await expect(summary).toContainText("1 match blocked");
  await choose();
  await expect(
    dialog.getByRole("button", { name: "Add rule", exact: true }),
  ).toBeDisabled();
  await dialog.getByLabel("Both directions").check();
  await dialog.getByRole("button", { name: "Add rule", exact: true }).click();
  await expect(details.locator(".setting-row")).toHaveCount(2);
  await expect(summary).toContainText("2 matches blocked");
  await choose();
  await expect(
    dialog.getByRole("button", { name: "Add rule", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Avoid matching people in the same household")
    .uncheck();
  await dialog
    .getByLabel("Prefer different matches from")
    .selectOption(previous.id);
  await summary.click();
  await expect(summary).toContainText(
    `Allow same-household matches · 2 matches blocked · Prefer different matches from ${previous.name}`,
  );
  await dialog
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  const review = dialog.getByRole("region", { name: "Exchange review" });
  await expect(review).toContainText(
    `${first.name} will not give to ${second.name}.`,
  );
  await expect(review).toContainText(
    `${second.name} will not give to ${first.name}.`,
  );
  await dialog.getByRole("button", { name: "Back to editing" }).click();
  await expect(dialog.getByLabel("Exchange name")).toBeFocused();
  await expect(summary).toContainText("2 matches blocked");
  await dialog
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).not.toBeVisible();
  const saved = state.exchanges.find((e) => e.name === "Pair rules")!;
  expect(saved).toMatchObject({
    excludeHousehold: false,
    previousId: previous.id,
    exclusions: [
      [first.id, second.id],
      [second.id, first.id],
    ],
  });
  await page
    .getByRole("button", { name: "Edit exchange", exact: true })
    .click();
  await expect(details).toHaveAttribute("open", "");
  await expect(dialog.getByLabel("Prefer different matches from")).toHaveValue(
    previous.id,
  );
  await expect(
    dialog.getByLabel("Avoid matching people in the same household"),
  ).not.toBeChecked();
  await expect(details.locator(".setting-row")).toHaveCount(2);
  // Each direction stays independently editable, including older one-way rules.
  await dialog
    .getByRole("button", {
      name: `Remove rule: ${second.name} to ${first.name}`,
      exact: true,
    })
    .click();
  await expect(summary).toContainText("1 match blocked");
  await choose();
  await dialog.getByLabel("Both directions").check();
  await dialog.getByRole("button", { name: "Add rule", exact: true }).click();
  await summary.click();
  await dialog
    .getByRole("button", { name: "Save exchange", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).not.toBeVisible();
  expect(saved.exclusions).toEqual([
    [first.id, second.id],
    [second.id, first.id],
  ]);
  await page.getByRole("button", { name: "Draw names", exact: true }).click();
  await expect(dialog).toContainText(
    `${first.name} will not give to ${second.name}.`,
  );
  await expect(dialog).toContainText(
    `${second.name} will not give to ${first.name}.`,
  );
  await dialog.getByRole("button", { name: "Draw names", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(saved.status).toBe("drawn");
  expect(
    saved.assignments.some(
      ([from, to]) =>
        (from === first.id && to === second.id) ||
        (from === second.id && to === first.id),
    ),
  ).toBe(false);
});

test("exchange rules reset when their participants or family group change", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  state.groups[1].eventLeaderIds = [actor.id];
  const [first, second] = state.people.slice(1, 3);
  await page.goto("/exchanges");
  await page
    .getByRole("button", { name: "Create exchange", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const summary = dialog.locator(".exchange-matching > summary");
  await summary.click();
  const addPair = async () => {
    await dialog.getByLabel("Giver", { exact: true }).selectOption(first.id);
    await dialog.getByLabel("Will not give to").selectOption(second.id);
    await dialog.getByLabel("Both directions").check();
    await dialog.getByRole("button", { name: "Add rule", exact: true }).click();
  };
  await addPair();
  await dialog
    .getByRole("group", { name: "Participants", exact: true })
    .getByLabel(first.name, { exact: true })
    .uncheck();
  await expect(summary).toContainText("No individual matches blocked");
  await expect(
    dialog
      .getByLabel("Giver", { exact: true })
      .locator(`option[value="${first.id}"]`),
  ).toHaveCount(0);
  await dialog
    .getByRole("group", { name: "Participants", exact: true })
    .getByLabel(first.name, { exact: true })
    .check();
  await addPair();
  await dialog
    .getByLabel("Prefer different matches from")
    .selectOption(state.exchanges[0].id);
  await dialog
    .getByLabel("Family group", { exact: true })
    .selectOption(state.groups[1].id);
  await expect(summary).toContainText("No individual matches blocked");
  await expect(summary).not.toContainText("Prefer different matches from");
  await expect(dialog.getByLabel("Prefer different matches from")).toHaveValue(
    "",
  );
  await expect(dialog.getByLabel("Giver", { exact: true })).toHaveValue("");
  await expect(dialog.getByLabel("Will not give to")).toHaveValue("");
  await expect(
    dialog.getByRole("button", { name: "Add rule", exact: true }),
  ).toBeDisabled();
});

test("exchange rules fit phones and enlarged text in both themes", async ({
  page,
}, testInfo) => {
  const { state } = await preview(page);
  state.people[1].name = "Alexandria Morgan-Wellington";
  state.people[2].name = "Jamie Chen-Rodriguez";
  for (const [width, theme] of [
    [1440, "light"],
    [390, "light"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/exchanges");
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.reload();
    await page
      .getByRole("button", { name: "Create exchange", exact: true })
      .click();
    if (width === 320)
      await page.addStyleTag({
        content: "body { font-family: Arial, sans-serif; }",
      });
    const dialog = page.getByRole("dialog");
    const summary = dialog.locator(".exchange-matching > summary");
    await summary.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath(`exchange-${width}-${theme}-collapsed.png`),
    });
    await summary.click();
    await dialog
      .getByLabel("Giver", { exact: true })
      .selectOption(state.people[1].id);
    await dialog
      .getByLabel("Will not give to")
      .selectOption(state.people[2].id);
    await dialog.getByLabel("Both directions").check();
    await dialog.getByRole("button", { name: "Add rule", exact: true }).click();
    await dialog
      .getByLabel("Giver", { exact: true })
      .selectOption(state.people[1].id);
    await dialog
      .getByLabel("Will not give to")
      .selectOption(state.people[2].id);
    for (const enlarged of [false, true]) {
      if (enlarged)
        await page.evaluate(() => {
          const sizes = Array.from(
            document.querySelectorAll<HTMLElement>("body *"),
          ).map(
            (element) =>
              [
                element,
                parseFloat(getComputedStyle(element).fontSize),
              ] as const,
          );
          for (const [element, size] of sizes)
            element.style.fontSize = `${size * 2}px`;
        });
      for (const element of [
        dialog,
        dialog.locator(".exchange-matching"),
        dialog.locator(".exchange-matching-fields"),
      ]) {
        const overflow = await element.evaluate((el) => ({
          width: el.scrollWidth - el.clientWidth,
          elements: Array.from(el.querySelectorAll<HTMLElement>("*"))
            .filter((child) => child.scrollWidth > child.clientWidth + 1)
            .map((child) => ({
              tag: child.tagName,
              class: child.className,
              text: child.textContent?.slice(0, 80),
              overflow: child.scrollWidth - child.clientWidth,
            })),
        }));
        expect(
          overflow.width,
          JSON.stringify(overflow.elements),
        ).toBeLessThanOrEqual(1);
      }
      const giver = await dialog
        .getByLabel("Giver", { exact: true })
        .boundingBox();
      const recipient = await dialog
        .getByLabel("Will not give to")
        .boundingBox();
      if (width <= 650) {
        expect(recipient!.y).toBeGreaterThanOrEqual(giver!.y + giver!.height);
        expect(recipient!.width).toBeCloseTo(giver!.width, 0);
      }
      for (const control of await dialog
        .locator(
          ".exchange-matching summary, .exchange-matching select, .exchange-matching button, .exchange-matching .check",
        )
        .all()) {
        const bounds = await control.boundingBox();
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
      }
      await dialog.getByLabel("Both directions").scrollIntoViewIfNeeded();
      if (!enlarged || width === 320)
        await page.screenshot({
          path: testInfo.outputPath(
            `exchange-${width}-${theme}${enlarged ? "-200" : ""}.png`,
          ),
        });
    }
  }
});

test("family-group navigation keeps context and reaches members sooner on phones", async ({
  page,
}, testInfo) => {
  const { state } = await preview(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/settings?section=groups&group=${state.groups[0].id}`);
  const group = page.locator(`[data-group-id="${state.groups[0].id}"]`);
  await expect(
    group.getByRole("heading", { name: "Morgan family", exact: true }),
  ).toBeVisible();
  await expect(
    group.getByText("You own this group", { exact: true }),
  ).toBeVisible();
  expect(
    (await group.locator(".member-list > div").first().boundingBox())!.y,
  ).toBeLessThan(760);
  await page.screenshot({
    path: testInfo.outputPath("groups-390-light.png"),
    fullPage: true,
  });
  const nav = page.getByRole("navigation", {
    name: "Family group settings",
    exact: true,
  });
  await nav.getByRole("link", { name: "Households", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    nav.getByRole("link", { name: "Households", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByLabel("Family group", { exact: true })
    .selectOption(state.groups[1].id);
  await expect(
    page.locator(`[data-group-id="${state.groups[1].id}"]`),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Households", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByLabel("Settings section", { exact: true })
    .selectOption("profile");
  await page
    .getByLabel("Settings section", { exact: true })
    .selectOption("groups");
  await expect(page.getByLabel("Family group", { exact: true })).toHaveValue(
    state.groups[1].id,
  );
  await page.reload();
  await expect(
    nav.getByRole("link", { name: "Households", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  state.groups[0].name =
    "The Morgan and Chen family, close friends, and weekend adventurers";
  for (const [width, theme] of [
    [1440, "light"],
    [768, "dark"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.goto(
      `/settings?section=groups&group=${state.groups[0].id}&view=members`,
    );
    await page.reload();
    const name = group.getByRole("heading", {
      name: state.groups[0].name,
      exact: true,
    });
    await expect(name).toBeVisible();
    for (const enlarged of [false, true]) {
      if (enlarged)
        await page.evaluate(() => {
          const sizes = Array.from(
            document.querySelectorAll<HTMLElement>("body *"),
          ).map(
            (el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const,
          );
          for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
        });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        await name.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      for (const link of await nav.getByRole("link").all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      if (!enlarged || width === 320)
        await page.screenshot({
          path: testInfo.outputPath(
            `groups-${width}-${theme}${enlarged ? "-200" : ""}.png`,
          ),
          fullPage: true,
        });
    }
  }
});

test("single-group members retain requests and first-time group guidance", async ({
  page,
}, testInfo) => {
  const { state, actors } = await preview(page, 1);
  command(state, actors[2], "groups.invite", {
    groupId: state.groups[1].id,
    email: actors[1].email,
  });
  command(state, actors[0], "groups.transfer", {
    groupId: state.groups[0].id,
    userId: actors[1].id,
    email: actors[1].email,
  });
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.goto("/settings?section=groups");
  await expect(page.getByLabel("Family group", { exact: true })).toHaveCount(0);
  const group = page.locator(`[data-group-id="${state.groups[0].id}"]`);
  await expect(
    group.getByRole("heading", { name: state.groups[0].name, exact: true }),
  ).toBeVisible();
  await expect(
    group.getByText("You’re a member", { exact: true }),
  ).toBeVisible();
  await expect(
    group.getByRole("button", { name: "Leave family group", exact: true }),
  ).toBeVisible();
  await expect(
    group.getByRole("button", { name: /Transfer ownership/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Accept invitation", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Accept ownership", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create family group", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("groups-member-requests.png"),
    fullPage: true,
  });
  state.groups[0].memberIds = state.groups[0].memberIds.filter(
    (id) => id !== actors[1].id,
  );
  state.links = [];
  await page.reload();
  await expect(
    page.getByText(
      "No family groups yet. Create one or accept an invitation to get started.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText(/A family group brings friends or family together/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Accept invitation", exact: true }),
  ).toBeVisible();
});

test("missing pages have descriptive headings and titles while empty sections keep their hierarchy", async ({
  page,
}, testInfo) => {
  await preview(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ["light", "dark"] as const) {
    await page.goto("/");
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.reload();
    for (const [route, title] of [
      ["/not-a-route", "This page isn’t here"],
      ["/people/missing", "Person not found"],
      ["/lists/missing", "List not found"],
      ["/events/missing", "Event not found"],
      ["/gift/missing", "Item not found"],
      ["/notifications/missing", "This update is no longer available"],
    ]) {
      await page.goto(route);
      await expect(page.locator("main h1")).toHaveText(title);
      await expect(page).toHaveTitle(`${title} · Little Hint`);
      await expect(page.locator("main h1")).toHaveCount(1);
      await expect(page.locator(".empty > img")).toHaveAttribute(
        "src",
        `/brand/little-hint/symbols/little-hint-tag-${theme === "dark" ? "dark" : "color"}.svg`,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    }
    await page.screenshot({
      path: testInfo.outputPath(`missing-page-${theme}.png`),
      fullPage: true,
    });
    await page.goto("/");
    await page
      .getByRole("searchbox", { name: "Search items and gift ideas" })
      .fill("no-such-gift-000");
    await expect(
      page.getByRole("heading", { name: "No matches found", level: 2 }),
    ).toBeVisible();
    await expect(page.locator("main h1")).toHaveText("Hi, Alex.");
    await expect(page).toHaveTitle("Hi, Alex. · Little Hint");
    await page
      .getByRole("button", {
        name:
          theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
      })
      .click();
    await expect(page.locator(".empty > img")).toHaveAttribute(
      "src",
      `/brand/little-hint/symbols/little-hint-tag-${theme === "dark" ? "color" : "dark"}.svg`,
    );
  }
});

test("creating a group leads directly to invitations", async ({ page }) => {
  await preview(page);
  await page.goto("/settings?section=groups");
  await page
    .getByRole("button", { name: "Create family group", exact: true })
    .click();
  await page.getByLabel("Family group name").fill("New circle");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create family group", exact: true })
    .click();
  await expect(page).toHaveURL(/section=groups&group=.+&view=members/);
  await expect(
    page.getByRole("combobox", { name: "Family group", exact: true }),
  ).toContainText("New circle");
  await expect(
    page.getByRole("heading", { name: "Members & invitations" }),
  ).toBeVisible();
});

test("private note success clears the composer and offline actions are disabled", async ({
  page,
  context,
}) => {
  const { state, actor } = await preview(page, 1);
  const gift = world(state, actor).items.find(
    (i) => !i.isRecipient && !i.archived && i.available && i.comments,
  )!;
  // Keep this context-switch test independent of the random exchange draw.
  const giverId = state.people.find((p) => p.userId === actor.id)!.id;
  const assignment = state.exchanges
    .flatMap((e) => e.assignments)
    .find(([g]) => g === giverId)!;
  assignment[1] = gift.recipientIds[0];
  await page.goto(`/gift/${gift.id}`);
  const selector = page.getByLabel("Buying for", { exact: true });
  const exchangeOption = selector
    .locator("option")
    .filter({ hasText: "Family gift exchange" })
    .first();
  await expect(exchangeOption).toHaveCount(1);
  await selector.selectOption((await exchangeOption.getAttribute("value"))!);
  await expect(page.locator(".discussion form")).toContainText(
    "Giver and profile managers; recipients excluded",
  );
  await page.getByLabel("Your note").fill("A useful private detail");
  await selector.selectOption("ordinary");
  await expect(page.locator(".discussion form")).toContainText(
    "Recipients can’t see it.",
  );
  await expect(page.getByLabel("Your note")).toHaveValue(
    "A useful private detail",
  );
  await expect(
    page.getByRole("button", { name: "Add note", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "I’ve reviewed the audience" })
    .click();
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(
    page
      .locator(".comment")
      .getByText("A useful private detail", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Your note")).toHaveValue("");
  await context.setOffline(true);
  await expect(
    page.getByRole("button", { name: "Reserve more", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add note" })).toBeDisabled();
  await expect(
    page.getByText("Reconnect to save these changes."),
  ).toBeVisible();
});

test("photo upload blocks saving and reports completion", async ({ page }) => {
  await preview(page);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/v1/media", async (route) => {
    await pending;
    await route.fulfill({
      json: { url: "/brand/little-hint/symbols/little-hint-tag-color.svg" },
    });
  });
  await page.goto("/lists");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await page
    .getByLabel("Item name", { exact: true })
    .fill("A gift with a photo");
  await expect(page.getByLabel("Price in USD", { exact: true })).toBeVisible();
  await expect(
    page.getByLabel("Quantity wanted", { exact: true }),
  ).not.toBeVisible();
  await page.getByText("More details", { exact: true }).click();
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "gift.png",
    mimeType: "image/png",
    buffer: Buffer.from("fixture"),
  });
  await expect(
    page
      .locator('button[type="submit"]')
      .filter({ hasText: "Uploading photos…" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("status").filter({ hasText: "Uploading photo 1 of 1…" }),
  ).toBeVisible();
  finish();
  await expect(
    page.getByRole("status").filter({ hasText: "Photo uploaded." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add to wish list", exact: true }),
  ).toBeEnabled();
});

test("security identifies this device and admin failures never show zero pending", async ({
  page,
}) => {
  const { actor } = await preview(page);
  const session = {
    id: "this-session",
    token: "fixture-token",
    userId: actor.id,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    userAgent: "Mozilla/5.0 (Macintosh) Chrome/130 Safari/537",
  };
  await page.route("**/api/auth/list-sessions", (route) =>
    route.fulfill({ json: [session] }),
  );
  await page.route("**/api/auth/get-session", (route) =>
    route.fulfill({ json: { session, user: actor } }),
  );
  await page.route("**/api/v1/admin/jobs", (route) =>
    route.fulfill({ status: 503, json: { error: "Unavailable" } }),
  );
  await page.goto("/settings?section=security");
  await expect(
    page.getByText("Chrome on Mac · This device", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /Sign out Chrome on Mac, signed in.*on this device/,
    }),
  ).toBeVisible();
  await page.goto("/settings?section=admin");
  await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
  await expect(page.getByText(/0 shop lookups waiting/)).toHaveCount(0);
  await expect(
    page.getByText(/Updates and shop lookups: No recent activity reported/),
  ).toHaveCount(0);
});

test("older sign-ins explain device reauthentication without retrying", async ({
  page,
}, testInfo) => {
  await preview(page);
  let sessionRequests = 0;
  await page.route("**/api/auth/list-sessions", (route) => {
    sessionRequests++;
    return route.fulfill({
      status: 403,
      json: { code: "SESSION_NOT_FRESH", message: "Session is not fresh" },
    });
  });
  await page.goto("/settings?section=security");
  await expect(
    page.getByRole("alert").filter({ hasText: "Sign in again to view" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Add any personal drafts you want to keep/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry security settings" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("No passkeys yet. Add one on a trusted device."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to sign out" }).click();
  await expect(page).toHaveURL(/#settings-sign-out$/);
  await expect(page.locator("#settings-sign-out")).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  expect(sessionRequests).toBe(1);
  await expect(
    page.getByText(/You can still see your other sign-ins below/),
  ).toHaveCount(0);
  await page
    .getByRole("heading", { name: "Sign-in & security", exact: true })
    .click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath("security-reauth-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  await expect(
    page.getByRole("link", { name: "Go to sign out" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("security-reauth-mobile.png"),
    fullPage: true,
  });
});

test("temporary security failures retain retry and recover", async ({
  page,
}) => {
  await preview(page);
  let unavailable = true;
  await page.route("**/api/auth/list-sessions", (route) =>
    route.fulfill(
      unavailable
        ? { status: 503, json: { code: "UNAVAILABLE", message: "Unavailable" } }
        : { json: [] },
    ),
  );
  await page.goto("/settings?section=security");
  const retry = page.getByRole("button", { name: "Retry security settings" });
  await expect(retry).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("link", { name: "Go to sign out" })).toHaveCount(
    0,
  );
  unavailable = false;
  await retry.click();
  await expect(
    page.getByText("No signed-in devices to show. Refresh to check again."),
  ).toBeVisible();
  await expect(retry).toHaveCount(0);
});

test("SMS verification offers resend and number correction", async ({
  page,
}) => {
  await preview(page, 0, false, true);
  const phones: string[] = [];
  await page.route("**/api/v1/channels/sms/reauth/start", (route) =>
    route.fulfill({ json: { challenge: "email-challenge" } }),
  );
  await page.route("**/api/v1/channels/sms/reauth/verify", (route) =>
    route.fulfill({ json: { ok: true } }),
  );
  await page.route("**/api/v1/channels/sms/start", (route) => {
    phones.push(route.request().postDataJSON().phone);
    return route.fulfill({
      json: { challenge: `phone-challenge-${phones.length}` },
    });
  });
  await page.goto("/settings?section=notifications");
  await page
    .getByRole("button", { name: "Manage phone & SMS sign-in" })
    .click();
  await page
    .getByRole("button", { name: "Send email confirmation code" })
    .click();
  await page.getByLabel("Six-digit code").fill("123456");
  await page.getByRole("button", { name: "Verify code", exact: true }).click();
  await page.getByRole("button", { name: "Link phone number" }).click();
  await page.getByLabel("US mobile number").fill("+13175551234");
  await page
    .getByRole("checkbox", { name: /Send a Little Hint verification code/ })
    .check();
  await page.getByRole("button", { name: "Send verification code" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Enter the code sent to +13175551234" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resend code" }).click();
  await expect(page.getByText(/A new code was sent/)).toBeVisible();
  expect(phones).toEqual(["+13175551234", "+13175551234"]);
  await page.getByRole("button", { name: "Change number" }).click();
  await expect(page.getByLabel("US mobile number")).toHaveValue("+13175551234");
  await expect(
    page.getByRole("checkbox", {
      name: /Send a Little Hint verification code/,
    }),
  ).not.toBeChecked();
  await page.getByLabel("US mobile number").fill("+12025550123");
  await page
    .getByRole("checkbox", { name: /Send a Little Hint verification code/ })
    .check();
  await page.getByRole("button", { name: "Send verification code" }).click();
  expect(phones).toEqual(["+13175551234", "+13175551234", "+12025550123"]);
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Enter the code sent to +12025550123" }),
  ).toBeVisible();
  await page.route("**/api/v1/channels/sms/verify", (route) =>
    route.fulfill({ json: { ok: true } }),
  );
  let removals = 0;
  await page.route("**/api/v1/channels/sms/login", (route) => {
    if (route.request().postDataJSON().remove) removals++;
    return route.fulfill({ json: { ok: true } });
  });
  await page.getByLabel("Six-digit code").fill("123456");
  await page.getByRole("button", { name: "Verify code", exact: true }).click();
  const choice = page.getByRole("checkbox", { name: /Allow Little Hint/ });
  await choice.check();
  for (const width of [393, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(
        (theme) => (document.documentElement.dataset.theme = theme),
        theme,
      );
      await page.screenshot({
        path: `/tmp/little-hint-sms-${width}-${theme}.png`,
      });
    }
  }
  await page
    .getByRole("button", { name: "Remove phone number", exact: true })
    .click();
  expect(removals).toBe(0);
  await page.getByRole("button", { name: "Keep phone number" }).click();
  await expect(choice).toBeChecked();
  await page
    .getByRole("button", { name: "Remove phone number", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove phone number", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(removals).toBe(1);
});

test("adding a saved draft refreshes the device list", async ({ page }) => {
  const { actor } = await preview(page);
  await page.addInitScript((id) => {
    localStorage.setItem(`little-hint:draft-optin:${id}`, "yes");
    localStorage.setItem(
      `little-hint:drafts:${id}`,
      JSON.stringify([
        {
          id: "draft-to-add",
          title: "Remembered gift",
          url: "",
          description: "",
          savedAt: new Date().toISOString(),
        },
      ]),
    );
  }, actor.id);
  await page.goto("/settings?section=device");
  await page.getByRole("button", { name: "Review & add" }).click();
  await page.getByRole("button", { name: "Add to wish list" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByText(/No drafts saved on this device/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Review & add" })).toHaveCount(
    0,
  );
});

test("consistent image frames preserve mixed grids, real photos, and reading order", async ({
  page,
}, testInfo) => {
  const { state, actor } = await preview(page);
  await page.route("**/api/v1/world", (route) =>
    route.fulfill({
      json: {
        ...world(state, actor),
        environment: "test",
        giftCardLayout: "large-photos",
      },
    }),
  );
  const visible = world(state, actor).items.filter(
    (item) => !item.isRecipient && !item.archived,
  );
  const [photoGift, missingGift, brokenGift] = visible
    .slice(0, 3)
    .map((view) => state.items.find((item) => item.id === view.id)!);
  for (const item of state.items) item.image = "";
  photoGift.image = "/api/v1/media/photo-fixture";
  brokenGift.image = "/api/v1/media/broken-fixture";
  missingGift.title =
    "A thoughtful gift for long weekends and family adventures";
  await page.route("**/api/v1/media/photo-fixture?size=card", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#e8eadd"/><rect x="120" y="45" width="160" height="180" rx="8" fill="#486348"/><text x="200" y="265" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#2b201d">Sample photo</text></svg>',
    }),
  );
  await page.route("**/api/v1/media/broken-fixture?size=card", (route) =>
    route.fulfill({ status: 404, body: "Missing photo fixture" }),
  );
  let cardOrder: string[] | undefined;
  for (const [width, theme] of [
    [1440, "light"],
    [768, "dark"],
    [390, "light"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.reload();
    if (width === 320)
      await page.addStyleTag({
        content: "body { font-family: Arial, sans-serif; }",
      });
    const cards = page.locator(".gift-card");
    const missing = page.locator(
      `.gift-card:has(.gift-title-link[href="/gift/${missingGift.id}"])`,
    );
    const realPhoto = page.locator(
      `.gift-card:has(.gift-title-link[href="/gift/${photoGift.id}"]) > .gift-photo`,
    );
    await expect(realPhoto.locator("img")).toBeVisible();
    await expect(realPhoto.locator("img")).toHaveAttribute(
      "src",
      `${photoGift.image}?size=card`,
    );
    await expect
      .poll(() =>
        realPhoto
          .locator("img")
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(
      page.locator(
        `.gift-card:has(.gift-title-link[href="/gift/${brokenGift.id}"]) > .without-photo`,
      ),
    ).toBeVisible();
    const order = await cards.evaluateAll((elements) =>
      elements.map((el) =>
        el.querySelector(".gift-title-link")!.getAttribute("href")!,
      ),
    );
    if (cardOrder) expect(order).toEqual(cardOrder);
    else cardOrder = order;
    const realBounds = await realPhoto.boundingBox();
    expect(realBounds!.width / realBounds!.height).toBeCloseTo(
      width <= 650 ? 1 : 1.13,
      1,
    );
    for (const enlarged of [false, true]) {
      if (enlarged)
        await page.evaluate(() => {
          const sizes = Array.from(
            document.querySelectorAll<HTMLElement>("body *"),
          ).map(
            (el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const,
          );
          for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
        });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      for (const area of await cards.locator(".without-photo").all()) {
        expect(
          await area.evaluate((el) => el.scrollHeight - el.clientHeight),
        ).toBeLessThanOrEqual(1);
        expect(
          await area.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
      }
      // Shared media/content tracks keep mixed rows aligned without changing reading order.
      const bounds = await cards.evaluateAll((elements) =>
        elements.map((el) => {
          const r = el.getBoundingClientRect();
          const content = el.lastElementChild!.getBoundingClientRect();
          const media = el.firstElementChild!.getBoundingClientRect();
          const meta = el.querySelector(".gift-meta")!;
          const previous = meta.previousElementSibling!;
          return {
            extraPriceGap:
              meta.getBoundingClientRect().top -
              previous.getBoundingClientRect().bottom -
              parseFloat(getComputedStyle(previous).marginBottom),
            x: r.x,
            y: r.y,
            bottom: r.bottom,
            contentBottom: content.bottom,
            contentTop: content.y,
            mediaHeight: media.height,
            priceTop: el.querySelector(".item-price")!.getBoundingClientRect()
              .top,
            realPhoto:
              !el.firstElementChild!.classList.contains("without-photo"),
          };
        }),
      );
      for (let i = 0; i < bounds.length; i++) {
        expect(bounds[i].bottom - bounds[i].contentBottom).toBeLessThanOrEqual(
          1,
        );
        if (i) expect(bounds[i].y >= bounds[i - 1].y).toBe(true);
        const row = bounds.filter(
          (other) => Math.abs(other.y - bounds[i].y) < 1,
        );
        for (const other of row) {
          expect(other.mediaHeight).toBeCloseTo(bounds[i].mediaHeight, 0);
          expect(other.contentTop).toBeCloseTo(bounds[i].contentTop, 0);
          if (width > 650)
            expect(other.priceTop).toBeCloseTo(bounds[i].priceTop, 0);
          else expect(other.extraPriceGap).toBeCloseTo(0, 0);
          expect(other.bottom).toBeCloseTo(bounds[i].bottom, 0);
        }
        if (!enlarged)
          expect(bounds[i].mediaHeight).toBeCloseTo(realBounds!.height, 0);
      }
      await missing.locator(".gift-title-link").focus();
      await expect(missing.locator(".gift-title-link")).toBeFocused();
      await page.evaluate(() => scrollTo(0, 0));
      if (!enlarged || width === 320)
        await page.screenshot({
          path: testInfo.outputPath(
            `photo-grid-${width}-${theme}${enlarged ? "-200" : ""}.png`,
          ),
          fullPage: true,
        });
    }
  }
  // Removing every photo keeps the same image proportions across shared collections.
  photoGift.image = "";
  for (const route of [
    "/",
    `/lists/${missingGift.listId}`,
    `/people/${state.lists.find((l) => l.id === missingGift.listId)!.ownerIds[0]}`,
  ]) {
    await page.goto(route);
    const cards = page.locator(".gift-card");
    // Navigation can finish before the world query renders the cards.
    await expect(cards.first()).toBeVisible();
    await expect(cards.locator("img")).toHaveCount(0);
    for (const area of await cards.locator(".without-photo").all()) {
      const bounds = (await area.boundingBox())!;
      expect(bounds.width / bounds.height).toBeCloseTo(1, 1);
    }
  }
});

test("no-photo details keep gift actions prominent and retain full real-photo layouts", async ({
  page,
}, testInfo) => {
  const { state, actor } = await preview(page);
  const gift = state.items.find((item) =>
    world(state, actor).items.some(
      (view) =>
        view.id === item.id && !view.isRecipient && (view.available ?? 0) > 0,
    ),
  )!;
  gift.image = "";
  gift.description =
    "A useful gift for everyday adventures. Choose a favorite color and check the notes before buying.";
  for (const [width, theme] of [
    [1440, "light"],
    [768, "dark"],
    [390, "light"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/gift/${gift.id}`);
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.reload();
    const area = page.locator(".gift-detail > .gift-photo");
    const info = page.locator(".gift-detail > section");
    const photoBounds = (await area.boundingBox())!;
    const infoBounds = (await info.boundingBox())!;
    expect(photoBounds.height).toBeLessThanOrEqual(100);
    if (width > 650) {
      expect(photoBounds.width).toBe(144);
      expect(infoBounds.width).toBeGreaterThan(photoBounds.width);
      expect(infoBounds.y).toBeCloseTo(photoBounds.y, 0);
    } else
      expect(infoBounds.y).toBeGreaterThan(photoBounds.y + photoBounds.height);
    await expect(
      page.getByRole("button", { name: /Reserve (gift|more)/ }),
    ).toBeVisible();
    for (const enlarged of [false, true]) {
      if (enlarged)
        await page.evaluate(() => {
          const sizes = Array.from(
            document.querySelectorAll<HTMLElement>("body *"),
          ).map(
            (el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const,
          );
          for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
        });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        await area.evaluate((el) => el.scrollHeight - el.clientHeight),
      ).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: testInfo.outputPath(
          `photo-detail-${width}-${theme}${enlarged ? "-200" : ""}.png`,
        ),
        fullPage: true,
      });
    }
  }
  gift.image = "/brand/little-hint/icons/little-hint-app-color-512.png";
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/gift/${gift.id}`);
    const photo = page.locator(".gift-detail > .gift-photo");
    await expect(photo.locator("img")).toBeVisible();
    await expect(photo).not.toHaveClass(/without-photo/);
    const bounds = (await photo.boundingBox())!;
    expect(bounds.width / bounds.height).toBeCloseTo(
      width === 1440 ? 1 : 1.2,
      1,
    );
  }
});

test("replacing a failed photo restores the image without reloading the gift", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const gift = state.items.find((item) =>
    world(state, actor).items.some(
      (view) => view.id === item.id && view.isRecipient,
    ),
  )!;
  gift.image = "/api/v1/media/broken-fixture";
  const replacement = "/api/v1/media/replacement-fixture";
  state.media.push({
    id: "replacement-fixture",
    revision: 1,
    createdAt: new Date().toISOString(),
    userId: actor.id,
    file: "fixture.png",
  });
  await page.route("**/api/v1/media/broken-fixture", (route) =>
    route.fulfill({ status: 404, body: "Missing photo fixture" }),
  );
  await page.route("**/api/v1/media/replacement-fixture", (route) =>
    route.fulfill({
      path: "public/brand/little-hint/icons/little-hint-app-color-512.png",
    }),
  );
  await page.route("**/api/v1/media", (route) =>
    route.fulfill({ json: { url: replacement } }),
  );
  await page.goto(`/gift/${gift.id}`);
  await expect(page.locator(".gift-detail > .without-photo")).toBeVisible();
  await page.getByRole("button", { name: "Edit item", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Price in USD")).toBeVisible();
  await dialog.getByLabel("Replace photo 1", { exact: true }).setInputFiles({
    name: "gift.png",
    mimeType: "image/png",
    buffer: Buffer.from("fixture"),
  });
  await expect(dialog.getByRole("status")).toHaveText("Photo uploaded.");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(gift.image).toBe(replacement);
  const photo = page.locator(".gift-detail > .gift-photo");
  await expect(photo).not.toHaveClass(/without-photo/);
  await expect(photo.locator("img")).toHaveAttribute("src", replacement);
  await expect
    .poll(() =>
      photo.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth),
    )
    .toBeGreaterThan(0);
});

test("P2 mobile and desktop surfaces retain layout and accessible names", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const gift = world(state, actor).items.find(
    (i) => !i.isRecipient && !i.archived,
  )!;
  for (const width of [1280, 390])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
      await page.emulateMedia({ colorScheme });
      for (const [name, route] of [
        ["gift", `/gift/${gift.id}`],
        ["notifications", "/settings?section=notifications"],
        ["security", "/settings?section=security"],
      ]) {
        await page.goto(route);
        await expect(page.locator("main h1")).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        ).toBeLessThanOrEqual(1);
        if (name === "gift" && width === 390)
          expect(
            await page
              .locator(".gift-detail > .gift-photo")
              .evaluate((el) => el.getBoundingClientRect().height),
          ).toBeLessThanOrEqual(100);
        await page.screenshot({
          path: `.local/critique-visual/p2-${name}-${width}-${colorScheme}.png`,
          fullPage: true,
        });
      }
    }
});

test("a single reserved gift can be marked purchased from Buying", async ({
  page,
}) => {
  const { state, actor } = await preview(page, 1);
  const reservation = world(state, actor).buying.find(
    (r) => r.quantity === 1 && r.purchased === 0,
  )!;
  await page.goto("/buying");
  await page
    .getByRole("button", {
      name: `Mark ${reservation.titleSnapshot} as purchased`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Marked as purchased." }),
  ).toBeVisible();
  expect(
    state.reservations.find((r) => r.id === reservation.id)?.purchased,
  ).toBe(1);
});

test("idea audience controls match the saved privacy choice", async ({
  page,
}) => {
  const { state, actors } = await preview(page);
  const recipient = state.people.find(
    (person) => person.userId === actors[1].id,
  )!;
  await page.goto(`/people/${recipient.id}`);
  await page
    .getByRole("button", { name: "Add gift idea", exact: true })
    .first()
    .click();
  const audience = page.getByLabel("Who can see this idea?");
  const groups = page.getByRole("group", {
    name: "Share with these family groups",
  });
  await page
    .getByLabel("Gift idea name", { exact: true })
    .fill("A thoughtful idea");
  await expect(groups).toBeHidden();
  await expect(
    page.getByText(
      "Only you can open this idea and its gift plans in Little Hint. Anyone with its link can preview its name, photo, and description.",
      { exact: true },
    ),
  ).toBeVisible();
  await audience.selectOption("hidden");
  const save = page.getByRole("button", {
    name: "Save gift idea",
    exact: true,
  });
  await expect(save).toBeDisabled();
  await expect(
    page.getByText("Choose at least one family group to share this idea."),
  ).toBeVisible();
  await groups.getByLabel("Morgan family", { exact: true }).check();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Visible to you and members of Morgan family." }),
  ).toContainText("Hidden from all recipients in Little Hint.");
  await expect(save).toBeEnabled();
  await audience.selectOption("private");
  await expect(groups).toBeHidden();
  await audience.selectOption("hidden");
  await expect(
    groups.getByLabel("Morgan family", { exact: true }),
  ).toBeChecked();
  await audience.selectOption("private");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const idea = state.items.find((item) => item.title === "A thoughtful idea")!;
  expect(idea).toMatchObject({ visibility: "private", groupIds: [] });
  expect(
    world(state, actors[1]).items.some((item) => item.id === idea.id),
  ).toBe(false);
  expect(
    world(state, actors[2]).items.some((item) => item.id === idea.id),
  ).toBe(false);

  await page.goto(`/gift/${idea.id}`);
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  await audience.selectOption("hidden");
  await groups.getByLabel("Morgan family", { exact: true }).check();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review who can see this idea" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Confirm/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(idea.visibility).toBe("hidden");
  expect(
    world(state, actors[1]).items.some((item) => item.id === idea.id),
  ).toBe(false);
  expect(
    world(state, actors[2]).items.some((item) => item.id === idea.id),
  ).toBe(true);

  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  await expect(audience).toHaveValue("hidden");
  await expect(
    groups.getByLabel("Morgan family", { exact: true }),
  ).toBeChecked();
  await audience.selectOption("visible");
  await expect(
    page.getByText(
      "Visible to you and members of Morgan family. Recipients can see this idea.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review who can see this idea" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Confirm/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    world(state, actors[1]).items.some((item) => item.id === idea.id),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  await audience.selectOption("private");
  await expect(groups).toBeHidden();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(idea).toMatchObject({ visibility: "private", groupIds: [] });
  expect(
    world(state, actors[1]).items.some((item) => item.id === idea.id),
  ).toBe(false);
  expect(
    world(state, actors[2]).items.some((item) => item.id === idea.id),
  ).toBe(false);
});

test("idea exceptions name excluded people and expand without changing privacy", async ({
  page,
}, info) => {
  const { state, actor, actors } = await preview(page);
  const recipient = rawCommand(state, actor, "people.create", {
    name: "Young Morgan",
    managedGroupIds: [state.groups[0].id],
  }) as Person;
  const idea = command(state, actor, "items.create", {
    title: "A surprise with exceptions",
    recipientIds: [recipient.id],
    visibility: "restricted",
    groupIds: state.groups.map((g) => g.id),
    excludedUserIds: actors.slice(1).map((a) => a.id),
  }) as Item;
  await page.setViewportSize({ width: 393, height: 900 });
  await page.goto(`/gift/${idea.id}`);
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  const summary = page
    .getByRole("status")
    .filter({ hasText: "Hidden from all recipients" });
  await expect(summary).toContainText("Sam Morgan, Jamie Chen, Riley Morgan");
  await expect(summary).not.toContainText("Taylor Reed");
  const more = summary.getByRole("button", { name: "and 1 more", exact: true });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(summary).toContainText("Taylor Reed");
  await expect(
    summary.getByRole("button", { name: "Show fewer" }),
  ).toHaveAttribute("aria-expanded", "true");
  await summary.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("named-exceptions.png") });
  await summary.getByRole("button", { name: "Show fewer" }).click();
  await expect(summary).not.toContainText("Taylor Reed");
  expect(idea.excludedUserIds).toEqual(actors.slice(1).map((a) => a.id));
});

test("gift availability keeps personal reservations and their next action in view", async ({
  page,
}) => {
  const { state, actor } = await preview(page, 1);
  const gift = state.items.find(
    (item) => item.title === "Ceramic pour-over set",
  )!;
  await page.goto(`/gift/${gift.id}`);
  const status = page.locator(".gift-detail .status");
  await expect(status).toHaveText(
    "1 available to reserve · You reserved 1 · 0 purchased",
  );
  await page
    .getByRole("link", { name: "Manage reservation", exact: true })
    .click();
  await expect(page).toHaveURL(/\/buying$/);
  await expect(
    page.getByRole("heading", { name: gift.title, exact: true }),
  ).toBeVisible();
  await page.goto(`/gift/${gift.id}`);
  await expect(
    page.getByLabel("Additional quantity", { exact: true }),
  ).toHaveValue("1");
  await page.getByLabel("Buying for", { exact: true }).selectOption("ordinary");
  await page.getByRole("button", { name: "Reserve more", exact: true }).click();
  await expect(status).toHaveText(
    "Taken care of · You reserved 2 · 0 purchased",
  );
  await expect(
    page.getByRole("button", { name: "Reserve more", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Manage reservations", exact: true }),
  ).toBeVisible();
  const mine = state.reservations.filter(
    (reservation) =>
      reservation.itemId === gift.id && reservation.buyerId === actor.id,
  );
  command(state, actor, "reservations.update", { ...mine[0], purchased: 1 });
  await page.reload();
  await expect(status).toHaveText(
    "Taken care of · You reserved 2 · 1 purchased",
  );
  gift.archived = true;
  await page.reload();
  await expect(status).toHaveText("Archived · You reserved 2 · 1 purchased");
  await expect(
    page.getByRole("link", { name: "Manage reservations", exact: true }),
  ).toBeVisible();
  gift.archived = false;
  for (const reservation of mine)
    command(state, actor, "reservations.update", {
      ...reservation,
      quantity: 0,
      purchased: 0,
    });
  await page.reload();
  await expect(status).toHaveText("2 available to reserve");
  await expect(
    page.getByRole("link", { name: /^Manage reservations?$/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reserve gift", exact: true }),
  ).toBeVisible();

  const recipientFixture = await preview(page);
  const ownGift = recipientFixture.state.items.find(
    (item) => item.title === "Ceramic pour-over set",
  )!;
  await page.goto(`/gift/${ownGift.id}`);
  await expect(status).toHaveText(
    "On your list · Buying plans stay a surprise",
  );
  await expect(page.getByText(/You reserved/)).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /^Manage reservations?$/ }),
  ).toHaveCount(0);
});

for (const viewport of [
  { width: 1440, height: 1000, theme: "light" },
  { width: 390, height: 844, theme: "dark" },
]) {
  test(`clarified guidance fits ${viewport.width}px ${viewport.theme} views`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const { state, actor, actors } = await preview(page);
    const gift = state.items.find((item) => item.title === "Picnic blanket")!;
    await page.goto(`/gift/${gift.id}`);
    await page.evaluate(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      viewport.theme,
    );
    await page.reload();
    await expect(
      page.getByRole("link", { name: "Manage reservation", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("reservation.png"),
      fullPage: true,
    });
    const person = state.people.find(
      (person) => person.userId === actors[1].id,
    )!;
    const idea = command(state, actor, "items.create", {
      title: "A gift idea",
      recipientIds: [person.id],
      visibility: "hidden",
      groupIds: state.groups.map((group) => group.id),
    }) as { id: string };
    await page.goto(`/gift/${idea.id}`);
    await page
      .getByRole("button", { name: "Edit gift idea", exact: true })
      .click();
    await expect(
      page.getByText(
        /Visible to you and members of Morgan family, Weekend friends/,
      ),
    ).toBeVisible();
    await page
      .getByRole("status")
      .filter({ hasText: "Visible to you" })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("audience.png") });
    await page.goto("/settings?section=admin");
    const guidance = page.getByText(/Backup status is unavailable here/);
    await expect(guidance).toBeVisible();
    const workerStatus = page
      .getByRole("region", { name: "Updates and shop lookups", exact: true })
      .getByText(/^Worker active/);
    await expect(workerStatus).toBeVisible();
    await expect(workerStatus).toContainText(/Last reported\s+\S/);
    await expect(
      page.getByText(
        /Housewatch Digital manages backups|restore progress in Coolify/,
      ),
    ).toHaveCount(0);
    await guidance.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("backups.png") });
    await page.route("**/api/v1/admin/jobs", (route) =>
      route.fulfill({ status: 503, json: { error: "Unavailable" } }),
    );
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Check again", exact: true }),
    ).toBeVisible();
    await expect(guidance).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
}

test("wish-list items and ideas for others keep distinct names through saving and editing", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const mine = state.lists.find((list) => list.name === "Alex's wishes")!;
  const other = state.people.find((person) => person.name === "Sam Morgan")!;
  const managed = command(state, actor, "people.create", { name: "Casey" }) as {
    id: string;
  };
  const managedList = command(state, actor, "lists.create", {
    name: "Casey's wish list",
    ownerIds: [managed.id],
    groupIds: [state.groups[0].id],
    mode: "surprise",
  }) as { id: string };

  await page.goto(`/lists/${mine.id}`);
  await expect(
    page.getByRole("searchbox", { name: "Search items", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add item", exact: true })
    .last()
    .click();
  await page.getByLabel("Item name", { exact: true }).fill("My new item");
  await page
    .getByRole("button", { name: "Add to wish list", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const item = state.items.find((entry) => entry.title === "My new item")!;
  expect(item.listId).toBe(mine.id);
  await page.goto(`/gift/${item.id}`);
  await page.getByRole("button", { name: "Edit item", exact: true }).click();
  await page.getByLabel("Item name", { exact: true }).fill("My edited item");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "My edited item", exact: true }),
  ).toBeVisible();

  await page.goto(`/lists/${managedList.id}`);
  await page
    .getByRole("button", { name: "Add item", exact: true })
    .last()
    .click();
  await page.getByLabel("Item name", { exact: true }).fill("An item for Casey");
  await page
    .getByRole("button", { name: "Add to wish list", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    state.items.find((entry) => entry.title === "An item for Casey")
      ?.recipientIds,
  ).toEqual([managed.id]);

  await page.goto(`/people/${other.id}`);
  await page
    .getByRole("button", { name: "Add gift idea", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Gift idea name", { exact: true })
    .fill("A private idea for Sam");
  await page
    .getByRole("button", { name: "Save gift idea", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const idea = state.items.find(
    (entry) => entry.title === "A private idea for Sam",
  )!;
  expect(idea.listId).toBeUndefined();
  expect(idea.recipientIds).toEqual([other.id]);
  expect(idea.visibility).toBe("private");
  await page.goto(`/gift/${idea.id}`);
  await page
    .getByRole("button", { name: "Edit gift idea", exact: true })
    .click();
  await page
    .getByLabel("Gift idea name", { exact: true })
    .fill("An edited idea for Sam");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "An edited idea for Sam", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reserve gift", exact: true }),
  ).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`browsing puts gifts and primary list actions first at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state, actor } = await preview(page);
    const ownList = world(state, actor).lists.find(
      (list) =>
        list.canManageSettings &&
        !list.archived &&
        state.items.some((item) => item.listId === list.id),
    )!;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/lists/${ownList.id}`);
    await expect(
      page
        .getByRole("main")
        .getByRole("button", { name: "Add item", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Edit list", exact: true }),
    ).not.toBeVisible();
    await expect(
      page.getByRole("button", { name: "Archive list", exact: true }),
    ).not.toBeVisible();
    await page
      .getByLabel("Search items", { exact: true })
      .fill("no such gift xyz");
    await expect(
      page.getByRole("heading", { name: "No matches found" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Sort & filter/ }),
    ).toBeVisible();
    await page.getByLabel("Search items", { exact: true }).fill("");
    await page.screenshot({
      path: testInfo.outputPath(`browsing-list-${width}.png`),
      fullPage: true,
    });
    const menu = page.locator(".list-heading .entry-actions > summary");
    await menu.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Edit list", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await menu.click();
    await page
      .getByRole("button", { name: "Archive list", exact: true })
      .click();
    await expect(
      page.getByText(
        "This list is archived. Existing purchase history is preserved.",
      ),
    ).toBeVisible();
    await menu.click();
    await page
      .getByRole("button", { name: "Restore list", exact: true })
      .click();
    await expect(
      page
        .getByRole("main")
        .getByRole("button", { name: "Add item", exact: true }),
    ).toBeVisible();

    const recipient = world(state, actor).people.find(
      (person) =>
        person.userId !== actor.id &&
        state.lists.some((list) => list.ownerIds.includes(person.id)),
    )!;
    state.items = state.items.filter(
      (item) => item.listId || !item.recipientIds.includes(recipient.id),
    );
    await page.goto(`/people/${recipient.id}`);
    await page.screenshot({
      path: testInfo.outputPath(`browsing-person-${width}.png`),
      fullPage: true,
    });
    await page.getByRole("tab", { name: /Gift ideas for/ }).click();
    await expect(
      page.getByLabel("Search gift ideas", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByLabel("Filter by tag")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
}

for (const width of [320, 360, 389, 390, 650, 900, 1440]) {
  test(`compact list headers keep privacy and navigation usable at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state, actor } = await preview(page);
    const list = world(state, actor).lists.find(
      (list) =>
        list.canManageSettings &&
        !list.archived &&
        state.items.some((item) => item.listId === list.id),
    )!;
    command(state, actor, "items.create", {
      listId: list.id,
      title: "A second gift",
    });
    await page.route("**/api/v1/world", (route) =>
      route.fulfill({
        json: {
          ...world(state, actor),
          giftCardLayout: "large-photos",
          giftDiscovery: discoveryConfig,
          environment: "development",
        },
      }),
    );
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.goto(`/lists/${list.id}`);
      await page.evaluate(
        (theme) => localStorage.setItem("little-hint:theme", theme),
        theme,
      );
      await page.reload();
      const privacy = page.locator(".list-privacy");
      const disclosure = privacy.locator(".privacy-trigger");
      await expect(disclosure.locator(".privacy-label")).toHaveText(
        "Keep it a surprise",
      );
      await expect(disclosure).toHaveAccessibleName(
        "Keep it a surprise Privacy details",
      );
      const shortLabel = disclosure.locator(".privacy-short-label");
      await expect(shortLabel).toHaveText("Surprise");
      if (width <= 650) await expect(shortLabel).toBeVisible();
      else await expect(shortLabel).not.toBeVisible();
      await expect(privacy.locator(".privacy-note")).not.toBeVisible();
      await expect(
        page
          .getByRole("main")
          .getByRole("button", { name: "Add item", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Find gift ideas", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByLabel("Search items", { exact: true }),
      ).toBeVisible();
      if (width <= 390) {
        const title = await page
          .locator(".gift-card .gift-title")
          .first()
          .boundingBox();
        const nav = await page.locator(".mobile-nav").boundingBox();
        expect(title!.y + title!.height).toBeLessThan(nav!.y);
      }
      if (width <= 900) {
        const links = page.locator(".mobile-nav a");
        for (const link of await links.all()) {
          const box = (await link.boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        const label = page
          .locator(".mobile-nav")
          .getByRole("link", { name: "Exchanges", exact: true })
          .locator("span");
        expect(
          await label.evaluate((label) => {
            const range = document.createRange();
            range.selectNodeContents(label);
            return range.getClientRects().length;
          }),
        ).toBe(1);
      }
      await page.screenshot({
        path: testInfo.outputPath(`compact-list-${width}-${theme}.png`),
      });
      await disclosure.focus();
      await page.keyboard.press("Enter");
      await expect(
        privacy.getByText(
          /Contribution amounts and private notes stay private/,
        ),
      ).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(privacy.locator(".privacy-note")).not.toBeVisible();
      const menu = page.locator(".list-heading .entry-actions > summary");
      await expect(menu).toHaveAccessibleName(`List actions for ${list.name}`);
      const menuBox = (await menu.boundingBox())!;
      expect(menuBox.width).toBeGreaterThanOrEqual(44);
      expect(menuBox.height).toBeGreaterThanOrEqual(44);
      if (width < 390) {
        await expect(menu.locator(".entry-actions-label")).not.toBeVisible();
        const heading = await page
          .locator(".list-heading h1")
          .evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect().right;
          });
        expect(heading).toBeLessThan(menuBox.x);
      } else {
        await expect(menu.locator(".entry-actions-label")).toBeVisible();
      }
      await menu.click();
      await expect(
        page.getByRole("button", { name: "Copy or move wishes", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", {
          name: "People to thank from this list",
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Edit list", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(
        page.getByRole("radio", { name: /Keep it a surprise/ }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Close dialog", exact: true })
        .click();
      if (theme === "dark" && width <= 390) {
        await page.evaluate(() => {
          const sizes = Array.from(
            document.querySelectorAll<HTMLElement>("body *"),
          ).map(
            (el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const,
          );
          for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
        });
        await page.screenshot({
          path: testInfo.outputPath(`compact-list-${width}-enlarged.png`),
          fullPage: true,
        });
        for (const link of await page.locator(".mobile-nav a").all()) {
          expect(
            await link.evaluate((el) => el.scrollWidth - el.clientWidth),
          ).toBeLessThanOrEqual(1);
        }
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        (
          await new AxeBuilder({ page })
            .include("main")
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
    }
  });
}

test("privacy popover stays closed when returning from a gift", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const list = world(state, actor).lists.find(
    (list) =>
      list.canEdit && state.items.some((item) => item.listId === list.id),
  )!;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/lists/${list.id}`);
  const disclosure = page.locator(".list-privacy > .privacy-trigger");
  await disclosure.click();
  await expect(
    page.getByRole("dialog", { name: "Gift privacy" }),
  ).toBeVisible();
  const gift = page.locator(".gift-card").first();
  await gift.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const position = await page.evaluate(() => scrollY);
  await gift.locator(".gift-title-link").click();
  await expect(page.locator(".gift-detail")).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("dialog", { name: "Gift privacy" }),
  ).not.toBeVisible();
  await expect(gift.locator(".gift-title-link")).toBeFocused();
  await expect
    .poll(() => page.evaluate(() => scrollY))
    .toBeCloseTo(position, 0);
});

test("scheduled summaries open on request in both privacy modes without moving content", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const list = state.lists.find((list) =>
    world(state, actor).lists.some(
      (view) => view.id === list.id && view.canEdit,
    ),
  )!;
  await page.setViewportSize({ width: 320, height: 844 });
  for (const mode of ["surprise", "transparent"] as const) {
    list.mode = mode;
    list.revealAfter = "2099-12-25";
    await page.goto(`/lists/${list.id}`);
    await expect(page.locator(".list-privacy .privacy-label")).toHaveText(
      mode === "surprise" ? "Keep it a surprise" : "See the plans",
    );
    const trigger = page.locator(".privacy-trigger");
    const panel = page.getByRole("dialog", { name: "Gift privacy" });
    await expect(panel).not.toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    const before = await page.locator(".page-heading").boundingBox();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(panel).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toContainText("Gift summary opens Dec 26, 2099");
    await expect(panel).toContainText(
      "Contribution amounts and private notes stay private.",
    );
    expect(await page.locator(".page-heading").boundingBox()).toEqual(before);
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(16);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(304);
    await page.keyboard.press("Escape");
    await expect(panel).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await panel.getByRole("button", { name: "Close privacy details" }).click();
    await expect(panel).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.locator("h1").click();
    await expect(panel).not.toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
});

test("archived-only collections keep their navigation while truly empty lists omit tools", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const list = world(state, actor).lists.find(
    (list) => list.canEdit && !list.archived,
  )!;
  const item = state.items.find((item) => item.listId === list.id)!;
  state.items = state.items.filter(
    (entry) => entry.listId !== list.id || entry.id === item.id,
  );
  item.archived = true;
  await page.goto(`/lists/${list.id}`);
  await page
    .getByRole("button", { name: "Archived items", exact: true })
    .click();
  await expect(
    page.locator(`.gift-card:has(.gift-title-link[href="/gift/${item.id}"])`),
  ).toBeVisible();
  state.items = state.items.filter((entry) => entry.id !== item.id);
  await page.reload();
  await expect(page.getByRole("group", { name: "Item status" })).toHaveCount(0);
  await expect(page.getByLabel("Search items", { exact: true })).toHaveCount(0);
  await expect(
    page
      .getByRole("main")
      .getByRole("button", { name: "Add item", exact: true }),
  ).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`Buying separates unfinished gifts from purchases at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state, actors, actor } = await preview(page, 1);
    const pending = world(state, actor).buying.find(
      (r) => !r.purchased && r.quantity === 1,
    )!;
    const completed = state.reservations.find(
      (r) => r.buyerId === actor.id && r.purchased > 0,
    )!;
    const completedItem = state.items.find(
      (item) => item.id === completed.itemId,
    )!;
    completedItem.deletedAt = new Date().toISOString();
    const list = state.lists.find(
      (l) =>
        l.ownerIds.includes(
          state.people.find((p) => p.userId === actors[0].id)!.id,
        ) && !l.archived,
    )!;
    const item = command(state, actors[0], "items.create", {
      listId: list.id,
      title: "Books for the whole family",
      quantity: 3,
    }) as { id: string };
    const partial = command(state, actor, "reservations.create", {
      itemId: item.id,
      quantity: 3,
      ordinary: true,
    }) as (typeof state.reservations)[number];
    command(state, actor, "reservations.update", {
      id: partial.id,
      revision: state.reservations.find((r) => r.id === partial.id)!.revision,
      quantity: 3,
      purchased: 1,
    });
    const cancelledItem = command(state, actors[0], "items.create", {
      listId: list.id,
      title: "Cancelled gift",
    }) as { id: string };
    const cancelled = command(state, actor, "reservations.create", {
      itemId: cancelledItem.id,
      quantity: 1,
      ordinary: true,
    }) as (typeof state.reservations)[number];
    command(state, actor, "reservations.update", {
      id: cancelled.id,
      revision: state.reservations.find((r) => r.id === cancelled.id)!.revision,
      quantity: 0,
      purchased: 0,
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/buying");
    const views = page.getByRole("group", { name: "Gift purchase status" });
    await expect(
      views.getByRole("button", { name: "Needs buying (2)", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".buying-row")).toHaveCount(2);
    await expect(
      page.getByText("1 of 3 purchased", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Jamie Chen contributing to Sam Morgan's purchase"),
    ).toBeVisible();
    await page
      .locator("summary")
      .filter({ hasText: "Cancelled reservations" })
      .click();
    await expect(
      page.getByText("Cancelled gift", { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator(".reservation-row").filter({ hasText: "Cancelled gift" }),
    ).toContainText(`first reserved by ${actor.name} on`);
    await page.screenshot({
      path: testInfo.outputPath(`buying-needs-${width}.png`),
      fullPage: true,
    });
    await views
      .getByRole("button", { name: "Purchased (2)", exact: true })
      .click();
    await expect(page.locator(".buying-row")).toHaveCount(2);
    await expect(
      page.locator(".buying-row").filter({ hasText: completed.titleSnapshot }),
    ).toContainText(completed.titleSnapshot);
    await expect(
      page.locator(".buying-row").filter({ hasText: completed.titleSnapshot }),
    ).toContainText("Access to the original gift has changed.");
    await expect(
      page.getByText("Cancelled gift", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Contributions", exact: true }),
    ).toBeVisible();
    await views.getByRole("button", { name: "All (3)", exact: true }).click();
    await expect(page.locator(".buying-row")).toHaveCount(3);
    await views.getByRole("button", { name: /^Needs buying/ }).click();
    await page
      .getByRole("button", {
        name: `Mark ${pending.titleSnapshot} as purchased`,
        exact: true,
      })
      .click();
    await expect(page.locator(".buying-row")).toHaveCount(1);
    await expect(
      views.getByRole("button", { name: "Needs buying (1)", exact: true }),
    ).toBeFocused();
    await expect(
      views.getByRole("button", { name: "Purchased (3)", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Update purchase", exact: true })
      .click();
    await page.getByLabel("Quantity purchased", { exact: true }).fill("3");
    await page
      .getByRole("button", { name: "Save purchase status", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Nothing left to buy" }),
    ).toBeVisible();
    await expect(
      views.getByRole("button", { name: "Needs buying (0)", exact: true }),
    ).toBeFocused();
    await page
      .getByRole("button", { name: "View purchased gifts", exact: true })
      .click();
    await expect(
      views.getByRole("button", { name: "Purchased (3)", exact: true }),
    ).toBeFocused();
    await expect(page.locator(".buying-row")).toHaveCount(3);
    expect(
      (await new AxeBuilder({ page }).include("#main").analyze()).violations,
    ).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`buying-purchased-${width}.png`),
      fullPage: true,
    });
  });
}

test("Buying keeps empty views, failed updates, and cancelled history recoverable", async ({
  page,
}) => {
  const { state, actor } = await preview(page, 1);
  const reservation = state.reservations.find(
    (r) => r.buyerId === actor.id && r.quantity === 1 && !r.purchased,
  )!;
  state.reservations = state.reservations.filter(
    (r) => r.buyerId !== actor.id || r.id === reservation.id,
  );
  let fail = true;
  await page.route("**/api/v1/reservations/update", (route) =>
    fail
      ? route.fulfill({
          status: 400,
          json: { error: "Could not update this gift. Try again." },
        })
      : route.fallback(),
  );
  await page.goto("/buying");
  const views = page.getByRole("group", { name: "Gift purchase status" });
  await views.getByRole("button", { name: /^Purchased/ }).click();
  await expect(
    page.getByRole("heading", { name: "No purchases marked yet" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "View gifts to buy", exact: true })
    .click();
  const mark = page.getByRole("button", {
    name: `Mark ${reservation.titleSnapshot} as purchased`,
    exact: true,
  });
  await mark.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Could not update this gift. Try again.",
  );
  await expect(page.locator(".buying-row")).toHaveCount(1);
  await expect(
    views.getByRole("button", { name: "Needs buying (1)", exact: true }),
  ).toBeVisible();
  fail = false;
  await mark.click();
  await page
    .getByRole("button", { name: "View purchased gifts", exact: true })
    .click();
  await page
    .getByLabel(`More actions for ${reservation.titleSnapshot}`, {
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Update purchase", exact: true })
    .click();
  await page.getByLabel("Quantity purchased", { exact: true }).fill("0");
  await page
    .getByRole("button", { name: "Save purchase status", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "No purchases marked yet" }),
  ).toBeVisible();
  await expect(
    views.getByRole("button", { name: "Purchased (0)", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "View gifts to buy", exact: true })
    .click();
  await page
    .getByLabel(`More actions for ${reservation.titleSnapshot}`, {
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Cancel reservation", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Cancel selected quantity", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "No gift plans yet" }),
  ).toBeVisible();
  await expect(views).toHaveCount(0);
  await expect(page.getByRole("main")).toBeFocused();
  await page
    .locator("summary")
    .filter({ hasText: "Cancelled reservations" })
    .click();
  await expect(
    page
      .locator("details.detail-section")
      .getByText(reservation.titleSnapshot, { exact: true }),
  ).toBeVisible();
});

test("Buying status controls fit narrow screens with doubled text", async ({
  page,
}, testInfo) => {
  await preview(page, 1);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/buying");
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
    const sizes = [...document.querySelectorAll<HTMLElement>("body *")].map(
      (el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const,
    );
    for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
  });
  const views = page.getByRole("group", { name: "Gift purchase status" });
  for (const button of await views.getByRole("button").all()) {
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await page.screenshot({
    path: testInfo.outputPath("buying-320-dark-large-text.png"),
    fullPage: true,
  });
});

test.describe("deferred pages", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(process.env.E2E_BUILT !== "1", "Requires production chunks.");

  test("settings loads on demand without blocking navigation or losing page titles", async ({
    page,
  }, testInfo) => {
    await preview(page);
    const scripts: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.push(request.url());
    });
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/assets\/SettingsPage-[^/]+\.js$/, async (route) => {
      await waiting;
      await route.continue();
    });
    try {
      await page.goto("/");
      await expect(page.locator("main h1")).toBeVisible();
      expect(
        scripts.some((url) => /\/(SettingsPage|GiftDiscovery)-/.test(url)),
      ).toBe(false);
      await page.locator(".settings-link").click();
      await expect(
        page.getByRole("heading", { name: "Loading page…" }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Main navigation" }),
      ).toBeVisible();
      await expect(page.getByRole("main")).toBeFocused();
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({
          path: testInfo.outputPath(`loading-${width}.png`),
        });
      }
      release();
      await expect(
        page.getByRole("heading", { name: "Settings", exact: true }),
      ).toBeVisible();
      await expect(page).toHaveTitle("Settings · Little Hint");
      await expect(page.getByRole("main")).toBeFocused();
      expect(scripts.filter((url) => /\/SettingsPage-/.test(url))).toHaveLength(
        1,
      );
      expect(scripts.some((url) => /\/GiftDiscovery-/.test(url))).toBe(false);
    } finally {
      release();
    }
  });

  test("a failed page download keeps navigation usable and reload recovers", async ({
    page,
  }, testInfo) => {
    await preview(page);
    await page.route(/\/assets\/SettingsPage-[^/]+\.js$/, (route) =>
      route.abort(),
    );
    await page.goto("/settings");
    await expect(
      page.getByRole("heading", { name: "This page couldn't load" }),
    ).toBeVisible();
    await expect(page).toHaveTitle("This page couldn't load · Little Hint");
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: testInfo.outputPath(`failed-${width}.png`),
      });
    }
    expect(
      (await new AxeBuilder({ page }).include("#main").analyze()).violations,
    ).toEqual([]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("link", { name: "Back home", exact: true }).click();
    await expect(page.locator("main h1")).not.toHaveText(
      "This page couldn't load",
    );
    await page.locator(".settings-link").click();
    await expect(
      page.getByRole("heading", { name: "This page couldn't load" }),
    ).toBeVisible();
    await page.unroute(/\/assets\/SettingsPage-[^/]+\.js$/);
    await page
      .getByRole("button", { name: "Reload page", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Settings", exact: true }),
    ).toBeVisible();
    await expect(page).toHaveTitle("Settings · Little Hint");
  });
});

test.describe("navigation scroll restoration", () => {
  test.use({ serviceWorkers: "block" });
  async function longList(page: Page) {
    const f = await preview(page);
    const list = f.state.lists.find((l) => l.name === "Alex's wishes")!;
    for (let i = 0; i < 45; i++)
      command(f.state, f.actor, "items.create", {
        listId: list.id,
        title: `Scroll test gift ${i + 1}`,
      });
    return { ...f, list };
  }
  async function scroll(page: Page, y: number) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
    // Let the browser deliver the scroll event before leaving this entry.
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  async function expectScroll(page: Page, y: number) {
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  }

  for (const width of [1440, 390])
    for (const appleMode of ["browser", "standalone", "safari", "ipad"]) {
      test(`new pages start at the top and history restores distinct entries at ${width}px mode=${appleMode}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 720 });
        await page.addInitScript((mode) => {
          if (mode === "standalone")
            Object.defineProperty(navigator, "standalone", { value: true });
          if (mode === "safari")
            Object.defineProperty(navigator, "userAgent", {
              value:
                "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 Version/27.0 Mobile/15E148 Safari/604.1",
            });
          if (mode === "ipad") {
            Object.defineProperty(navigator, "platform", { value: "MacIntel" });
            Object.defineProperty(navigator, "maxTouchPoints", { value: 5 });
          }
        }, appleMode);
        const { list } = await longList(page);
        await page.goto(`/lists/${list.id}`);
        await expect(page.locator(".gift-card")).toHaveCount(46);
        expect(await page.evaluate(() => history.scrollRestoration)).toBe(
          appleMode !== "browser" ? "auto" : "manual",
        );
        const gift = page.locator(".gift-card").nth(15);
        await gift.scrollIntoViewIfNeeded();
        await page.evaluate(() => new Promise(requestAnimationFrame));
        const first = await page.evaluate(() => scrollY);
        expect(first).toBeGreaterThan(500);
        await gift.locator(".gift-title-link").click();
        await expect(page).toHaveURL(/\/gift\//);
        await expectScroll(page, 0);
        await expect(page.getByRole("main")).toBeFocused();
        // A link creates a second entry for the same list, starting at the top.
        await page.getByRole("link", { name: "Back to wish list" }).click();
        await expect(page.locator(".gift-card")).toHaveCount(46);
        await expectScroll(page, 0);
        await scroll(page, 500);
        await page.locator('a[href="/people"]:visible').first().click();
        await expect(page).toHaveURL(/\/people$/);
        await expectScroll(page, 0);
        await page.goBack();
        await expectScroll(page, 500);
        await page.goBack();
        await expectScroll(page, 0);
        await page.goBack();
        await expectScroll(page, first);
        await page.goForward();
        await expectScroll(page, 0);
        await page.goForward();
        await expectScroll(page, 500);
      });
    }

  for (const width of [1440, 390]) {
    test(`history preserves filters, gift focus, and distinct visits at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      const { state, list } = await longList(page);
      for (const item of state.items.filter((item) => item.listId === list.id))
        item.tags = [item.title.endsWith("1") ? "Coffee" : "Travel"];
      await page.goto(`/lists/${list.id}`);
      const search = page.getByRole("searchbox", {
        name: /Search (items|gift ideas)/,
      });
      await search.fill("Scroll test");
      await page.getByRole("button", { name: /^Sort & filter/ }).click();
      await page.getByLabel("Filter by tag").selectOption("Travel");
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await expect(page.locator(".gift-card")).toHaveCount(40);
      const gift = page.locator(".gift-card").nth(15);
      const href = await gift.locator(".gift-title-link").getAttribute("href");
      await gift.locator(".gift-title-link").focus();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const position = await page.evaluate(() => scrollY);
      expect(position).toBeGreaterThan(500);
      await page.keyboard.press("Enter");
      await expect(page.locator(".gift-detail")).toBeVisible();
      await expectScroll(page, 0);
      await page.goBack();
      await expect(search).toHaveValue("Scroll test");
      await expect(page.locator(".browse-summary")).toContainText("Travel");
      await expect(page.locator(".gift-card")).toHaveCount(40);
      await expect(
        page.locator(`.gift-title-link[href="${href}"]`),
      ).toBeFocused();
      await expectScroll(page, position);
      await page.keyboard.press("Tab");
      // The source link and privacy help now precede the action menu.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(
        page
          .locator(".gift-card-entry")
          .nth(15)
          .locator(".entry-actions > summary"),
      ).toBeFocused();
      await expectScroll(page, position);
      await page.goForward();
      await expect(page.locator(".gift-detail")).toBeVisible();
      await page.getByRole("link", { name: "Back to wish list" }).click();
      await expect(search).toHaveValue("");
      await expect(page.locator(".browse-summary")).toHaveCount(0);
      await expect(page.locator(".gift-card")).toHaveCount(46);
      await expectScroll(page, 0);
      await search.fill("gift 2");
      await page.goBack();
      await expect(page.locator(".gift-detail")).toBeVisible();
      await page.goBack();
      await expect(search).toHaveValue("Scroll test");
      await expectScroll(page, position);
      await page.goForward();
      await expect(page.locator(".gift-detail")).toBeVisible();
      await page.goForward();
      await expect(search).toHaveValue("gift 2");
    });

    test(`Buying restores Purchased and the originating gift at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      await preview(page);
      await page.goto("/buying");
      const purchased = page.getByRole("button", { name: /^Purchased \(/ });
      await purchased.click();
      const gift = page.locator(".buying-row a[data-navigation-focus]").first();
      const href = await gift.getAttribute("href");
      await gift.click();
      await expect(page.locator(".gift-detail")).toBeVisible();
      await page.goBack();
      await expect(purchased).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator(`.buying-row a[data-navigation-focus][href="${href}"]`),
      ).toBeFocused();
      await page.locator('a[href="/people"]:visible').first().click();
      await expect(
        page.getByRole("heading", { name: "Your people", exact: true }),
      ).toBeVisible();
      await page.locator('a[href="/buying"]:visible').first().click();
      await expect(
        page.getByRole("button", { name: /^Needs buying \(/ }),
      ).toHaveAttribute("aria-pressed", "true");
    });
  }

  test("full document visits do not leak another entry's filters on reload", async ({
    page,
  }) => {
    await preview(page);
    await page.goto("/buying");
    await page.getByRole("button", { name: /^Purchased \(/ }).click();
    const giftPath = await page
      .locator(".buying-row a")
      .first()
      .getAttribute("href");
    // Unlike router links, full navigations can reuse the default history key.
    await page.goto(giftPath!);
    await expect(page.locator(".gift-detail")).toBeVisible();
    await page.goto("/buying");
    const needsBuying = page.getByRole("button", { name: /^Needs buying \(/ });
    await expect(needsBuying).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(needsBuying).toHaveAttribute("aria-pressed", "true");
  });

  test("filtered history survives reload and a missing gift falls back to main", async ({
    page,
  }) => {
    const { state, list } = await longList(page);
    await page.goto(`/lists/${list.id}`);
    const search = page.getByRole("searchbox", {
      name: /Search (items|gift ideas)/,
    });
    await search.fill("Scroll test");
    const gift = page.locator(".gift-card").nth(15);
    const href = await gift.locator(".gift-title-link").getAttribute("href");
    await gift.locator(".gift-title-link").click();
    await expect(page.locator(".gift-detail")).toBeVisible();
    await page.reload();
    await expect(page.locator(".gift-detail")).toBeVisible();
    await page.goBack();
    await expect(search).toHaveValue("Scroll test");
    await expect(
      page.locator(`.gift-title-link[href="${href}"]`),
    ).toBeFocused();
    await page.goForward();
    await expect(page.locator(".gift-detail")).toBeVisible();
    state.items = state.items.filter((item) => `/gift/${item.id}` !== href);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Item not found" }),
    ).toBeVisible();
    await page.goBack();
    await expect(search).toHaveValue("Scroll test");
    await expect(page.locator(".gift-card")).toHaveCount(44);
    await expect(page.getByRole("main")).toBeFocused();
  });

  test("archived items and availability choices survive Back without session storage", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new Error("Storage blocked");
        },
      });
    });
    const { state, list } = await longList(page);
    const archived = state.items.find((item) => item.listId === list.id)!;
    archived.archived = true;
    await page.goto(`/lists/${list.id}`);
    const archivedTab = page.getByRole("button", {
      name: "Archived items",
      exact: true,
    });
    await archivedTab.click();
    await page.locator(".gift-card .gift-title-link").click();
    await expect(page.locator(".gift-detail")).toBeVisible();
    await page.goBack();
    await expect(archivedTab).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".gift-card")).toHaveCount(1);
    await page.locator('a[href="/"]:visible').last().click();
    const available = page.getByLabel("Available to give");
    await page.getByRole("button", { name: /^Sort & filter/ }).click();
    await available.check();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.locator(".gift-card .gift-title-link").first().click();
    await expect(page.locator(".gift-detail")).toBeVisible();
    await page.goBack();
    await expect(page.locator(".browse-summary")).toContainText(
      "Available to give",
    );
  });

  test("mobile bottom navigation always opens the next destination at the top", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 720 });
    await longList(page);
    await page.goto("/");
    const nav = page.locator(".mobile-nav");
    await expect(nav).toBeVisible();
    for (const name of ["People", "My lists", "Buying", "Exchanges", "Home"]) {
      // Give each real page enough content to exercise a scrolled departure,
      // including the otherwise short fixture's People and Buying pages.
      await page.locator("main").evaluate((main) => {
        main.style.minHeight = "2400px";
      });
      await scroll(page, 650);
      await nav.getByRole("link", { name, exact: true }).click();
      await expectScroll(page, 0);
      await expect(page.getByRole("main")).toBeFocused();
    }
  });

  test("settings query navigation resets and Back restores the prior section", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 720 });
    await preview(page);
    await page.goto("/settings?section=notifications");
    await expect(page.locator(".notification-settings")).toBeVisible();
    await scroll(page, 250);
    // Native selection creates a normal router entry, without a separate reset.
    await page
      .getByLabel("Settings section", { exact: true })
      .selectOption("profile");
    await expectScroll(page, 0);
    await page.goBack();
    // Selecting the top-of-page control may scroll it into view first.
    await expect(page.locator(".notification-settings")).toBeVisible();
    await expectScroll(page, 250);
  });

  for (const drafts of ["empty", "saved", "error"] as const)
    test(`reload waits for delayed content with ${drafts} drafts and leaves later manual scrolling alone`, async ({
      page,
    }) => {
      const { list, state, actor } = await longList(page);
      if (drafts === "saved")
        command(state, actor, "items.create", {
          listId: list.id,
          title: "An unpublished wish",
          publicationState: "draft",
        });
      if (drafts === "error")
        await page.route("**/api/v1/items?**", (route) =>
          route.fulfill({ status: 404, json: { error: "Unavailable" } }),
        );
      await page.goto(`/lists/${list.id}`);
      await expect(page.locator(".gift-card")).toHaveCount(46);
      await expect(
        page.getByText("Loading drafts…", { exact: true }),
      ).toHaveCount(0);
      await scroll(page, 1100);
      let release!: () => void, releaseDrafts!: () => void;
      const waiting = new Promise<void>((resolve) => {
        release = resolve;
      });
      const waitingDrafts = new Promise<void>((resolve) => {
        releaseDrafts = resolve;
      });
      await page.route("**/api/v1/world", async (route) => {
        await waiting;
        await route.fallback();
      });
      await page.route("**/api/v1/items?**", async (route) => {
        await waitingDrafts;
        await route.fallback();
      });
      try {
        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(
          page.getByRole("status", { name: "Loading Little Hint" }),
        ).toBeVisible();
        release();
        await expect(page.locator(".gift-card")).toHaveCount(46);
        await expect(
          page.getByText("Loading drafts…", { exact: true }),
        ).toBeVisible();
        releaseDrafts();
        await expect(
          page.getByText("Loading drafts…", { exact: true }),
        ).toHaveCount(0);
        if (drafts === "saved")
          await expect(
            page.getByRole("region", { name: "Saved wish-list drafts" }),
          ).toContainText("An unpublished wish");
        else if (drafts === "error")
          await expect(page.getByRole("alert")).toContainText(
            "Could not load drafts.",
          );
        await expectScroll(page, 1100);
        await page.mouse.wheel(0, 300);
        await expect
          .poll(() => page.evaluate(() => scrollY))
          .toBeGreaterThan(1100);
        const manual = await page.evaluate(() => scrollY);
        await page
          .locator("main")
          .evaluate((main) => main.append(document.createElement("p")));
        await expectScroll(page, manual);
      } finally {
        release();
        releaseDrafts();
      }
    });

  test("fragment navigation focuses its target and missing targets allow manual scrolling", async ({
    page,
  }) => {
    const { state, list, actor } = await longList(page);
    const item = world(state, actor).items.find(
      (gift) => gift.comments !== undefined,
    )!;
    for (let i = 0; i < 20; i++)
      command(state, actor, "comments.create", {
        itemId: item.id,
        ordinary: true,
        body: `Private note ${i + 1}`,
      });
    const note = world(state, actor)
      .items.find((gift) => gift.id === item.id)!
      .comments!.at(-1)!;
    await page.goto(`/gift/${item.id}#note-${note.id}`);
    await expect(page.locator(`#note-${note.id}`)).toBeFocused();
    await expect(page.locator(`#note-${note.id}`)).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await page.goto(`/lists/${list.id}#missing-target`);
    await expect(page.locator(".gift-card")).toHaveCount(46);
    await page.mouse.wheel(0, 500);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    const manual = await page.evaluate(() => scrollY);
    // A late matching element must not hijack a viewport the user has moved.
    await page.locator("main").evaluate((main) => {
      const target = document.createElement("p");
      target.id = "missing-target";
      main.append(target);
    });
    await expectScroll(page, manual);
  });

  for (const interrupt of [false, true]) {
    test(`Back to a delayed settings page ${interrupt ? "respects user scrolling" : "waits before restoring"}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 720 });
      await preview(page);
      await page.goto("/settings?section=notifications");
      await expect(page.locator(".notification-settings")).toBeVisible();
      await scroll(page, 300);
      await page.locator('.mobile-nav a[href="/people"]').click();
      await expect(page).toHaveURL(/\/people$/);
      let release!: () => void;
      const waiting = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        /\/(?:src\/client\/SettingsPage\.tsx|assets\/SettingsPage-[^/]+\.js)(?:\?.*)?$/,
        async (route) => {
          await waiting;
          await route.continue();
        },
      );
      try {
        // Reload clears loaded module state while retaining this tab's history.
        await page.reload();
        await expect(
          page.getByRole("heading", { name: "Your people", exact: true }),
        ).toBeVisible();
        await page.goBack();
        await expect(
          page.getByRole("heading", { name: "Loading page…" }),
        ).toBeVisible();
        if (interrupt) {
          await page.mouse.wheel(0, 200);
          await page.evaluate(() => new Promise(requestAnimationFrame));
        }
        release();
        await expect(page.locator(".notification-settings")).toBeVisible();
        await expectScroll(page, interrupt ? 0 : 300);
      } finally {
        release();
      }
    });
  }

  test("history works without session storage and skip links stay at main content", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new Error("Storage blocked");
        },
      });
    });
    const { list } = await longList(page);
    await page.goto(`/lists/${list.id}`);
    await expect(page.locator(".gift-card")).toHaveCount(46);
    // Real input cancels any pending initial restoration before scrolling.
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 600);
    await expectScroll(page, 600);
    await page.locator('a[href="/people"]:visible').first().click();
    await page.goBack();
    await expectScroll(page, 600);
    await page.locator(".skip-link").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    await expect(page.locator("main h1")).toBeInViewport();
  });
});

for (const browserName of ["chromium", "webkit"] as const) {
  test.describe(`phone repairs in ${browserName}`, () => {
    let browser: Browser;
    let context: BrowserContext;
    let page: Page;
    test.beforeAll(async () => {
      browser = await { chromium, webkit }[browserName].launch({
        channel: browserName === "webkit" ? "" : "chromium",
      });
    });
    test.beforeEach(async () => {
      context = await browser.newContext({
        hasTouch: true,
        serviceWorkers: "block",
        baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
      });
      // Keep the production CSP except its HTTPS upgrade: this isolated
      // fixture server deliberately uses HTTP, including in WebKit.
      await context.route("**/*", async (route) => {
        if (route.request().resourceType() !== "document")
          return route.continue();
        const response = await route.fetch();
        const headers = response.headers();
        if (headers["content-security-policy"])
          headers["content-security-policy"] = headers[
            "content-security-policy"
          ].replace(/upgrade-insecure-requests;?/g, "");
        await route.fulfill({ response, headers });
      });
      page = await context.newPage();
    });
    test.afterEach(async () => {
      await context.close();
    });
    test.afterAll(async () => {
      await browser?.close();
    });
    test("landscape form stays reachable after viewport changes and saves once", async () => {
      const { state } = await preview(page);
      await page.setViewportSize({ width: 852, height: 393 });
      await page.goto("/lists");
      await page.getByRole("button", { name: "Add item", exact: true }).click();
      const dialog = page.getByRole("dialog");
      const name = page.getByLabel("Item name", { exact: true });
      await expect(name).toHaveCSS("font-size", "16px");
      await name.fill("Landscape saved wish");
      await page.setViewportSize({ width: 852, height: 220 });
      await page.setViewportSize({ width: 852, height: 393 });
      await name.blur();
      const save = dialog.getByRole("button", {
        name: "Add to wish list",
        exact: true,
      });
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeInViewport();
      const before = await save.boundingBox();
      await save.tap();
      await expect(dialog).toHaveCount(0);
      expect(
        state.items.filter((item) => item.title === "Landscape saved wish"),
      ).toHaveLength(1);
      expect(before!.height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(() => document.documentElement.style.overflow),
      ).toBe("");
    });
    test("list titles have a readable column and every Settings section keeps its introduction", async ({}, testInfo) => {
      await preview(page);
      for (const width of [320, 393, 852, 1440]) {
        await page.setViewportSize({ width, height: 852 });
        await page.goto("/lists");
        const row = page.locator(".managed-list-row").first();
        await expect(row).toBeVisible();
        expect((await row.locator("h3").boundingBox())!.width).toBeGreaterThan(
          100,
        );
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        ).toBeLessThanOrEqual(1);
        if (width === 393)
          await page.screenshot({
            path: testInfo.outputPath("list-rows.png"),
            fullPage: true,
          });
      }
      await page.setViewportSize({ width: 393, height: 852 });
      for (const section of [
        "profile",
        "invitations",
        "groups",
        "notifications",
        "device",
        "security",
        "admin",
      ]) {
        await page.goto(`/settings?section=${section}`);
        await expect(
          page.getByText(
            "Manage your account, family groups, and preferences.",
            { exact: true },
          ),
        ).toBeVisible();
      }
    });
  });
}

for (const [width, theme] of [
  [1440, "light"],
  [393, "dark"],
  [320, "light"],
] as const) {
  test(`private idea shortcut follows the gift through Buying at ${width}px ${theme}`, async ({
    page,
  }, testInfo) => {
    const { state, actors } = await preview(page);
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.setViewportSize({ width, height: 950 });
    const recipient = state.people.find((p) => p.userId === actors[1].id)!;
    const list = state.lists.find(
      (l) => l.ownerIds.includes(recipient.id) && !l.archived,
    )!;
    await page.goto(`/lists/${list.id}`);
    await expect(page.locator(".app-footer")).toHaveCount(0);
    await expect(page.locator(".private-idea-badge")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Add gift idea", exact: true })
      .click();
    await expect(page.getByLabel("Who can see this idea?")).toHaveValue(
      "private",
    );
    await expect(page.getByRole("dialog")).toContainText(
      `Saved under Gift ideas for ${recipient.name}`,
    );
    const audience = await page
      .getByLabel("Who can see this idea?")
      .boundingBox();
    const product = await page
      .getByLabel("Product link (optional)")
      .boundingBox();
    expect(audience!.y).toBeLessThan(product!.y);
    await page
      .getByLabel("Gift idea name", { exact: true })
      .fill("Private pottery class");
    await page.screenshot({
      path: testInfo.outputPath("idea-form.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Save gift idea", exact: true })
      .click();
    const idea = state.items.find((i) => i.title === "Private pottery class")!;
    expect(idea).toMatchObject({
      visibility: "private",
      recipientIds: [recipient.id],
      groupIds: [],
    });
    expect(idea.listId).toBeUndefined();
    await expect(page).toHaveURL(new RegExp(`/gift/${idea.id}$`));
    await expect(
      page.locator(".gift-detail-info .gift-privacy-label"),
    ).toContainText("Only me");
    await page
      .getByLabel("Buying for", { exact: true })
      .selectOption("ordinary");
    await page
      .getByRole("button", { name: "Reserve gift", exact: true })
      .click();
    await page
      .getByRole("link", { name: "Manage reservation", exact: true })
      .click();
    const row = page
      .locator(".buying-row")
      .filter({ hasText: "Private pottery class" });
    await expect(row.locator(".private-idea-badge")).toHaveText("Only me");
    await expect(row).toContainText(
      "Only you can open this idea and its gift plans in Little Hint. Anyone with its link can preview its name, photo, and description.",
    );
    await page.screenshot({
      path: testInfo.outputPath("buying-private.png"),
      fullPage: true,
    });
    await row
      .getByRole("button", { name: "Mark Private pottery class as purchased" })
      .click();
    await page.getByRole("button", { name: /^Purchased/ }).click();
    await expect(row).toContainText("Purchased");
    await row.locator("summary").click();
    await row
      .getByRole("button", { name: "Update purchase", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Only you can open this idea and its gift plans in Little Hint. Anyone with its link can preview its name, photo, and description.",
    );
    await expect(page.getByRole("dialog")).not.toContainText("so others know");
    await page.keyboard.press("Escape");
    await row.getByRole("link", { name: "View Private pottery class" }).click();
    await page.getByRole("link", { name: "Back to gift ideas" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/people/${recipient.id}\\?tab=ideas$`),
    );
    await expect(
      page.getByRole("tab", { name: /^Gift ideas for/ }),
    ).toHaveAttribute("aria-selected", "true");
    const purchasedCard = page
      .locator(".gift-card")
      .filter({ hasText: idea.title });
    await expect(purchasedCard).toHaveCount(0);
    const ideaSearch = page.getByRole("searchbox", {
      name: "Search gift ideas",
    });
    await ideaSearch.fill(idea.title);
    await expect(purchasedCard.locator(".gift-privacy-label")).toHaveText(
      "Only me",
    );
    await ideaSearch.fill("");
    await expect(purchasedCard).toHaveCount(0);
    await page.getByRole("button", { name: /^Sort & filter/ }).click();
    await page.getByRole("checkbox", { name: "Available to give" }).uncheck();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(
      page
        .locator(".gift-card")
        .filter({ hasText: idea.title })
        .locator(".gift-privacy-label"),
    ).toHaveText("Only me");
    await page.reload();
    await expect(
      page.getByRole("tab", { name: /^Gift ideas for/ }),
    ).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "On their wish lists" }).click();
    await expect(page.locator(".private-idea-badge")).toHaveCount(0);
    await page.goBack();
    await expect(
      page.getByRole("tab", { name: /^Gift ideas for/ }),
    ).toHaveAttribute("aria-selected", "true");
    for (const actor of actors.slice(1))
      expect(JSON.stringify(world(state, actor))).not.toContain(idea.id);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
  });
}

test("joint-list shortcut requires an explicit recipient and respects list ownership", async ({
  page,
}) => {
  const { state, actors } = await preview(page);
  const people = actors
    .slice(1, 3)
    .map((a) => state.people.find((p) => p.userId === a.id)!);
  const list = state.lists.find(
    (l) => l.ownerIds.includes(people[0].id) && !l.archived,
  )!;
  list.ownerIds = people.map((p) => p.id);
  await page.goto(`/lists/${list.id}`);
  await page
    .getByRole("button", { name: "Add gift idea", exact: true })
    .click();
  await page
    .getByLabel("Gift idea name", { exact: true })
    .fill("Joint list idea for one person");
  await expect(
    page.getByRole("button", { name: "Save gift idea", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Who is this idea for?", exact: true })
    .fill(people[1].name);
  await page
    .getByRole("combobox", { name: "Who is this idea for?", exact: true })
    .press("Enter");
  await page
    .getByRole("button", { name: "Save gift idea", exact: true })
    .click();
  expect(
    state.items.find((i) => i.title === "Joint list idea for one person")
      ?.recipientIds,
  ).toEqual([people[1].id]);
  list.archived = true;
  await page.goto(`/lists/${list.id}`);
  await expect(
    page.getByRole("button", { name: "Add gift idea", exact: true }),
  ).toHaveCount(0);
  const own = state.lists.find(
    (l) =>
      l.ownerIds.some(
        (id) => state.people.find((p) => p.id === id)?.userId === actors[0].id,
      ) && !l.archived,
  )!;
  await page.goto(`/lists/${own.id}`);
  await expect(
    page.getByRole("button", { name: "Add gift idea", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator("main").getByRole("button", { name: "Add item", exact: true }),
  ).toBeVisible();
});

for (const [width, theme] of [
  [1440, "dark"],
  [393, "light"],
  [320, "dark"],
] as const) {
  test(`attribution lives in About and loading at ${width}px ${theme}`, async ({
    page,
  }, testInfo) => {
    await preview(page, 1);
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      theme,
    );
    await page.setViewportSize({ width, height: 900 });
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/v1/world", async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto("/settings?section=about");
    await expect(
      page.getByRole("status", { name: "Loading Little Hint" }),
    ).toBeVisible();
    await expect(page.locator(".loading-credit")).toHaveText(
      "Created by Affolder Creative",
    );
    await expect(
      page.getByRole("status", { name: "Loading Little Hint" }),
    ).not.toContainText("Affolder");
    await page.screenshot({
      path: testInfo.outputPath("loading-credit.png"),
      fullPage: true,
    });
    release();
    await expect(
      page.getByRole("heading", { name: "About Little Hint" }),
    ).toBeVisible();
    await expect(
      page.getByText("Created by Affolder Creative", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/^Version /)).toBeVisible();
    await expect(page.locator(".app-footer")).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath("settings-about.png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    if (width > 1100)
      await page
        .getByRole("link", { name: "Profile & appearance", exact: true })
        .click();
    else
      await page
        .getByLabel("Settings section", { exact: true })
        .selectOption("profile");
    await expect(
      page.getByText("Created by Affolder Creative", { exact: true }),
    ).toBeHidden();
    await page.goBack();
    await expect(
      page.getByRole("heading", { name: "About Little Hint" }),
    ).toBeVisible();
  });
}

test("failed form submissions focus the recovery message and retain edits", async ({
  page,
}) => {
  await preview(page);
  await page.goto("/people");
  await page
    .getByRole("button", { name: "Managed profile", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Casey Morgan");
  let requests = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/people", async (route) => {
    requests++;
    await pending;
    await route.fulfill({
      status: 503,
      json: { error: "Could not save the profile. Try again." },
    });
  });
  try {
    // Two submissions before React renders the disabled button must still send once.
    await dialog.locator("form").evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(dialog.locator("form")).toHaveAttribute("aria-busy", "true");
    await expect.poll(() => requests).toBe(1);
    release();
    const error = dialog.getByRole("alert");
    await expect(error).toBeFocused();
    await expect(error).toBeInViewport();
    await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue(
      "Casey Morgan",
    );
    await expect(
      dialog.getByRole("button", { name: "Create profile", exact: true }),
    ).toBeEnabled();
    expect(requests).toBe(1);
  } finally {
    release();
  }
});

test("confirmation Cancel preserves the list and returns focus to its actions", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const owner = state.people.find((person) => person.userId === actor.id)!;
  const list = command(state, actor, "lists.create", {
    name: "Cancel trash confirmation",
    ownerIds: [owner.id],
    groupIds: [],
    mode: "surprise",
  }) as List;
  const before = state.lists.length;
  await page.goto("/lists");
  const row = page.locator(".managed-list-row").filter({
    has: page.locator(`a[href="/lists/${list.id}"]`),
  });
  const actions = row.locator("summary");
  await actions.click();
  await row.getByRole("button", { name: "Move to Trash", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Move to Trash", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(actions).toBeFocused();
  await expect(row).toBeVisible();
  expect(state.lists).toHaveLength(before);
});

for (const width of [393, 1440]) {
  test(`people filter combines recipients and restores history at ${width}px`, async ({
    page,
  }) => {
    const { state, actor } = await preview(page);
    const incoming = world(state, actor).items.filter(
      (item) =>
        !item.archived &&
        !item.isRecipient &&
        item.listId &&
        (item.available ?? 0) > 0,
    );
    const first = incoming[0];
    const second = incoming.find(
      (item) => item.recipientIds[0] !== first.recipientIds[0],
    )!;
    const people = [first.recipientIds[0], second.recipientIds[0]].map((id) =>
      state.people.find((person) => person.id === id)!,
    );
    const joint = state.lists.find((list) => list.id === first.listId)!;
    joint.ownerIds = people.map((person) => person.id);
    const jointItem = state.items.find((item) => item.id === first.id)!;
    jointItem.recipientIds = people.map((person) => person.id);
    jointItem.tags = ["Filter test"];
    await page.setViewportSize({ width, height: 852 });
    await page.goto("/");
    const browse = page.getByRole("button", { name: /^Sort & filter/ });
    const search = page.getByRole("searchbox", {
      name: "Search items and gift ideas",
    });
    const eligible = world(state, actor).items.filter(
      (item) => !item.archived && !item.isRecipient,
    );
    await browse.click();
    const picker = page.locator(".people-filter");
    await page
      .getByRole("combobox", { name: "People", exact: true })
      .fill(people[1].name);
    await page
      .getByRole("option", { name: new RegExp(people[1].name) })
      .click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator(".gift-card")).toHaveCount(
      eligible.filter(
        (item) =>
          item.recipientIds.includes(people[1].id) &&
          (item.available === undefined || item.available > 0),
      ).length,
    );
    await expect(
      page.locator(".gift-card").filter({ hasText: jointItem.title }),
    ).toBeVisible();
    await browse.click();
    await page
      .getByRole("combobox", { name: "People", exact: true })
      .fill(people[0].name);
    await page
      .getByRole("option", { name: new RegExp(people[0].name) })
      .click();
    await page.getByLabel("Filter by tag").selectOption("Filter test");
    await page.getByLabel("Available to give", { exact: true }).check();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const expected = eligible.filter(
      (item) =>
        item.recipientIds.some((id) => people.some((p) => p.id === id)) &&
        item.tags.includes("Filter test") &&
        (item.available ?? 0) > 0,
    );
    await expect(page.locator(".gift-card")).toHaveCount(expected.length);
    await expect(browse).toContainText("(3)");
    await search.fill(jointItem.title);
    await page.locator(".gift-card .gift-title-link").first().click();
    await page.reload();
    await page.goBack();
    await expect(search).toHaveValue(jointItem.title);
    await expect(page.locator(".browse-summary")).toContainText(people[1].name);
    await expect(page.locator(".browse-summary")).toContainText(people[0].name);
    await page
      .locator(".browse-summary")
      .getByRole("button", { name: "Clear filters" })
      .click();
    await expect(search).toHaveValue(jointItem.title);
    await expect(browse).not.toContainText("(");
    await search.fill("unmatched search");
    await expect(
      page.getByRole("heading", { name: "No matches found" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .click();
    await expect(search).toHaveValue("");
    await expect(page.locator(".gift-card")).toHaveCount(eligible.length);
    await page.goto(`/people/${people[0].id}`);
    await browse.click();
    await expect(picker).toHaveCount(0);
    await page.keyboard.press("Escape");
    const singleList = state.lists.find(
      (list) =>
        !list.archived &&
        list.ownerIds.length === 1 &&
        state.items.some((item) => item.listId === list.id),
    )!;
    await page.goto(`/lists/${singleList.id}`);
    await browse.click();
    await expect(picker).toHaveCount(0);
  });
}

test.describe("interface rhythm", () => {
  test.use({ hasTouch: true });
  for (const [width, theme] of [
    [320, "dark"],
    [393, "light"],
    [768, "light"],
    [1440, "dark"],
  ] as const) {
    test(`screens and dialogs at ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const { state, actor } = await preview(page);
      await page.addInitScript(
        (appearance) => localStorage.setItem("little-hint:theme", appearance),
        theme,
      );
      await page.setViewportSize({ width, height: 900 });
      const capture = async (name: string) => {
        await expect(page.locator("main h1").first()).toBeVisible();
        await expect(page.locator("main h1").first()).not.toHaveText(/Loading/);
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
      await capture("home");
      await expect(
        page.getByRole("searchbox", { name: "Search items and gift ideas" }),
      ).toHaveCSS("font-size", "16px");
      await page.getByRole("button", { name: /^Sort & filter/ }).click();
      await page.getByRole("combobox", { name: "People", exact: true }).click();
      await capture("filters");
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.keyboard.press("Escape");
      const gift = world(state, actor).items.find(
        (item) =>
          !item.isRecipient &&
          !item.archived &&
          item.listId &&
          (item.available ?? 0) > 0,
      )!;
      await page.goto(`/gift/${gift.id}`);
      await capture("item");
      await page.goto(`/lists/${gift.listId}`);
      await capture("list");
      await page
        .getByRole("button", { name: "Add gift idea", exact: true })
        .click();
      await capture("idea-form");
      await page.keyboard.press("Escape");
      await page.goto("/buying");
      await page.getByRole("button", { name: /^All \(/ }).click();
      await page.locator(".buying-row summary").first().click();
      await capture("buying-menu");
      const own = state.people.find((person) => person.userId === actor.id)!;
      await page.goto(`/people/${own.id}`);
      await capture("profile");
      await page
        .getByRole("button", { name: "Edit profile", exact: true })
        .click();
      await page
        .getByRole("tab", { name: "Gift preferences", exact: true })
        .click();
      await capture("profile-editor");
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.keyboard.press("Escape");
      for (const route of [
        "/people",
        "/lists",
        "/exchanges",
        "/settings?section=profile",
        "/settings?section=notifications",
      ]) {
        await page.goto(route);
        await capture(route.replace(/[^a-z]+/g, "-"));
      }
    });
  }
});

for (const engine of ["chromium", "webkit"] as const) {
  test(`private import drafts survive closing and protect edits in ${engine}`, async ({
    page: defaultPage,
  }, testInfo) => {
    const browser =
      engine === "webkit"
        ? await webkit.launch({
            executablePath: webkit.executablePath(),
            channel: "",
          })
        : undefined;
    const page = browser
      ? await browser.newPage({
          baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
          viewport: { width: 393, height: 852 },
          // Keep this mocked API flow from going through the production worker.
          serviceWorkers: "block",
        })
      : defaultPage;
    if (browser)
      await page.route("**/*", async (route) => {
        if (route.request().resourceType() !== "document")
          return route.continue();
        const response = await route.fetch();
        const headers = response.headers();
        if (headers["content-security-policy"])
          headers["content-security-policy"] = headers[
            "content-security-policy"
          ].replace(/upgrade-insecure-requests;?/g, "");
        await route.fulfill({ response, headers });
      });
    try {
      await page.setViewportSize({
        width: engine === "webkit" ? 393 : 1440,
        height: 900,
      });
      const { state, actor } = await preview(page);
      const list = world(state, actor).lists.find(
        (l) => l.canEdit && !l.archived && !l.groupEventId,
      )!;
      await page.goto(`/lists/${list.id}`);
      await page.locator(".list-heading .entry-actions > summary").click();
      await page
        .getByRole("button", { name: "Edit list", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("button", { name: "Close dialog" }).click();

      await page
        .getByRole("main")
        .getByRole("button", { name: "Add item", exact: true })
        .click();
      await page
        .getByLabel("Product link (optional)")
        .fill("https://amazon.com/dp/B012345678");
      await page
        .getByRole("button", { name: "Get details", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Save for later" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Save draft", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Add to wish list", exact: true }),
      ).toBeDisabled();
      await page
        .getByLabel("Item name", { exact: true })
        .fill("My chosen headphones");
      await page.getByText("More details", { exact: true }).click();
      await page
        .getByRole("checkbox", { name: "Archive this item", exact: true })
        .check();
      await page.getByRole("button", { name: "Close dialog" }).click();
      await expect(page.getByRole("dialog")).not.toBeVisible();
      expect(state.imports[0].draft?.fields.title).toBe("My chosen headphones");
      expect(state.imports[0].draft?.archived).toBe(true);
      expect(state.items.some((i) => i.title === "My chosen headphones")).toBe(
        false,
      );
      state.imports[0].status = "complete";
      state.imports[0].result = { title: "Shop title", priceCents: 2500 };
      await page.reload();
      await page.getByRole("button", { name: "Review and add" }).click();
      await expect(
        page.locator("details.optional-fields summary"),
      ).toContainText("Will save to archive");
      await page.getByText("More details", { exact: true }).click();
      await expect(
        page.getByRole("checkbox", { name: "Archive this item", exact: true }),
      ).toBeChecked();
      await expect(page.getByLabel("Item name", { exact: true })).toHaveValue(
        "My chosen headphones",
      );
      await expect(
        page.getByRole("button", { name: "Save draft", exact: true }),
      ).toBeEnabled();
      await page.screenshot({
        path: testInfo.outputPath(`draft-${engine}.png`),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Add to wish list", exact: true })
        .click();
      await expect(page.getByRole("dialog")).not.toBeVisible();
      expect(state.imports[0].draft?.state).toBe("published");
      expect(
        state.items.find((i) => i.title === "My chosen headphones")?.archived,
      ).toBe(true);
      expect(
        state.items.filter((i) => i.title === "My chosen headphones"),
      ).toHaveLength(1);
    } finally {
      await browser?.close();
    }
  });
}

for (const width of [320, 393, 768, 1440]) {
  test(`item editor keeps actions visible and respects disclosure at ${width}px`, async ({
    page,
  }, info) => {
    const { state } = await preview(page);
    await page.setViewportSize({ width, height: 740 });
    await page.addInitScript(
      (theme) => localStorage.setItem("little-hint:theme", theme),
      width === 320 || width === 1440 ? "dark" : "light",
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Add item", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const submit = dialog.getByRole("button", {
      name: "Add to wish list",
      exact: true,
    });
    const details = dialog.locator("details.optional-fields");
    await expect(submit).toBeInViewport();
    await dialog
      .getByLabel("Product link (optional)")
      .fill("https://amazon.com/dp/B012345678");
    await dialog
      .getByRole("button", { name: "Get details", exact: true })
      .click();
    await expect(
      dialog.getByRole("button", { name: "Close dialog", exact: true }),
    ).toBeVisible();
    await dialog.getByLabel("Item name", { exact: true }).fill("My own title");
    state.imports[0].status = "complete";
    state.imports[0].result = {
      title: "Shop title",
      priceCents: 3500,
      source: "amazon.com",
      description: "Shop note",
    };
    await expect(
      dialog.getByText("Details found. Check them before saving."),
    ).toBeVisible();
    await expect(details).not.toHaveAttribute("open");
    await expect(dialog.getByLabel("Item name", { exact: true })).toHaveValue(
      "My own title",
    );
    await dialog.getByText("More details", { exact: true }).click();
    await expect(submit).toBeInViewport();
    await dialog
      .getByRole("button", { name: "Set a custom price or range" })
      .click();
    await dialog.getByLabel("Price in USD", { exact: true }).fill("42");
    await dialog.getByText("More details", { exact: true }).click();
    await expect(details).not.toHaveAttribute("open");
    await expect(dialog.locator(".gift-import-preview")).toContainText("$42");
    await page.screenshot({
      path: info.outputPath(`item-editor-${width}.png`),
      fullPage: true,
    });
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    await dialog.getByText("More details", { exact: true }).click();
    await dialog.getByLabel("Quantity wanted").fill("0");
    await dialog.getByText("More details", { exact: true }).click();
    await submit.click();
    await expect(details).toHaveAttribute("open");
    await expect(dialog.getByLabel("Quantity wanted")).toBeFocused();
    await expect(submit).toBeInViewport();
    await dialog.getByLabel("Quantity wanted").fill("2");
    await dialog
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    expect(state.imports[0].draft?.fields.title).toBe("My own title");
    expect(state.imports[0].draft?.fields.quantity).toBe(2);
  });
}

test("item editor keeps failed lookup and draft-save recovery separate", async ({
  page,
}) => {
  const { state } = await preview(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Product link (optional)")
    .fill("https://amazon.com/dp/B012345678");
  await dialog
    .getByRole("button", { name: "Get details", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Close dialog", exact: true }),
  ).toBeVisible();
  state.imports[0].status = "failed";
  state.imports[0].error =
    "This shop could not be reached. Enter details or try again.";
  await expect(dialog.locator(".gift-lookup")).toContainText(
    "This shop could not be reached.",
  );
  await page.route("**/api/v1/imports/update", (route) =>
    route.fulfill({ status: 503, json: { error: "Temporarily unavailable" } }),
  );
  await dialog.getByLabel("Item name", { exact: true }).fill("Keep my item");
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".draft-save-region")).toContainText(
    "Your changes are still here. Try again.",
  );
  await expect(dialog.getByLabel("Item name", { exact: true })).toHaveValue(
    "Keep my item",
  );
  await expect(
    dialog.getByText("Private draft saved", { exact: true }),
  ).toHaveCount(0);
  await page.unroute("**/api/v1/imports/update");
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(state.imports[0].draft?.fields.title).toBe("Keep my item");
});

for (const width of [390, 1440]) {
  test(`recipient headers and note actions at ${width}px`, async ({
    page,
  }, info) => {
    const { state, actor } = await preview(page, 1);
    await page.setViewportSize({ width, height: 1000 });
    const recipient = state.people.find(
      (p) => p.userId !== actor.id && p.userId,
    )!;
    const group = state.groups.find((g) => g.memberIds.includes(actor.id))!;
    const leader = state.people.find((p) => p.userId === group.ownerId)!;
    const event = command(
      state,
      { id: leader.userId!, name: leader.name, email: "fixture@example.test" },
      "group-events.create",
      {
        name: "Winter gathering",
        description: "Bring your favorite gift ideas.",
        groupId: group.id,
        participantIds: [recipient.id],
        mode: "surprise",
      },
    ) as any;
    const list = state.lists.find((l) => l.groupEventId === event.id)!;
    await page.goto(`/lists/${list.id}`);
    await expect(
      page.getByRole("heading", {
        name: `${recipient.name}’s wish list`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Bring your favorite gift ideas.", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".event-list-context h2 svg")).toHaveCount(0);
    await expect(page.locator(".event-list-context .event-date")).toHaveCount(
      0,
    );
    const ideas = await page.locator(".list-gift-ideas").boundingBox();
    const results = await page.locator(".collection-results").boundingBox();
    expect(ideas!.y).toBeLessThan(results!.y);
    await expect(
      page.getByRole("heading", { name: "Wishes & gift ideas", exact: true }),
    ).toBeVisible();
    if (width === 1440) {
      const follow = await page
        .getByRole("button", { name: "Follow wish list", exact: true })
        .boundingBox();
      const title = await page.locator("h1").boundingBox();
      expect(Math.abs(follow!.y - title!.y)).toBeLessThan(20);
      const privacy = await page
        .locator(".list-privacy .privacy-trigger")
        .boundingBox();
      const manage = await page.locator(".event-wish-manage").boundingBox();
      expect(Math.abs(privacy!.y - manage!.y)).toBeLessThan(10);
    }
    const heading = await page.locator("h1").boundingBox();
    await page.locator(".list-privacy .privacy-trigger").click();
    expect((await page.locator("h1").boundingBox())!.y).toBe(heading!.y);
    await page.screenshot({
      path: info.outputPath(`recipient-${width}.png`),
      fullPage: true,
    });
    const item = world(state, actor).items.find(
      (i) => i.comments && !i.archived,
    )!;
    command(state, actor, "comments.create", {
      itemId: item.id,
      ordinary: true,
      body: "Original helpful note",
    });
    const note = state.comments.at(-1)!;
    await page.goto(`/gift/${item.id}`);
    const row = page.locator(`#note-${note.id}`);
    await row.locator("summary").click();
    await row.getByRole("button", { name: "Edit note" }).click();
    await row.getByLabel("Your note").fill("Updated helpful note");
    await row.getByRole("button", { name: "Save changes" }).click();
    await expect(row).toContainText("Updated helpful note");
    await expect(row).toContainText("Edited");
    await page.screenshot({
      path: info.outputPath(`notes-${width}.png`),
      fullPage: true,
    });
    await row.locator("summary").click();
    await row.getByRole("button", { name: "Delete note" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete note" })
      .click();
    await expect(row).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
}

test("gift idea draft restores recipient, audience and manual fields", async ({
  page,
}) => {
  const { state, actor } = await preview(page, 1);
  const person = world(state, actor).people.find(
    (p) => p.userId && p.userId !== actor.id && !p.guardians.includes(actor.id),
  )!;
  await page.goto(`/people/${person.id}?tab=ideas`);
  await page
    .getByRole("button", { name: "Add gift idea", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Product link (optional)", { exact: true })
    .fill("https://example.com/draft-gift");
  await dialog.getByRole("button", { name: "Get details" }).click();
  await dialog
    .getByLabel("Gift idea name", { exact: true })
    .fill("My manual name");
  await dialog.getByRole("button", { name: "Save for later" }).click();
  await expect(dialog).toHaveCount(0);
  const job = state.imports.find((j) => j.draft?.kind === "idea")!;
  expect(job.draft?.recipientId).toBe(person.id);
  job.status = "complete";
  job.result = { title: "Shop title", priceCents: 2599 };
  await page.reload();
  await page.getByRole("button", { name: "Review and add" }).click();
  await expect(
    dialog.getByLabel("Gift idea name", { exact: true }),
  ).toHaveValue("My manual name");
  await expect(
    dialog.getByRole("button", { name: `Remove ${person.name}`, exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Save gift idea", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  expect(state.items.find((i) => i.title === "My manual name")).toMatchObject({
    recipientIds: [person.id],
    visibility: "private",
    priceCents: 2599,
  });
});

test("event management actions open from the keyboard menu", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const group = state.groups.find((g) => g.ownerId === actor.id)!;
  const person = state.people.find((p) => p.userId === actor.id)!;
  const event = command(state, actor, "group-events.create", {
    name: "Menu test event",
    groupId: group.id,
    participantIds: [person.id],
    mode: "surprise",
  }) as any;
  await page.goto(`/events/${event.id}`);
  const menu = page.getByLabel("Event actions for Menu test event", {
    exact: true,
  });
  await expect(
    page.getByRole("button", { name: "Edit event", exact: true }),
  ).not.toBeVisible();
  await menu.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Edit event", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

for (const width of [390, 1440]) {
  test(`owner event header and button states at ${width}px`, async ({
    page,
  }, info) => {
    const { state, actor } = await preview(page);
    await page.setViewportSize({ width, height: 900 });
    const list = world(state, actor).lists.find(
      (l) => l.groupEventId && l.canEdit,
    )!;
    await page.goto(`/lists/${list.id}`);
    await expect(
      page.getByRole("heading", { name: "Your wish list", exact: true }),
    ).toBeVisible();
    const add = page
      .locator(".event-wish-heading")
      .getByRole("button", { name: "Add item", exact: true });
    if (width === 1440) {
      const title = await page.locator("h1").boundingBox();
      expect(Math.abs((await add.boundingBox())!.y - title!.y)).toBeLessThan(
        20,
      );
    }
    await expect(page.locator(".list-gift-ideas")).toHaveCount(0);
    await page.screenshot({
      path: info.outputPath(`owner-event-${width}.png`),
      fullPage: true,
    });
    await page.goto("/lists");
    const own = page
      .getByRole("link", { name: "Your wish list", exact: true })
      .first();
    await own.hover();
    expect(
      await own.evaluate((e) => getComputedStyle(e).textDecorationLine),
    ).toBe("none");
    await own.focus();
    expect(
      await own.evaluate((e) => getComputedStyle(e).textDecorationLine),
    ).toBe("none");
  });
}

for (const width of [320, 768, 1440]) {
  test(`event lists stay connected to compact event rows at ${width}px`, async ({
    page,
  }, info) => {
    const { state, actor } = await preview(page);
    await page.setViewportSize({ width, height: 1000 });
    const person = state.people.find((p) => p.userId === actor.id)!;
    const event = state.groupEvents.find((e) =>
      e.participantIds.includes(person.id),
    )!;
    event.description =
      "Calling all Morgans! Fill out your wish list and give your fellow elves some ideas.";
    event.revealAfter = "2099-12-26";
    event.archiveAfter = "2099-12-31";
    event.spendingGuidelineCents = 5000;
    const own = state.lists.find(
      (l) => l.groupEventId === event.id && l.ownerIds.includes(person.id),
    )!;
    state.groupEvents = [event];
    state.lists = state.lists.filter((l) => l.groupEventId === event.id);
    await page.goto("/lists");
    const row = page.locator(".event-entry");
    const wishList = row.getByRole("link", {
      name: "Your wish list",
      exact: true,
    });
    const menu = row.getByLabel(`Event actions for ${event.name}`, {
      exact: true,
    });
    await expect(wishList).toHaveAttribute("href", `/lists/${own.id}`);
    const otherLists = world(state, actor).lists.filter(
      (l) =>
        l.groupEventId === event.id &&
        l.canEdit &&
        !l.ownerIds.includes(person.id),
    );
    const otherMenu = row.getByLabel(`Event actions for ${event.name}`, {
      exact: true,
    });
    if (otherLists.length) {
      for (const list of otherLists)
        await expect(
          row.locator(`a[href="/lists/${list.id}"]`),
        ).not.toBeVisible();
      await otherMenu.focus();
      await page.keyboard.press("Enter");
      await row
        .getByRole("button", { name: "Other wish lists", exact: true })
        .click();
      const picker = page.getByRole("dialog", {
        name: "Other wish lists",
        exact: true,
      });
      for (const list of otherLists)
        await expect(
          picker.locator(`a[href="/lists/${list.id}"]`),
        ).toBeVisible();
      await picker
        .getByLabel("Search wish lists")
        .fill("no matching wish list");
      await expect(picker).toContainText("No wish lists match your search.");
      await picker.getByLabel("Search wish lists").fill("");
      await picker.screenshot({ path: info.outputPath("picker.png") });
      const originalTheme = await page.evaluate(
        () => document.documentElement.dataset.theme,
      );
      await page.evaluate(() => {
        document.documentElement.dataset.theme = "dark";
      });
      await picker.screenshot({ path: info.outputPath("picker-dark.png") });
      await page.evaluate((theme) => {
        if (theme) document.documentElement.dataset.theme = theme;
        else delete document.documentElement.dataset.theme;
      }, originalTheme);
      await page.screenshot({
        path: info.outputPath("other-wish-lists.png"),
        fullPage: true,
      });
      await page.keyboard.press("Escape");
      await expect(otherMenu).toBeFocused();
    } else await expect(otherMenu).toHaveCount(1);

    await expect(
      page.getByRole("heading", { name: "Other wish lists" }),
    ).toBeVisible();
    await expect(
      page.getByText(/Your event wish lists are above/),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "A list for any occasion" }),
    ).toHaveCount(0);
    await expect(
      row.getByRole("link", { name: "Manage event", exact: true }),
    ).toHaveCount(0);
    const eventTitle = row.getByRole("link", {
      name: event.name,
      exact: true,
    });
    const eventCalendar = row.getByRole("link", {
      name: `Open ${event.name}`,
      exact: true,
    });
    await expect(eventTitle).toHaveAttribute("href", `/events/${event.id}`);
    await expect(eventCalendar).toHaveAttribute("href", `/events/${event.id}`);
    if (width === 1440) {
      const heading = (await row
        .locator(".event-entry-heading")
        .boundingBox())!;
      const actions = (await row
        .locator(".event-entry-actions")
        .boundingBox())!;
      expect(
        Math.abs(
          heading.y + heading.height / 2 - actions.y - actions.height / 2,
        ),
      ).toBeLessThan(2);
      expect(actions.x).toBeGreaterThan(heading.x + heading.width);
    }
    await page.screenshot({
      path: info.outputPath(`event-index-${width}.png`),
      fullPage: true,
    });
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(
      row.getByRole("link", { name: "Manage event", exact: true }),
    ).toHaveCount(0);
    await expect(
      row.getByRole("button", { name: "Edit event", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await (width === 320 ? eventCalendar : eventTitle).click();
    await expect(page).toHaveURL(new RegExp(`/events/${event.id}$`));
    await expect(page.getByText("After December 31, 2099")).toBeVisible();
    const panel = page.getByRole("dialog", { name: "Gift privacy" });
    await expect(panel).not.toBeVisible();
    const participants = page.getByRole("heading", {
      name: "Participants",
      exact: true,
    });
    const before = await participants.boundingBox();
    await page.locator(".privacy-trigger").click();
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Dec 27, 2099");
    expect(await participants.boundingBox()).toEqual(before);
    expect(
      (await new AxeBuilder({ page }).include("main").analyze()).violations,
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`event-privacy-${width}.png`),
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    for (const theme of ["light", "dark"]) {
      await page.evaluate(
        (theme) => (document.documentElement.dataset.theme = theme),
        theme,
      );
      await page.screenshot({
        path: info.outputPath(`event-overview-${width}-${theme}.png`),
        fullPage: true,
      });
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
}

for (const width of [320, 393, 1440]) {
  for (const theme of ["light", "dark"]) {
    test(`gifting refinements polish ${width} ${theme}`, async ({
      page,
    }, testInfo) => {
      const { state, actor } = await preview(page, 1);
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (value) => localStorage.setItem("little-hint:theme", value),
        theme,
      );
      const reservation = state.reservations.find(
        (r) => r.buyerId === actor.id && !r.exchangeId && r.quantity > 0,
      )!;
      const gift = state.items.find((i) => i.id === reservation.itemId)!;
      await page.goto("/buying");
      const row = page.locator(".buying-row").filter({ hasText: gift.title });
      await expect(
        row.getByText(/Listed price|Price not listed/),
      ).toBeVisible();
      await row.locator("summary").click();
      await row
        .getByRole("button", { name: /Share the cost|Edit contribution goal/ })
        .click();
      await page
        .getByLabel("Total gift cost in USD", { exact: true })
        .fill("100");
      await page
        .getByLabel("Your contribution in USD", { exact: true })
        .fill("25");
      await expect(page.getByRole("dialog")).toContainText(
        "Goal from others: $75",
      );
      await expect(page.getByRole("dialog")).toContainText(
        "Still needs contributors:",
      );
      await page.screenshot({
        path: testInfo.outputPath("shared-cost.png"),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Save contribution goal", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(reservation.poolTotalCents).toBe(10000);
      expect(reservation.poolOwnContributionCents).toBe(2500);
      expect(reservation.poolTargetCents).toBe(7500);
      await page.goto("/settings?section=profile");
      await expect(
        page.getByRole("heading", {
          name: "Profile & appearance",
          exact: true,
        }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("profile.png"),
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });
  }
}

test("touch reordering follows the finger and commits on release", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const list = state.lists.find((l) => l.name === "Alex's wishes")!;
  command(state, actor, "items.create", {
    listId: list.id,
    title: "Touch second wish",
  });
  await page.setViewportSize({ width: 393, height: 850 });
  await page.goto(`/lists/${list.id}`);
  await page.getByRole("button", { name: /^Sort & filter/ }).click();
  await page
    .getByRole("button", { name: "Reorder items", exact: true })
    .click();
  const rows = page.locator(".reorder-list > li");
  const original = await rows
    .locator("span:not(.drag-handle)")
    .allTextContents();
  const handle = (await rows.last().locator(".drag-handle").boundingBox())!;
  const first = (await rows.first().boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x, y: y - 10 }],
  });
  await expect(page.locator(".reorder-preview")).toBeVisible();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x, y: first.y + 5 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(rows.locator("span:not(.drag-handle)")).toHaveText(
    [...original].reverse(),
  );
  await page.getByRole("button", { name: "Save order", exact: true }).click();
  await expect(page.locator(".gift-card .gift-title").first()).toHaveText(
    "Touch second wish",
  );
});

test("event dates, linked calendar icons and archive guidance retain their context", async ({
  page,
}, testInfo) => {
  const { state, actor } = await preview(page);
  const person = state.people.find((p) => p.userId === actor.id)!;
  const group = state.groups.find((g) => g.ownerId === actor.id)!;
  const year = new Date().getUTCFullYear() + 1;
  const result = command(state, actor, "group-events.create", {
    groupId: group.id,
    name: "Dated celebration",
    participantIds: [person.id],
    mode: "surprise",
    eventDate: `${year}-12-25`,
    revealAfter: `${year}-12-26`,
    timeZone: "America/Indianapolis",
  }) as { id: string };
  const list = state.lists.find((l) => l.groupEventId === result.id)!;
  const created = command(state, actor, "items.create", {
    listId: list.id,
    title: "Archived idea",
  }) as { id: string };
  const item = state.items.find((i) => i.id === created.id)!;
  command(state, actor, "items.archive", {
    id: item.id,
    revision: item.revision,
    archived: true,
  });
  await page.setViewportSize({ width: 393, height: 900 });
  await page.goto("/lists");
  await page
    .getByRole("link", { name: "Open Dated celebration", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/events/${result.id}`));
  await expect(
    page.getByText(`December 25, ${year}`, { exact: true }),
  ).toBeVisible();
  await page.goto(`/lists/${list.id}`);
  await expect(
    page.getByText(`December 25, ${year}`, { exact: true }),
  ).toBeVisible();
  await page.locator(".privacy-trigger").click();
  await expect(
    page.getByRole("dialog", { name: "Gift privacy" }),
  ).toContainText(
    "The summary will show purchased gifts and recorded buyer and contributor names.",
  );
  await page.getByRole("button", { name: "Close privacy details" }).click();
  await page
    .getByRole("button", { name: "Archived items", exact: true })
    .click();
  await page
    .locator(".notice")
    .getByRole("button", { name: "Active items", exact: true })
    .click();
  await expect(
    page
      .locator('[aria-label="Item status"]')
      .getByRole("button", { name: "Active items", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({
    path: testInfo.outputPath("event-list.png"),
    fullPage: true,
  });
});

test("discussion audience changes preserve drafts and require review", async ({
  page,
}) => {
  const { state, actor, actors } = await preview(page, 1);
  const people = actors.map((a) =>
    state.people.find((p) => p.userId === a.id)!,
  );
  const family = state.groups.find((g) => g.name === "Morgan family")!;
  const created = command(state, actor, "items.create", {
    title: "Audience review gift",
    recipientIds: [people[0].id],
    groupIds: [family.id],
    visibility: "hidden",
  }) as { id: string };
  const item = state.items.find((i) => i.id === created.id)!;
  await page.goto(`/gift/${item.id}`);
  await expect(
    page.getByRole("heading", { name: "Discussion", exact: true }),
  ).toBeVisible();
  const context = page.getByLabel("Buying for", { exact: true });
  if (await context.count()) await context.selectOption("ordinary");
  await expect(page.locator(".discussion form")).toContainText(
    "Recipients can’t see it.",
  );
  await page
    .getByLabel("Your note", { exact: true })
    .fill("My carefully preserved draft");
  command(state, actor, "items.update", { ...item, visibility: "visible" });
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(page.getByLabel("Your note", { exact: true })).toHaveValue(
    "My carefully preserved draft",
  );
  await expect(page.locator(".discussion form")).toContainText(
    "including recipients",
  );
  await expect(
    page.getByRole("button", { name: "Add note", exact: true }),
  ).toBeDisabled();
  expect(state.comments.filter((c) => c.itemId === item.id)).toHaveLength(0);
  await page
    .getByRole("button", { name: "I’ve reviewed the audience" })
    .click();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(page.getByLabel("Your note", { exact: true })).toHaveValue("");
  expect(
    world(state, actors[0]).items.find((i) => i.id === item.id)?.comments?.[0]
      .body,
  ).toBe("My carefully preserved draft");
});

test("recipient discussion shows shared notes and protects earlier surprise history", async ({
  page,
}) => {
  const { state, actors } = await preview(page, 0);
  const people = actors.map((a) =>
    state.people.find((p) => p.userId === a.id)!,
  );
  const family = state.groups.find((g) => g.name === "Morgan family")!;
  people[1].guardians = [actors[0].id];
  const created = command(state, actors[1], "items.create", {
    title: "Shared discussion gift",
    recipientIds: [people[0].id],
    groupIds: [family.id],
    visibility: "hidden",
  }) as { id: string };
  const item = state.items.find((i) => i.id === created.id)!;
  command(state, actors[1], "comments.create", {
    itemId: item.id,
    ordinary: true,
    body: "Secret purchase plan",
  });
  command(state, actors[1], "items.update", { ...item, visibility: "visible" });
  command(state, actors[1], "comments.create", {
    itemId: item.id,
    ordinary: true,
    body: "Which color do you prefer?",
  });
  await page.goto(`/gift/${item.id}`);
  await expect(
    page.getByRole("heading", { name: "Discussion", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Which color do you prefer?", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Secret purchase plan", { exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Your note", { exact: true }).fill("Blue please");
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(
    page.locator(".comment").getByText("Blue please", { exact: true }),
  ).toBeVisible();
});

test("people directory searches, jumps, and restores profile navigation", async ({
  page,
}, testInfo) => {
  const { state, actor } = await preview(page);
  const base = state.people[0];
  for (let index = 0; index < 500; index++)
    state.people.push({
      ...base,
      id: crypto.randomUUID(),
      userId: undefined,
      guardians: [actor.id],
      name: `${String.fromCharCode(65 + (index % 26))} Person ${index}`,
    });
  state.people.push({
    ...base,
    id: crypto.randomUUID(),
    userId: undefined,
    guardians: [actor.id],
    name: "Émilie Morgan",
  });
  await page.goto("/people");
  await expect(
    page.getByText("Inviting and managing people", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Invite someone to Little Hint", { exact: true }),
  ).not.toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search people" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const alphabet = page.getByRole("navigation", { name: "People by letter" });
  await expect(alphabet).toBeVisible();
  await expect(alphabet.getByRole("button")).toHaveCount(27);
  const letters = await alphabet.getByRole("button").all();
  const firstLetter = (await letters[0].boundingBox())!;
  const lastLetter = (await letters[26].boundingBox())!;
  expect(firstLetter.y).toBe(lastLetter.y);
  expect(firstLetter.y).toBeGreaterThanOrEqual(
    (await search.boundingBox())!.y + (await search.boundingBox())!.height,
  );
  await page.screenshot({
    path: testInfo.outputPath("directory-desktop-alphabet.png"),
  });
  await search.fill("  MOR émili  ");
  await expect(alphabet).toHaveCount(0);
  await expect(page.locator(".people-directory .person-row")).toHaveCount(1);
  await expect(page.locator(".person-row :is(h2, h3)")).toHaveText(
    "Émilie Morgan",
  );
  await page.locator(".person-row").click();
  await page.goBack();
  await expect(search).toHaveValue("  MOR émili  ");
  await search.fill("no such person");
  await expect(
    page.getByRole("heading", { name: "No people found" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Clear search", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Jump to letter", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Jump to M", exact: true })
    .click();
  await expect(page.locator("#directory-M")).toBeInViewport();
  await expect(page.locator("#directory-M")).toBeFocused();
  for (const [width, theme] of [
    [1440, "light"],
    [768, "dark"],
    [390, "light"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(
      (theme) => (document.documentElement.dataset.theme = theme),
      theme,
    );
    await search.fill("person 12");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath(`directory-${width}-${theme}.png`),
      fullPage: true,
    });
  }
});

test("profile hides self follow and labels preferences and sorted list types", async ({
  page,
}) => {
  const { state, actor, actors } = await preview(page);
  const person = state.people.find((p) => p.userId === actor.id)!;
  command(state, actor, "follows.update", {
    target: "person",
    targetId: person.id,
    following: true,
  });
  command(state, actor, "lists.create", {
    name: "Aardvark wishes",
    ownerIds: [person.id],
    groupIds: [],
    mode: "surprise",
  });
  await page.goto(`/people/${person.id}`);
  await expect(
    page.getByRole("button", { name: /^(Follow person|Following)$/ }),
  ).toHaveCount(0);
  state.giftPreferences = state.giftPreferences.filter(
    (p) => p.personId !== person.id,
  );
  const preference = {
    ...newPreference(person.id),
    likes: "Music",
    avoid: "Clutter",
    setup: "done" as const,
  };
  state.giftPreferences.push(preference);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Likes", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Things to avoid", exact: true }),
  ).toBeVisible();
  preference.avoid = "";
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Things to avoid", exact: true }),
  ).toHaveCount(0);
  const links = page.locator(".person-list-link");
  await expect(links.first()).toContainText("Aardvark wishes");
  await expect(links.first().locator(".list-symbol")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  const other = state.people.find((p) => p.userId === actors[1].id)!;
  await page.goto(`/people/${other.id}`);
  await page
    .getByLabel(`More actions for ${other.name}`, { exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Follow person", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Follow person", exact: true })
    .click();
  await page
    .getByLabel(`More actions for ${other.name}`, { exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Following", exact: true }),
  ).toBeVisible();
});

test("people letter rail supports dragging and short-screen fallback", async ({
  page,
}, testInfo) => {
  const { state, actor } = await preview(page);
  const base = state.people[0];
  for (const letter of ["A", "C", "K", "M", "Z"])
    for (let i = 0; i < 12; i++)
      state.people.push({
        ...base,
        id: crypto.randomUUID(),
        userId: undefined,
        guardians: [actor.id],
        name: `${letter} Sample ${i}`,
      });
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.goto("/people");
  await page
    .getByRole("button", { name: "Jump to letter", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Jump to K", exact: true })
    .click();
  const rail = page.locator(".directory-rail");
  await expect(rail).toBeVisible();
  const bounds = (await rail.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 5);
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + (bounds.height * 25.5) / 27,
  );
  await page.mouse.up();
  await expect(page.locator("#directory-Z")).toBeInViewport();
  await expect(rail.locator(".active")).toHaveText("Z");
  const searchBox = await page
    .getByRole("searchbox", { name: "Search people" })
    .boundingBox();
  const topbar = await page.locator(".topbar").boundingBox();
  expect(searchBox!.y).toBeGreaterThanOrEqual(topbar!.y + topbar!.height);
  await page.screenshot({
    path: testInfo.outputPath("directory-rail-mobile.png"),
  });
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations).toEqual([]);
  await page.setViewportSize({ width: 320, height: 500 });
  await expect(rail).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Jump to letter", exact: true }),
  ).toBeVisible();
});

for (const width of [390, 1280]) {
  for (const idea of [false, true]) {
    test(`archive on creation stays accessible for ${idea ? "idea" : "item"} at ${width}px`, async ({
      page,
    }, testInfo) => {
      const { state, actor } = await preview(page);
      await page.setViewportSize({ width, height: 850 });
      const list = world(state, actor).lists.find(
        (l) => l.canEdit && !l.archived && !l.groupEventId,
      )!;
      const recipient = world(state, actor).people.find(
        (p) => p.userId !== actor.id,
      )!;
      await page.goto(idea ? `/people/${recipient.id}` : `/lists/${list.id}`);
      await page
        .locator("#main")
        .getByRole("button", {
          name: idea ? "Add gift idea" : "Add item",
          exact: true,
        })
        .click();
      const dialog = page.getByRole("dialog");
      const checkbox = dialog.getByRole("checkbox", {
        name: idea ? "Archive this gift idea" : "Archive this item",
        exact: true,
      });
      const details = dialog.locator("details.optional-fields");
      const summary = details.locator("summary");
      await expect(details).not.toHaveAttribute("open");
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(checkbox).not.toBeChecked();
      await dialog
        .getByLabel(idea ? "Gift idea name" : "Item name", { exact: true })
        .fill("Archived coffee grinder");
      await checkbox.focus();
      await page.keyboard.press("Space");
      await expect(checkbox).toBeChecked();
      await summary.click();
      await expect(summary).toContainText("Will save to archive");
      await summary.click();
      await checkbox.uncheck();
      await expect(summary).not.toContainText("Will save to archive");
      await checkbox.check();
      await checkbox.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: testInfo.outputPath(
          `archive-expanded-${idea ? "idea" : "item"}-${width}.png`,
        ),
        fullPage: true,
      });
      await summary.click();
      for (const theme of ["light", "dark"]) {
        await page.evaluate(
          (theme) => (document.documentElement.dataset.theme = theme),
          theme,
        );
        await page.screenshot({
          path: testInfo.outputPath(
            `archive-${idea ? "idea" : "item"}-${width}-${theme}.png`,
          ),
          fullPage: true,
        });
      }
      await dialog
        .getByRole("button", {
          name: idea ? "Save gift idea" : "Add to wish list",
          exact: true,
        })
        .click();
      await expect(dialog).not.toBeVisible();
      const saved = state.items.find(
        (i) => i.title === "Archived coffee grinder",
      )!;
      expect(saved.archived).toBe(true);
      expect(saved.archivedAt).toBeTruthy();
      await expect(
        page.getByText(
          idea
            ? "Gift idea saved to Archived items."
            : "Item saved to Archived items.",
          { exact: true },
        ),
      ).toBeVisible();
    });
  }
}

async function sizedDirectory(page: Page, initialCount: number) {
  const { state, actor } = await preview(page, 0, true);
  const base = state.people[0];
  for (let index = 1; index < 20; index++)
    state.people.push({
      ...base,
      id: crypto.randomUUID(),
      userId: undefined,
      guardians: [actor.id],
      name: `${String.fromCharCode(65 + index)} Sample ${index}`,
    });
  let count = initialCount;
  await page.route("**/api/v1/world", (route) =>
    route.fulfill({
      json: {
        ...world(state, actor),
        giftCardLayout: "large-photos",
        people: world(state, actor).people.slice(0, count),
      },
    }),
  );
  return (next: number) => {
    count = next;
  };
}

for (const count of [0, 1, 9, 10, 19, 20]) {
  test(`people directory shows size-appropriate controls for ${count} people`, async ({
    page,
  }, testInfo) => {
    await sizedDirectory(page, count);
    await page.goto("/people");
    const directory = page.locator(".people-directory");
    await expect(directory.locator(".person-row")).toHaveCount(count);
    await expect(directory.getByRole("status")).toHaveText(
      `${count} ${count === 1 ? "person" : "people"}`,
    );
    await expect(
      page.getByRole("searchbox", { name: "Search people" }),
    ).toHaveCount(count >= 10 ? 1 : 0);
    await expect(
      page.getByRole("button", { name: "Jump to letter", exact: true }),
    ).toHaveCount(count >= 20 ? 1 : 0);
    await expect(directory.locator(".directory-section")).toHaveCount(
      count >= 20 ? 20 : 0,
    );
    const names = await directory
      .locator(".person-row :is(h2, h3)")
      .allTextContents();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    if (count < 10)
      await expect(directory.locator(".directory-summary")).toHaveCSS(
        "position",
        "static",
      );
    for (const [width, theme] of [
      [1440, "light"],
      [768, "dark"],
      [390, "light"],
      [320, "dark"],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      await expect(directory.locator(".person-row")).toHaveCount(count);
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      await page.screenshot({
        path: testInfo.outputPath(`people-${count}-${width}-${theme}.png`),
        animations: "disabled",
      });
    }
    expect(
      (await new AxeBuilder({ page }).include("#main").analyze()).violations,
    ).toEqual([]);
  });
}

test("people directory updates thresholds and clears hidden searches", async ({
  page,
}) => {
  await page.clock.install();
  const setCount = await sizedDirectory(page, 10);
  await page.goto("/people");
  const search = page.getByRole("searchbox", { name: "Search people" });
  await search.fill("B Sample");
  await expect(page.locator(".person-row")).toHaveCount(1);
  await page.locator(".person-row").click();
  await page.goBack();
  await expect(search).toHaveValue("B Sample");
  await page.reload();
  await expect(search).toHaveValue("B Sample");
  await search.fill("Nobody matches");
  await expect(
    page.getByRole("heading", { name: "No people found" }),
  ).toBeVisible();
  await expect(search).toBeVisible();
  setCount(9);
  await page.clock.fastForward(21000);
  await expect(search).toHaveCount(0);
  await expect(page.locator(".person-row")).toHaveCount(9);
  await expect(page.getByRole("main")).toBeFocused();
  setCount(10);
  await page.clock.fastForward(21000);
  await expect(search).toHaveValue("");
  setCount(20);
  await page.clock.fastForward(21000);
  const jump = page.getByRole("button", {
    name: "Jump to letter",
    exact: true,
  });
  await jump.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  setCount(19);
  await page.clock.fastForward(21000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(jump).toHaveCount(0);
  await expect(page.locator(".person-row")).toHaveCount(19);
  await expect(page.locator(".directory-section")).toHaveCount(0);
  await page.clock.runFor(50);
  await expect(page.getByRole("main")).toBeFocused();
  await search.fill("B Sample");
  await page.locator(".person-row").click();
  setCount(9);
  await page.goBack();
  await page.reload();
  await expect(search).toHaveCount(0);
  await expect(page.locator(".person-row")).toHaveCount(9);
  setCount(10);
  await page.reload();
  await expect(search).toHaveValue("");
});

test("app admins can manage exchanges only in groups where they have a leadership role", async ({
  page,
}) => {
  const { state, actors, actor } = await preview(page);
  for (const group of state.groups) {
    group.ownerId = actors[2].id;
    group.adminIds = [];
    group.eventLeaderIds = [];
  }
  const create = page.getByRole("button", {
    name: "Create exchange",
    exact: true,
  });
  await page.goto("/exchanges");
  await expect(
    page.getByRole("heading", { name: "Family gift exchange", exact: true }),
  ).toBeVisible();
  await expect(create).toHaveCount(0);
  await expect(page.locator(".exchange-panel .actions")).toHaveCount(0);

  state.groups[0].adminIds = [actor.id];
  await page.reload();
  await create.click();
  const options = page
    .getByRole("dialog")
    .getByLabel("Family group", { exact: true })
    .locator("option");
  await expect(options).toHaveCount(1);
  await expect(options).toHaveAttribute("value", state.groups[0].id);
});

for (const idea of [false, true]) {
  test(`single remaining product has no set controls for ${idea ? "ideas" : "items"}`, async ({
    page,
  }, info) => {
    const { state, actor, actors } = await preview(page);
    await page.setViewportSize({ width: 393, height: 900 });
    const recipient = state.people.find(
      (p) => p.userId === (idea ? actors[1].id : actor.id),
    )!;
    const list = state.lists.find((l) => l.ownerIds.includes(recipient.id))!;
    await page.goto(idea ? `/people/${recipient.id}` : `/lists/${list.id}`);
    await page
      .getByRole("button", {
        name: idea ? "Add gift idea" : "Add item",
        exact: true,
      })
      .last()
      .click();
    await page
      .getByLabel(idea ? "Gift idea name" : "Item name", { exact: true })
      .fill("A useful gift");
    await page
      .getByRole("button", { name: "Add another product", exact: true })
      .click();
    await page
      .getByLabel("Product note (optional)")
      .first()
      .fill("Keep this note");
    await page
      .getByLabel("Price in USD", { exact: true })
      .first()
      .fill("24.50");
    await page
      .getByRole("button", { name: "Add shop link", exact: true })
      .first()
      .click();
    await page
      .getByLabel("Shop 1 link", { exact: true })
      .fill("https://shop.example/gift");
    await page
      .getByRole("button", { name: "Remove product", exact: true })
      .last()
      .click();
    await expect(
      page.getByRole("button", { name: /Move product/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Remove product", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Products in this set", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator(".product-editor legend")).toHaveCount(0);
    await expect(page.getByLabel("Product note (optional)")).toHaveValue(
      "Keep this note",
    );
    await expect(page.getByLabel("Price in USD", { exact: true })).toHaveValue(
      "24.50",
    );
    await expect(page.getByLabel("Shop 1 link", { exact: true })).toHaveValue(
      "https://shop.example/gift",
    );
    await page
      .getByRole("button", { name: "Add another product", exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("single-product.png") });
    await page
      .getByRole("button", { name: "Add another product", exact: true })
      .click();
    await expect(
      page.getByRole("group", { name: "Product 2", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Product note (optional)").first(),
    ).toHaveValue("Keep this note");
  });
}

for (const width of [393, 1440]) {
  test(`linked shared cost defaults and manual override at ${width}px`, async ({
    page,
  }, info) => {
    const { state, actor } = await preview(page, 1);
    await page.setViewportSize({ width, height: 900 });
    command(state, actor, "spending.settings", {
      enabled: true,
      summaries: true,
    });
    const r = state.reservations.find(
      (r) => r.buyerId === actor.id && !r.exchangeId && r.quantity > 0,
    )!;
    r.purchased = r.quantity;
    delete r.poolTotalCents;
    delete r.poolTargetCents;
    delete r.poolOwnContributionCents;
    state.contributions = state.contributions.filter(
      (c) => c.reservationId !== r.id,
    );
    syncSpending(state, actor);
    const payments = state.spendingRecords.filter(
      (p) => p.reservationId === r.id && p.kind === "purchase" && !p.voided,
    );
    payments.forEach((p, i) => {
      p.amountCents = i === 0 ? 10699 : 0;
    });
    await page.goto("/buying");
    await page.getByRole("button", { name: /^Purchased/ }).click();
    const row = page
      .locator(".buying-row")
      .filter({ hasText: r.titleSnapshot });
    await row.locator("summary").click();
    await row
      .getByRole("button", { name: "Share the cost", exact: true })
      .click();
    const total = page.getByLabel("Total gift cost in USD", { exact: true });
    const own = page.getByLabel("Your contribution in USD", { exact: true });
    await expect(total).toHaveValue("106.99");
    await expect(own).toHaveValue("106.99");
    await expect(page.getByRole("dialog")).toContainText(
      "Linked to recorded spending",
    );
    await own.fill("66.99");
    await page.screenshot({
      path: info.outputPath("linked-cost.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Save contribution goal", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(r.poolCostSource).toBe("recorded-spending");
    expect(r.poolTargetCents).toBe(4000);
    await row.locator("summary").click();
    await row
      .getByRole("button", { name: "Edit contribution goal", exact: true })
      .click();
    await total.fill("120");
    await expect(page.getByRole("dialog")).toContainText("Manual total");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(r.poolCostSource).toBe("recorded-spending");
  });
}

for (const width of [393, 1440]) {
  test(`wish-list filters restore navigation and clear at ${width}px`, async ({
    page,
  }) => {
    const { state, actor } = await preview(page);
    state.reservations = [];
    if (width === 1440)
      await page.route("**/api/v1/world", (route) =>
        route.fulfill({
          json: {
            ...world(state, actor, true, true),
            environment: "development",
          },
        }),
      );
    const wish = world(state, actor).items.find(
      (item) => item.listId && !item.isRecipient && !item.archived,
    )!;
    const list = state.lists.find((entry) => entry.id === wish.listId)!;
    const expected = world(state, actor).items.filter(
      (item) => item.listId === list.id && !item.archived,
    ).length;
    await page.setViewportSize({ width, height: 852 });
    await page.goto("/");
    const browse = page.getByRole("button", { name: /^Sort & filter/ });
    await browse.click();
    await page
      .getByRole("combobox", { name: "Wish lists", exact: true })
      .fill(list.name);
    await page.getByRole("option", { name: new RegExp(list.name) }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator(".gift-card")).toHaveCount(expected);
    await page.getByRole("link", { name: "View your people" }).click();
    await page.goBack();
    await expect(page.locator(".gift-card")).toHaveCount(expected);
    await page.reload();
    await browse.click();
    await expect(
      page
        .locator(".wish-list-filter")
        .getByRole("button", { name: new RegExp(`Remove ${list.name}`) }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .last()
      .click();
    await expect(page.locator(".wish-list-filter .purchase-chip")).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator(".gift-card")).not.toHaveCount(expected);
  });

  test(`event participant popover opens and closes by keyboard at ${width}px`, async ({
    page,
  }, testInfo) => {
    const { state, actor } = await preview(page);
    const group = state.groups.find((entry) => entry.ownerId === actor.id)!;
    const participants = state.people.filter(
      (person) => person.userId && group.memberIds.includes(person.userId),
    );
    command(state, actor, "group-events.create", {
      name: "Participant preview event",
      groupId: group.id,
      participantIds: participants.map((person) => person.id),
      mode: "surprise",
    });
    await page.setViewportSize({ width, height: 852 });
    await page.goto("/lists");
    const trigger = page.getByRole("button", {
      name: /participants in participant preview event/i,
    });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    await page.keyboard.press("Enter");
    const popover = page.getByRole("dialog", {
      name: /participants in participant preview event/i,
    });
    await expect(popover).toBeVisible();
    for (const person of participants)
      await expect(
        popover.getByRole("listitem").filter({ hasText: person.name }),
      ).toBeVisible();
    const bounds = (await popover.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: testInfo.outputPath(`participants-${width}.png`),
      fullPage: true,
    });
    await page.keyboard.press("Escape");
    await expect(popover).not.toBeVisible();
    await expect(trigger).toBeFocused();
  });
}

test("privacy badges explain their mode without an unrelated schedule", async ({
  page,
}) => {
  const { state, actor } = await preview(page);
  const list = state.lists.find((list) =>
    world(state, actor).lists.some(
      (view) => view.id === list.id && view.canEdit,
    ),
  )!;
  list.revealAfter = undefined;
  for (const [mode, copy] of [
    ["surprise", "Reservations, purchases, and gift discussion stay hidden"],
    ["after-giving", "After a buyer marks a gift Given"],
    ["transparent", "join gift discussions"],
  ] as const) {
    list.mode = mode;
    await page.goto(`/lists/${list.id}`);
    await page.locator(".privacy-trigger").click();
    const panel = page.getByRole("dialog", { name: "Gift privacy" });
    await expect(panel).toContainText(copy);
    await expect(panel).not.toContainText("No gift summary is scheduled");
    await expect(panel).toContainText("Separate reveal settings");
  }
});
