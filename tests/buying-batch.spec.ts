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
      await page.getByLabel("Status change").selectOption("given");
      await page.screenshot({
        path: info.outputPath(`batch-selection-${width}-${theme}.png`),
      });
      await page
        .getByRole("button", { name: "Update status", exact: true })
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
      await page.getByLabel("Status change").selectOption("given-to-in-hand");
      await page
        .getByRole("button", { name: "Update status", exact: true })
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
      ).toContainText("0 selected");
      await checkbox.check();
      await page.getByLabel("Status change").selectOption("given");
      await page
        .getByRole("button", { name: "Update status", exact: true })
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
