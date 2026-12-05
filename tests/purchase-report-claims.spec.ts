import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import { command, world } from "../src/server/domain";
import {
  claimReports,
  ownReports,
  reportView,
} from "../src/server/purchase-reports";
import { sourceView } from "../src/server/gift-lifecycle";
import { claimOptions } from "../src/server/purchase-report-claims";
import { expectDialogFieldsToFit } from "./browser-helpers";

for (const width of [320, 768, 1440])
  for (const theme of ["light", "dark"]) {
    test(`whole report claims at ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const f = fixture();
      const [recipient, reporter, buyer] = f.actors;
      let viewer = buyer;
      f.item.title = "Thoughtfully chosen gift for the whole family";
      f.item.quantity = 2;
      command(f.state, buyer, "spending.settings", {
        enabled: true,
        summaries: true,
      });
      const reportInput = {
        itemId: f.item.id,
        quantity: 2,
        protected: true,
        buyerPersonId: f.state.people[2].id,
      };
      const review = command(
        f.state,
        reporter,
        "purchase-reports.preview",
        reportInput,
      ) as { token: string };
      command(f.state, reporter, "purchase-reports.save", {
        ...reportInput,
        reviewToken: review.token,
      });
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
        try {
          if (path === "world")
            return route.fulfill({ json: world(f.state, viewer) });
          if (path === "purchase-reports")
            return route.fulfill({ json: ownReports(f.state, viewer) });
          if (path === "purchase-reports/claims")
            return route.fulfill({ json: claimReports(f.state, viewer) });
          if (path.endsWith("/claim-options"))
            return route.fulfill({
              json: claimOptions(f.state, viewer, path.split("/")[1]),
            });
          if (
            path.startsWith("purchase-reports/") &&
            route.request().method() === "GET"
          ) {
            const r = f.state.purchaseReports.find(
              (r) => r.id === path.split("/")[1],
            );
            const result = r && reportView(f.state, viewer, r);
            return route.fulfill({
              status: result ? 200 : 404,
              json: result ?? { error: "Unavailable" },
            });
          }
          if (route.request().method() === "POST")
            return route.fulfill({
              json: command(
                f.state,
                viewer,
                path.replace("/", "."),
                route.request().postDataJSON(),
              ),
            });
          if (path.startsWith("buying/reservations/")) {
            const r = f.state.reservations.find(
              (r) => r.id === path.split("/")[2],
            );
            return route.fulfill({
              json: r ? sourceView(f.state, r, viewer) : {},
            });
          }
          if (path.startsWith("buying/"))
            return route.fulfill({ json: { rows: [], nextCursor: null } });
          return route.fulfill({
            status: 404,
            json: { error: "Not available in this isolated preview" },
          });
        } catch (error) {
          return route.fulfill({
            status: 409,
            json: { error: (error as Error).message },
          });
        }
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/reports");
      const claim = page.getByRole("button", {
        name: "Claim purchase",
        exact: true,
      });
      await expect(claim).toBeVisible();
      await expect(page.getByText(`Reported by ${reporter.name}`)).toHaveCount(
        0,
      );
      await page.screenshot({
        path: info.outputPath("claims-page.png"),
        fullPage: true,
      });
      await claim.click();
      const dialog = page.getByRole("dialog");
      await expectDialogFieldsToFit(page);
      await dialog.getByLabel("Purchase record").selectOption("existing");
      await expect(dialog.getByText(/No matching purchases/)).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: "Review claim" }),
      ).toBeDisabled();
      await dialog.getByLabel("Purchase record").selectOption("new");
      await dialog.getByLabel("Total paid, optional").fill("42.75");
      await dialog.getByLabel("Purchase date, optional").fill("2026-12-01");
      await page.screenshot({ path: info.outputPath("claim-form.png") });
      await dialog.getByRole("button", { name: "Review claim" }).click();
      await expect(
        dialog.getByRole("heading", { name: "Review purchase claim" }),
      ).toBeFocused();
      await expect(dialog).toContainText("$42.75");
      await expect(dialog).toContainText("reporter's identity stay private");
      await dialog.getByRole("button", { name: "Back", exact: true }).click();
      await expect(dialog.getByLabel("Total paid, optional")).toHaveValue(
        "42.75",
      );
      await dialog.getByRole("button", { name: "Review claim" }).click();
      await expect(
        dialog.getByRole("heading", { name: "Review purchase claim" }),
      ).toBeFocused();
      await page.screenshot({ path: info.outputPath("claim-review.png") });
      expect(
        (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
      ).toEqual([]);
      await dialog.getByRole("checkbox").check();
      await dialog
        .getByRole("button", { name: "Claim purchase", exact: true })
        .click();
      await expect(dialog).not.toBeVisible();
      await expect(
        page.getByRole("link", { name: "Manage purchase" }),
      ).toBeVisible();
      await expect(claim).toHaveCount(0);
      expect(
        f.state.spendingRecords.filter((p) => p.kind === "purchase"),
      ).toMatchObject([{ amountCents: 4275, quantity: 2 }]);
      await page.getByRole("link", { name: "Manage purchase" }).click();
      await expect(
        page.getByRole("heading", { name: "Your gift plans" }),
      ).toBeVisible();
      await page.getByRole("button", { name: /^Purchased \(1\)/ }).click();
      await expect(
        page.getByText("Protected purchase", { exact: true }),
      ).toBeVisible();
      await page
        .getByLabel(`More actions for ${f.item.title}`, { exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Share the cost", exact: true }),
      ).toHaveCount(0);
      await page.keyboard.press("Escape");
      // The recipient sees neither the report nor an actual purchase price.
      viewer = recipient;
      await page.goto(`/gift/${f.item.id}`);
      await expect(
        page.getByRole("button", { name: "Claim purchase", exact: true }),
      ).toHaveCount(0);
      await expect(page.getByText("$42.75")).toHaveCount(0);
      // A second ordinary report links one existing standalone purchase.
      viewer = buyer;
      f.state.purchaseReports = [];
      f.state.reservations = [];
      f.state.spendingRecords = [];
      const ordinary = { ...reportInput, protected: false };
      const second = command(
        f.state,
        reporter,
        "purchase-reports.preview",
        ordinary,
      ) as { token: string };
      command(f.state, reporter, "purchase-reports.save", {
        ...ordinary,
        reviewToken: second.token,
      });
      command(f.state, buyer, "spending.purchase", {
        title: "Gift already in Spending",
        quantity: 2,
        recipientIds: f.item.recipientIds,
        amountCents: 6500,
        date: "2026-11-20",
      });
      const purchase = f.state.spendingRecords.find(
        (r) => r.kind === "purchase",
      )!;
      await page.goto(`/gift/${f.item.id}`);
      await page
        .getByRole("button", { name: "Claim purchase", exact: true })
        .click();
      await dialog.getByLabel("Purchase record").selectOption("existing");
      await dialog.getByLabel("Existing purchase").selectOption(purchase.id);
      await dialog.getByRole("button", { name: "Review claim" }).click();
      await expect(dialog).toContainText("no new spending entry");
      await expect(dialog).toContainText("$65");
      await dialog.getByRole("checkbox").check();
      await dialog
        .getByRole("button", { name: "Claim purchase", exact: true })
        .click();
      await expect(dialog).not.toBeVisible();
      expect(
        f.state.spendingRecords.filter((r) => r.kind === "purchase"),
      ).toHaveLength(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    });
  }
