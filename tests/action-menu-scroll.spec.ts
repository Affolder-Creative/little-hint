import { expect, test } from "@playwright/test";
import { fixture } from "./privacy-fixture";
import { command, stamp, world } from "../src/server/domain";
import { itemPage } from "../src/server/collections";

for (const width of [393, 1440]) {
  for (const surface of ["index", "detail"]) {
    test(`protected list menu reaches the admin action on ${surface} at ${width}px`, async ({
      page,
    }, info) => {
      const f = fixture();
      const actor = f.actors[2];
      f.state.people[2].admin = true;
      // Co-management grants list settings access while leaving gift plans
      // visible to this admin under the ordinary shopper rules.
      const grant = command(f.state, f.actors[0], "co-management.request", {
        personId: f.state.people[0].id,
        helperId: actor.id,
      }) as { id: string };
      command(f.state, actor, "co-management.respond", {
        id: grant.id,
        accept: true,
      });
      f.state.reservations.push({
        ...stamp(),
        itemId: f.item.id,
        buyerId: f.actors[1].id,
        quantity: 1,
        purchased: 1,
        former: false,
        titleSnapshot: f.item.title,
      });
      let reviewRequests = 0;
      await page.setViewportSize({ width, height: 450 });
      await page.addInitScript(() => {
        localStorage.setItem("little-hint:install", "never");
      });
      await page.route("**/api/**", async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname.replace("/api/v1/", "");
        if (path === "world")
          return route.fulfill({ json: world(f.state, actor) });
        if (path === "items")
          return route.fulfill({
            json: await itemPage(
              f.state,
              actor,
              Object.fromEntries(url.searchParams),
              async () => {},
            ),
          });
        if (path === "admin/gift-protection/review") {
          reviewRequests++;
          return route.fulfill({
            json: {
              token: "menu-review",
              name: f.lists[0].name,
              revision: f.lists[0].revision,
            },
          });
        }
        return route.fulfill({ status: 404, json: { message: "Unavailable" } });
      });
      await page.goto(
        surface === "index" ? "/lists" : `/lists/${f.lists[0].id}`,
      );
      await page.getByLabel(`List actions for ${f.lists[0].name}`).click();
      const menu = page.locator(
        ".entry-actions[open] > .entry-actions-content",
      );
      const action = menu
        .getByRole("group", { name: "Admin override" })
        .getByRole("button", { name: "Move to Trash…", exact: true });
      await expect(action).toBeAttached();
      await expect
        .poll(() => menu.evaluate((el) => el.scrollHeight > el.clientHeight))
        .toBe(true);
      await menu.hover();
      await page.mouse.wheel(0, 1200);
      await expect
        .poll(() => menu.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0);
      // Inspect before clicking: Playwright's auto-scroll must not hide the bug.
      await expect
        .poll(async () => {
          const bounds = await menu.boundingBox();
          const button = await action.boundingBox();
          return (
            !!bounds &&
            !!button &&
            button.y >= bounds.y &&
            button.y + button.height <= bounds.y + bounds.height
          );
        })
        .toBe(true);
      await page.screenshot({
        path: info.outputPath("admin-action-reached.png"),
      });
      await action.click();
      await expect(
        page.getByRole("heading", {
          name: "Move to Trash with admin override",
        }),
      ).toBeVisible();
      await expect(page.getByLabel("Reason for override")).toBeVisible();
      expect(reviewRequests).toBeGreaterThan(0);
      expect(f.lists[0].deletedAt).toBeUndefined();
    });
  }
}
