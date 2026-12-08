import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture } from "./privacy-fixture";
import { command, giftView, world } from "../src/server/domain";
import {
  claimReports,
  ownReports,
  reportView,
} from "../src/server/purchase-reports";
import { expectDialogFieldsToFit } from "./browser-helpers";

for (const width of [320, 768, 1440])
  for (const theme of ["light", "dark"]) {
    test(`reports, corrections and surprise privacy at ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const f = fixture();
      f.item.quantity = 1;
      f.item.title = "Thoughtfully chosen gift for the whole family";
      const [recipient, reporter, buyer] = f.actors;
      let viewer = reporter;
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
          if (path === "purchase-reports/claims")
            return route.fulfill({ json: claimReports(f.state, viewer) });
          if (path === "purchase-reports")
            return route.fulfill({ json: ownReports(f.state, viewer) });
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
              json: result ?? { error: "Report unavailable" },
            });
          }
          if (route.request().method() === "POST")
            return route.fulfill({
              json: command(
                f.state,
                viewer,
                path === "reservations"
                  ? "reservations.create"
                  : path.replace("/", "."),
                route.request().postDataJSON(),
              ),
            });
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
      await page.goto(`/gift/${f.item.id}`);
      await expect(
        page.getByRole("button", { name: "Reserve gift", exact: true }),
      ).toBeVisible();
      await page
        .locator(".reserve-panel")
        .screenshot({ path: info.outputPath("gift-actions.png") });
      await page
        .getByRole("button", { name: "Someone else bought this" })
        .click();
      const dialog = page.getByRole("dialog");
      await expectDialogFieldsToFit(page);
      await dialog.getByLabel("Who bought it?").selectOption("name");
      await dialog.getByLabel("Buyer name", { exact: true }).fill("Dad");
      await page.screenshot({ path: info.outputPath("report-form.png") });
      await dialog
        .getByRole("button", { name: "Review report", exact: true })
        .click();
      await expect(
        dialog.getByRole("heading", { name: "Review purchase report" }),
      ).toBeFocused();
      await expect(dialog).toContainText(
        "Actual purchase prices and reporter history are never shown to recipients",
      );
      await expect(dialog.locator('input[type="checkbox"]')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("report-review.png") });
      expect(
        (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
      ).toEqual([]);
      await dialog
        .getByRole("button", { name: "Save report", exact: true })
        .click();
      await expect(dialog).not.toBeVisible();
      await expect(
        page.getByText("1 reported purchased", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reserve gift", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Someone else bought this" }),
      ).toHaveCount(0);
      await page
        .getByText("Already bought separately?", { exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Report someone else’s purchase" }),
      ).toBeVisible();
      await page
        .getByText("Already bought separately?", { exact: true })
        .click();
      await page.screenshot({
        path: info.outputPath("covered-gift.png"),
        fullPage: true,
      });
      expect(f.state.spendingRecords).toHaveLength(0);
      expect(f.state.reservations).toHaveLength(0);
      await page
        .getByRole("button", { name: "Correct report", exact: true })
        .click();
      await dialog.getByLabel("Quantity purchased").fill("2");
      await dialog
        .getByRole("button", { name: "Review report", exact: true })
        .click();
      await expect(dialog).toContainText("exceeds the quantity wanted");
      await dialog.getByRole("checkbox").check();
      await dialog
        .getByRole("button", { name: "Save correction", exact: true })
        .click();
      await expect(
        page.getByText("2 reported purchased", { exact: true }),
      ).toBeVisible();
      await page.goto("/reports");
      await expect(
        page.getByRole("heading", { name: "Your reports", exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: info.outputPath("your-reports.png"),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Withdraw report", exact: true })
        .click();
      await dialog
        .getByRole("button", { name: "Review report", exact: true })
        .click();
      await dialog
        .getByRole("button", { name: "Withdraw report", exact: true })
        .click();
      await expect(
        page.getByText("Report withdrawn", { exact: true }),
      ).toBeVisible();
      // A protected report at zero availability preserves a buyer's actual plan.
      command(f.state, buyer, "reservations.create", {
        itemId: f.item.id,
        quantity: 1,
        ordinary: true,
        expectedListMode: "surprise",
      });
      await page.goto(`/gift/${f.item.id}`);
      await page
        .getByText("Already bought separately?", { exact: true })
        .click();
      await page
        .getByRole("button", { name: "Report someone else’s purchase" })
        .click();
      await dialog
        .getByLabel("Gift context", { exact: true })
        .selectOption("protected");
      await dialog
        .getByRole("button", { name: "Review report", exact: true })
        .click();
      await dialog.getByRole("checkbox").nth(0).check();
      await dialog.getByRole("checkbox").nth(1).check();
      const bounds = await dialog.boundingBox();
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(901);
      await dialog
        .getByRole("button", { name: "Save report", exact: true })
        .focus();
      await expect(
        dialog.getByRole("button", { name: "Save report", exact: true }),
      ).toBeFocused();
      await page.screenshot({ path: info.outputPath("conflict-review.png") });
      await dialog
        .getByRole("button", { name: "Save report", exact: true })
        .click();
      await expect(dialog).not.toBeVisible();
      viewer = buyer;
      await page.goto("/buying");
      await expect(
        page.getByText("Possible duplicate gift", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(/Your plan and payments are kept/),
      ).toHaveCount(0);
      await page.screenshot({
        path: info.outputPath("coverage-warning.png"),
        fullPage: true,
      });
      const reviewWarning = page.getByRole("button", {
        name: "Review details",
        exact: true,
      });
      await reviewWarning.click();
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByText(/Your plan and payments are kept/),
      ).toBeVisible();
      expect(
        (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
      ).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(reviewWarning).toBeFocused();
      await reviewWarning.click();
      await page.screenshot({ path: info.outputPath("coverage-review.png") });
      await page
        .getByRole("button", {
          name: "Acknowledge",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("button", { name: "View details", exact: true }),
      ).toBeVisible();
      await expect(dialog).not.toBeVisible();
      expect(giftView(f.state, buyer, f.item).purchaseReports).toHaveLength(0);
      viewer = recipient;
      await page.goto(`/gift/${f.item.id}`);
      await expect(
        page.getByRole("button", { name: "Someone else bought this" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "Reported purchases" }),
      ).toHaveCount(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    });
  }
