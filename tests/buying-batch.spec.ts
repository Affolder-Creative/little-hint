import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import { commandWithAudience as command } from "./discussion-command";
import { world } from "../src/server/domain";
import {
  buyingBatchReview,
  buyingBatchCommand,
} from "../src/server/buying-batch";
import type { Reservation } from "../src/shared/model";
for (const width of [320, 390, 768, 1440])
  for (const theme of ["light", "dark"]) {
    test(`batch quantities and giving corrections ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const f = fixture(),
        buyer = f.actors[1];
      const idea = command(f.state, buyer, "items.create", {
        title: "Illustrative otter socks",
        recipientIds: [f.state.people[0].id],
        visibility: "private",
        quantity: 3,
      }) as { id: string };
      const result = command(f.state, buyer, "reservations.create", {
        itemId: idea.id,
        quantity: 3,
        ordinary: true,
      }) as Reservation;
      let r = f.state.reservations.find((v) => v.id === result.id)!;
      command(f.state, buyer, "reservations.update", {
        id: r.id,
        revision: r.revision,
        quantity: 3,
        purchased: 3,
      });
      command(f.state, buyer, "buying.arrival", {
        id: r.id,
        revision: r.revision,
        source: "reservation",
        inHandQuantity: 3,
      });
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((theme) => {
        localStorage.setItem("little-hint:theme", theme);
        localStorage.setItem("little-hint:install", "never");
      }, theme);
      await page.route("**/api/**", async (route) => {
        const url = new URL(route.request().url()),
          path = url.pathname.replace("/api/v1/", "");
        try {
          if (path === "world")
            return route.fulfill({ json: world(f.state, buyer) });
          if (path === "buying/batch-review")
            return route.fulfill({
              json: buyingBatchReview(
                f.state,
                buyer,
                route.request().postDataJSON(),
              ),
            });
          if (path === "buying/batch")
            return route.fulfill({
              json: buyingBatchCommand(
                f.state,
                buyer,
                route.request().postDataJSON(),
              ),
            });
          if (path.startsWith("spending"))
            return route.fulfill({ json: { settings: { enabled: false } } });
          return route.fulfill({
            json: { rows: [], total: 0, nextCursor: null },
          });
        } catch (error) {
          return route.fulfill({
            status: 409,
            json: { error: (error as Error).message },
          });
        }
      });
      await page.goto("/buying");
      await page.getByRole("button", { name: /^Purchased \(/ }).click();
      await page
        .getByRole("button", { name: "Select gifts", exact: true })
        .click();
      await page
        .getByRole("checkbox", {
          name: "Select Illustrative otter socks",
          exact: true,
        })
        .check();
      await page.screenshot({
        path: info.outputPath(`batch-selection-${width}-${theme}.png`),
      });
      await page
        .getByRole("button", { name: "Mark as given", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("3 units will change");
      await dialog.getByRole("button", { name: "Adjust quantities" }).click();
      await dialog.getByLabel("Units to change").fill("2");
      await expect(dialog).toContainText("2 units will change");
      await expect(dialog.getByLabel("Still in hand")).toHaveValue("1");
      await expect(dialog).toContainText("stays hidden");
      expect(
        (await new AxeBuilder({ page }).include('[role="dialog"]').analyze())
          .violations,
      ).toEqual([]);
      const primaryBounds = await dialog
        .getByRole("button", { name: "Update 1 gift", exact: true })
        .boundingBox();
      const cancelBounds = await dialog
        .getByRole("button", { name: "Cancel", exact: true })
        .boundingBox();
      expect(Math.abs(primaryBounds!.y - cancelBounds!.y)).toBeLessThan(1);
      expect(primaryBounds!.x + primaryBounds!.width).toBeLessThan(
        cancelBounds!.x,
      );
      await page.screenshot({
        path: info.outputPath(`batch-review-${width}-${theme}.png`),
      });
      await dialog
        .getByRole("button", { name: "Update 1 gift", exact: true })
        .click();
      await expect(dialog).toBeHidden();
      r = f.state.reservations.find((v) => v.id === result.id)!;
      expect([r.givenQuantity, r.inHandQuantity]).toEqual([2, 1]);
      expect(
        f.state.receivedGifts.find((g) => g.sourceId === r.id)?.shared,
      ).toBe(false);
      await page
        .getByRole("button", { name: "Select gifts", exact: true })
        .click();
      await page
        .getByRole("checkbox", {
          name: "Select Illustrative otter socks",
          exact: true,
        })
        .check();
      await page
        .getByLabel("Other statuses for Selected gifts", { exact: true })
        .click();
      await page
        .getByRole("button", {
          name: "Move given units back to in hand",
          exact: true,
        })
        .click();
      await dialog
        .getByRole("button", { name: "Update 1 gift", exact: true })
        .click();
      await expect(dialog).toBeHidden();
      r = f.state.reservations.find((v) => v.id === result.id)!;
      expect([r.givenQuantity, r.inHandQuantity]).toEqual([0, 3]);
      await page
        .getByRole("button", { name: "Select gifts", exact: true })
        .click();
      const checkbox = page.getByRole("checkbox", {
        name: "Select Illustrative otter socks",
        exact: true,
      });
      await checkbox.check();
      await page.getByRole("button", { name: /^All \(/ }).click();
      await expect(checkbox).not.toBeChecked();
      await expect(
        page.getByRole("region", { name: "Selected gifts" }),
      ).toHaveCount(0);
      await expect(
        page.getByText("Select gifts to update together.", { exact: true }),
      ).toHaveClass("sr-only");
      await checkbox.check();
      await page
        .getByRole("button", { name: "Mark as given", exact: true })
        .click();
      await dialog.getByRole("button", { name: "Remove from batch" }).click();
      await expect(dialog).toContainText("No gifts left in this batch");
      await expect(
        dialog.getByRole("button", { name: "Update gifts", exact: true }),
      ).toBeDisabled();
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });
  }

for (const width of [320, 390, 1440])
  for (const theme of ["light", "dark"]) {
    test(`multi-gift dock selection and keyboard focus ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const f = fixture(),
        buyer = f.actors[1];
      const titles = [
        "Otter conservation socks",
        "Pocket field notes leather journal cover",
        "Rechargeable hand warmers (pair)",
      ];
      for (const [index, title] of titles.entries()) {
        const idea = command(f.state, buyer, "items.create", {
          title,
          recipientIds: [f.state.people[index === 2 ? 2 : 0].id],
          visibility: "private",
          quantity: index === 0 ? 2 : 1,
          priceCents: [1595, 1950, 1299][index],
        }) as { id: string };
        const result = command(f.state, buyer, "reservations.create", {
          itemId: idea.id,
          quantity: index === 0 ? 2 : 1,
          ordinary: true,
        }) as { id: string };
        const r = f.state.reservations.find((v) => v.id === result.id)!;
        command(f.state, buyer, "reservations.update", {
          id: r.id,
          revision: r.revision,
          quantity: r.quantity,
          purchased: 1,
        });
        command(f.state, buyer, "buying.arrival", {
          id: r.id,
          revision: r.revision,
          source: "reservation",
          inHandQuantity: 1,
        });
      }
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((theme) => {
        localStorage.setItem("little-hint:theme", theme);
        localStorage.setItem("little-hint:install", "never");
      }, theme);
      await page.route("**/api/**", async (route) => {
        const path = new URL(route.request().url()).pathname.replace(
          "/api/v1/",
          "",
        );
        if (path === "world")
          return route.fulfill({ json: world(f.state, buyer) });
        if (path === "buying/batch-review")
          return route.fulfill({
            json: buyingBatchReview(
              f.state,
              buyer,
              route.request().postDataJSON(),
            ),
          });
        if (path.startsWith("spending"))
          return route.fulfill({ json: { settings: { enabled: false } } });
        return route.fulfill({
          json: { rows: [], total: 0, nextCursor: null },
        });
      });
      await page.goto("/buying");
      await page.getByRole("button", { name: /^Purchased \(/ }).click();
      await page.getByRole("button", { name: /^In hand 3$/ }).click();
      const select = page.getByRole("button", {
        name: "Select gifts",
        exact: true,
      });
      await select.click();
      const master = page.getByRole("checkbox", {
        name: "Select this page",
        exact: true,
      });
      await expect(master).toBeFocused();
      const rows = page.locator(".buying-row-selectable");
      await expect(rows).toHaveCount(3);
      await expect(rows.locator(".actions")).toHaveCount(0);
      await expect(rows.getByRole("link")).toHaveCount(0);
      await rows.getByRole("heading", { name: titles[0], exact: true }).click();
      const second = page.getByRole("checkbox", {
        name: `Select ${titles[1]}`,
        exact: true,
      });
      await second.focus();
      await page.keyboard.press("Space");
      await expect(second).toBeChecked();
      await expect(second).toBeFocused();
      expect(
        await second.evaluate((element) => element.matches(":focus-visible")),
      ).toBe(true);
      await expect(second).not.toHaveCSS("outline-style", "none");
      await expect(master).toHaveJSProperty("indeterminate", true);
      const dock = page.getByRole("region", {
        name: "Selected gifts",
        exact: true,
      });
      await expect(dock).toContainText("2 gifts selected");
      // A partly purchased gift is in this view because its purchased unit is
      // in hand: giving remains primary, while buying more stays in the menu.
      await expect(
        dock.getByRole("button", { name: "Mark as given", exact: true }),
      ).toBeVisible();
      await expect(
        dock.getByRole("button", { name: "Mark as purchased", exact: true }),
      ).toBeHidden();
      await dock
        .getByRole("button", { name: "Mark as given", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("2 gifts · 2 units will change");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(
        dock.getByRole("button", { name: "Mark as given", exact: true }),
      ).toBeFocused();
      await expect(dock).toContainText("2 gifts selected");
      await rows
        .last()
        .evaluate((element) => element.scrollIntoView({ block: "end" }));
      await expect
        .poll(async () => {
          const last = await rows.last().boundingBox(),
            bar = await dock.boundingBox();
          return last!.y + last!.height <= bar!.y;
        })
        .toBe(true);
      const bar = await dock.boundingBox();
      if (width < 900) {
        const nav = await page.locator(".mobile-nav").boundingBox();
        expect(bar!.y + bar!.height).toBeLessThanOrEqual(nav!.y - 8);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`batch-two-of-three-${width}-${theme}.png`),
      });
      await dock.getByRole("button", { name: "Clear", exact: true }).click();
      await expect(dock).toHaveCount(0);
      await expect(master).toBeFocused();
      await expect(master).toHaveJSProperty("indeterminate", false);
      await page.keyboard.press("Space");
      await expect(master).toBeChecked();
      await expect(dock).toContainText("3 gifts selected");
      await page.keyboard.press("Space");
      await expect(master).not.toBeChecked();
      await expect(dock).toHaveCount(0);
      await page
        .getByRole("button", { name: "Cancel selection", exact: true })
        .click();
      await expect(select).toBeFocused();
      await expect(page.locator(".buying-row .actions")).toHaveCount(3);
    });
  }
