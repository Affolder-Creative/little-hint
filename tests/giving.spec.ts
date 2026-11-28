import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import { commandWithAudience as command } from "./discussion-command";
import { world } from "../src/server/domain";
import {
  givingContext,
  receivedGifts,
  sharedGifts,
} from "../src/server/giving";
import type { Reservation } from "../src/shared/model";

for (const width of [320, 768, 1440]) {
  for (const theme of ["light", "dark"]) {
    test(`given sharing preserves privacy at ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const f = fixture();
      const [recipient, buyer] = f.actors;
      let viewer = buyer;
      // An off-list idea keeps its own private audience.
      const idea = command(f.state, buyer, "items.create", {
        title: "Private planning title",
        recipientIds: [f.state.people[0].id],
        visibility: "private",
        quantity: 4,
      }) as { id: string };
      const result = command(f.state, buyer, "reservations.create", {
        itemId: idea.id,
        quantity: 4,
        ordinary: true,
      }) as Reservation;
      const reservation = f.state.reservations.find((r) => r.id === result.id)!;
      command(f.state, buyer, "reservations.update", {
        id: reservation.id,
        revision: reservation.revision,
        quantity: 4,
        purchased: 4,
      });
      command(f.state, buyer, "buying.arrival", {
        id: reservation.id,
        revision: reservation.revision,
        source: "reservation",
        inHandQuantity: 2,
      });
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => {
        localStorage.setItem("little-hint:theme", value);
        localStorage.setItem("little-hint:install", "never");
      }, theme);
      await page.route("**/api/**", async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname.replace("/api/v1/", "");
        const query = Object.fromEntries(url.searchParams);
        try {
          if (path === "world")
            return route.fulfill({ json: world(f.state, viewer) });
          if (path === "items" && query.publicationState === "draft")
            return route.fulfill({ json: { rows: [], total: 0 } });
          if (path === "buying/giving")
            return route.fulfill({
              json: givingContext(f.state, viewer, query),
            });
          if (path === "received-gifts")
            return route.fulfill({
              json: receivedGifts(f.state, viewer, query),
            });
          if (path === "received-gifts/shared")
            return route.fulfill({ json: sharedGifts(f.state, viewer) });
          if (
            path === "buying/contributions" ||
            path === "buying/cancelled" ||
            path === "buying/contribution-offers"
          )
            return route.fulfill({ json: { rows: [], nextCursor: null } });
          if (route.request().method() === "POST")
            return route.fulfill({
              json: command(
                f.state,
                viewer,
                path.replace("/", "."),
                route.request().postDataJSON(),
              ),
            });
          return route.fulfill({
            status: 404,
            json: { error: "Not available in this isolated preview" },
          });
        } catch (error) {
          return route.fulfill({
            status: 400,
            json: { error: (error as Error).message },
          });
        }
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/buying");
      const sharingLink = page.getByRole("link", {
        name: "Manage recipient sharing",
        exact: true,
      });
      await expect(sharingLink).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`buying-header-${width}-${theme}.png`),
      });
      await sharingLink.click();
      await expect(
        page.getByRole("heading", { name: "Manage recipient sharing" }),
      ).toBeVisible();
      await page.getByRole("link", { name: "Back to Buying" }).click();
      await page.getByRole("button", { name: /^Purchased \(/ }).click();
      const row = page
        .locator(".buying-row")
        .filter({ hasText: "Private planning title" });
      await row
        .getByRole("button", { name: "Mark as given", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      const share = dialog.getByRole("checkbox", {
        name: /Share this gift with Recipient/,
      });
      await expect(share).not.toBeChecked();
      await dialog.getByLabel("Quantity given", { exact: true }).fill("2");
      await dialog.getByLabel("Still in hand", { exact: true }).fill("2");
      await dialog
        .getByLabel("Gift name for recipients")
        .fill("Birthday art set");
      await share.check();
      const preview = dialog.getByRole("region", {
        name: "Recipient history preview",
      });
      await expect(preview).toContainText("Birthday art set");
      await expect(preview).toContainText("Given by Giver");
      expect(
        (await new AxeBuilder({ page }).include('[role="dialog"]').analyze())
          .violations,
      ).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`given-${width}-${theme}.png`),
      });
      await dialog.getByRole("button", { name: "Save given status" }).click();
      await expect(dialog).toBeHidden();
      expect(reservation.givenQuantity).toBe(2);
      expect(reservation.inHandQuantity).toBe(2);
      await page.getByRole("button", { name: /^Given \d/ }).click();
      await expect(row).toBeVisible();
      const received = receivedGifts(f.state, recipient).rows;
      expect(received).toEqual([
        {
          id: expect.any(String),
          title: "Birthday art set",
          giverNames: ["Giver"],
        },
      ]);
      expect(receivedGifts(f.state, f.actors[2]).rows).toEqual([]);
      viewer = recipient;
      await page.goto("/lists");
      await expect(
        page.getByRole("link", { name: "People to thank", exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`lists-header-${width}-${theme}.png`),
      });
      await page
        .getByRole("link", { name: "People to thank", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "People to thank" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Birthday art set" }),
      ).toBeVisible();
      await expect(
        page.getByText("Given by Giver", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("Private planning title", { exact: true }),
      ).toHaveCount(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`received-${width}-${theme}.png`),
      });
      await page.getByRole("button", { name: "Hide from my history" }).click();
      await expect(
        page.getByRole("heading", { name: "No gifts here yet" }),
      ).toBeVisible();
      expect(reservation.purchased).toBe(4);
      expect(errors).toEqual([]);
    });
  }
}
