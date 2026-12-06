import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { stagingFixtures } from "../src/server/staging-fixtures";
import { world } from "../src/server/domain";
import { expectDialogFieldsToFit } from "./browser-helpers";

test.use({ serviceWorkers: "block" });

test("email change verifies both addresses and keeps failed codes recoverable", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 393, height: 900 });
  const f = stagingFixtures();
  let fail = true;
  const calls: { path: string; body: any }[] = [];
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/world"))
      return route.fulfill({
        json: { ...world(f.state, f.actors[0]), environment: "test" },
      });
    if (path.endsWith("/push"))
      return route.fulfill({ json: { publicKey: null, devices: [] } });
    if (path.includes("list-sessions") || path.includes("list-user-passkeys"))
      return route.fulfill({ json: [] });
    if (path.includes("/email-otp/")) {
      calls.push({ path, body: route.request().postDataJSON() });
      if (path.endsWith("/request-email-change") && fail)
        return route.fulfill({
          status: 400,
          json: { code: "INVALID_OTP", message: "Invalid code. Try again." },
        });
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({
      status: 404,
      json: { error: "Unavailable in fixture" },
    });
  });
  await page.goto("/settings?section=security");
  await page.getByRole("button", { name: "Change email", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("New email address")).toBeFocused();
  await page.getByLabel("New email address").fill("New@example.test");
  await page.getByRole("button", { name: "Send current email code" }).click();
  await expect
    .poll(() => calls.at(-1)?.body)
    .toEqual({
      email: f.actors[0].email,
      type: "email-verification",
    });
  await page.getByLabel("Current email code").fill("123456");
  await page.getByRole("button", { name: "Verify current email" }).click();
  await expect(page.getByRole("alert")).toContainText("Invalid code");
  await expect(page.getByRole("alert")).toBeFocused();
  fail = false;
  await page.getByRole("button", { name: "Verify current email" }).click();
  await expect(page.getByLabel("New email code")).toBeVisible();
  expect(calls.at(-1)?.body).toEqual({
    newEmail: "new@example.test",
    otp: "123456",
  });
  await expect(page.getByRole("dialog")).toContainText("new@example.test");
  for (const [width, theme] of [
    [320, "dark"],
    [393, "light"],
    [768, "light"],
    [1440, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    await expectDialogFieldsToFit(page);
    const confirm = await page
      .getByRole("button", { name: "Confirm new email", exact: true })
      .boundingBox();
    const cancel = await page
      .getByRole("button", { name: "Cancel", exact: true })
      .boundingBox();
    const restart = await page
      .getByRole("button", { name: "Start over or request a new code" })
      .boundingBox();
    expect(Math.abs(confirm!.y - cancel!.y)).toBeLessThanOrEqual(1);
    expect(cancel!.x).toBeGreaterThan(confirm!.x + confirm!.width);
    expect(restart!.y).toBeGreaterThan(confirm!.y + confirm!.height);
    expect(
      Math.abs(
        restart!.x +
          restart!.width / 2 -
          (confirm!.x + cancel!.x + cancel!.width) / 2,
      ),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: info.outputPath(`email-change-${width}.png`),
    });
    expect(
      (await new AxeBuilder({ page }).include("dialog").analyze()).violations,
    ).toEqual([]);
  }
  await page
    .getByRole("button", { name: "Start over or request a new code" })
    .click();
  await expect(page.getByLabel("New email address")).toHaveValue(
    "new@example.test",
  );
  await expect(page.getByLabel("New email address")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Change email", exact: true }),
  ).toBeFocused();
});

test("signing out this device clears private browser drafts", async ({
  page,
}) => {
  const f = stagingFixtures();
  let signedOut = false;
  const session = {
    id: "current-test-session",
    token: "isolated-test-token",
    userAgent: "Test browser",
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  await page.context().route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/world"))
      return route.fulfill(
        signedOut
          ? { status: 401, json: { error: "Sign in" } }
          : { json: world(f.state, f.actors[0]) },
      );
    if (path.endsWith("/push"))
      return route.fulfill({ json: { publicKey: null, devices: [] } });
    if (path.endsWith("/get-session"))
      return route.fulfill({ json: { session, user: { id: f.actors[0].id } } });
    if (path.endsWith("/list-sessions"))
      return route.fulfill({ json: [session] });
    if (path.endsWith("/revoke-session")) {
      signedOut = true;
      return route.fulfill({ json: { status: true } });
    }
    if (path.includes("list-user-passkeys")) return route.fulfill({ json: [] });
    return route.fulfill({
      status: 404,
      json: { error: "Unavailable in fixture" },
    });
  });
  await page.goto("/settings?section=security");
  const other = await page.context().newPage();
  await other.clock.install();
  await other.goto(page.url());
  await expect(
    other.getByRole("button", { name: "Add item", exact: true }),
  ).toBeVisible();
  await other.evaluate(() =>
    sessionStorage.setItem("little-hint:scroll", "other tab private location"),
  );
  await page.evaluate(() => {
    localStorage.setItem("little-hint:draft:private", "private draft");
    localStorage.setItem("little-hint:draft-optin:private", "yes");
    sessionStorage.setItem("little-hint:scroll", "private location");
  });
  const signedOutPage = page.waitForURL((url) => url.pathname === "/", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: /Sign out .* on this device/ })
    .click();
  await signedOutPage;
  await expect.poll(() => signedOut).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((key) =>
          key.startsWith("little-hint:draft"),
        ),
      ),
    )
    .toEqual([]);
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("little-hint:scroll")),
    )
    .toBeNull();
  await expect
    .poll(() =>
      other.evaluate(() => sessionStorage.getItem("little-hint:scroll")),
    )
    .toBeNull();
  await expect(
    other.getByRole("button", { name: "Add item", exact: true }),
  ).toHaveCount(0);
  await other.close();
});
