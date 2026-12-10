import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
import { login, post, expectDialogFieldsToFit } from "./browser-helpers";
import type { World } from "../src/shared/model";

test("shared lists allow early edits and reviewed recipient-admin overrides", async ({
  page,
  browser,
}) => {
  const shopperContext = await browser.newContext();
  const shopper = await shopperContext.newPage();
  await mkdir("test-results/visual", { recursive: true });
  try {
    await login(page, "alex@example.test");
    await login(shopper, "sam@example.test");
    const w: World = await (await page.request.get("/api/v1/world")).json();
    const owner = w.people.find((p) => p.userId === w.me.id)!;
    const group = w.groups.find((g) => g.name === "The Morgan circle")!;
    const list = await post(page, "lists", {
      name: "Privacy correction occasion",
      ownerIds: [owner.id],
      groupIds: [group.id],
      mode: "surprise",
    });
    await page.goto(`/lists/${list.id}`);
    await page.locator("summary").filter({ hasText: "List actions" }).click();
    await page.getByRole("button", { name: "Edit list", exact: true }).click();
    await expect(
      page.getByRole("radio", { name: /See the plans/ }),
    ).toBeEnabled();
    await page.getByRole("radio", { name: /See the plans/ }).check();
    await page.getByRole("button", { name: "Save list", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Review gifting mode" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Confirm and save", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    const wish = await post(page, "items", {
      listId: list.id,
      title: "A thoughtful gift",
      quantity: 2,
    });
    const live: World = await (
      await shopper.request.get("/api/v1/world")
    ).json();
    const policy = live.lists.find((l) => l.id === list.id)!;
    await post(shopper, "reservations", {
      itemId: wish.id,
      quantity: 1,
      expectedListMode: "transparent",
      expectedPolicyRevisions: { [list.id]: policy.policyRevision },
    });
    await post(shopper, "spending/settings", {
      enabled: false,
      summaries: false,
    });
    await shopper.goto("/buying");
    await expect(
      shopper.getByRole("button", {
        name: "Mark A thoughtful gift as purchased",
        exact: true,
      }),
    ).toBeVisible();
    const oldWorld = await (await shopper.request.get("/api/v1/world")).json();
    await shopper.route("**/api/v1/world", (route) =>
      route.fulfill({ json: oldWorld }),
    );
    await page.reload();
    await page.locator("summary").filter({ hasText: "List actions" }).click();
    await page.getByRole("button", { name: "Edit list", exact: true }).click();
    await expect(
      page.getByRole("radio", { name: /See the plans/ }),
    ).toBeDisabled();
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await page.locator("summary").filter({ hasText: "List actions" }).click();
    await page
      .getByRole("button", { name: "Override gifting mode", exact: true })
      .click();
    await page.getByLabel("New gifting mode").selectOption("after-giving");
    await page
      .getByLabel("Reason for override")
      .fill(
        "Correct the occasion settings after discussing it with the family.",
      );
    for (const [name, width, height] of [
      ["desktop", 1440, 1000],
      ["tablet", 820, 1000],
      ["phone", 393, 852],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expectDialogFieldsToFit(page);
      await page.screenshot({
        path: `test-results/visual/gifting-override-${name}.png`,
        fullPage: true,
      });
      expect(
        (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
      ).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.screenshot({
      path: "test-results/visual/gifting-override-phone-dark.png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
    ).toEqual([]);
    const footer = page.locator(".gifting-override-form .form-actions");
    const buttons = await footer
      .locator("button")
      .evaluateAll((buttons) =>
        buttons.map((b) => b.getBoundingClientRect().top),
      );
    expect(Math.abs(buttons[0] - buttons[1])).toBeLessThan(2);
    await page
      .getByRole("button", { name: "Review override", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Review gifting privacy" }),
    ).toBeVisible();
    await page
      .getByRole("checkbox", { name: /changes gifting privacy for me/ })
      .check();
    await page.getByRole("checkbox", { name: /Apply this override/ }).check();
    await page.screenshot({
      path: "test-results/visual/gifting-override-review-phone.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Confirm admin override" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(
      page.getByText(/An app admin changed gifting mode/),
    ).toBeVisible();
    await shopper
      .getByRole("button", {
        name: "Mark A thoughtful gift as purchased",
        exact: true,
      })
      .click();
    await expect(
      shopper.getByText(/Gifting mode is now Reveal after giving/),
    ).toBeVisible();
    await shopper
      .getByRole("button", { name: "I have reviewed the new gifting mode" })
      .click();
    await shopper.unroute("**/api/v1/world");
    await shopper
      .getByRole("button", {
        name: "Mark A thoughtful gift as purchased",
        exact: true,
      })
      .click();
    await expect(
      shopper.getByRole("button", {
        name: "Mark A thoughtful gift as purchased",
        exact: true,
      }),
    ).not.toBeVisible();
    await shopper.goto(`/lists/${list.id}`);
    await expect(
      shopper.getByText(/An app admin changed gifting mode/),
    ).toBeVisible();
    await expect(
      shopper.getByRole("button", { name: "Override gifting mode" }),
    ).toHaveCount(0);
  } finally {
    await shopperContext.close();
  }
});
