import { test, expect, type Page } from "@playwright/test";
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
      return route.fulfill({
        json: { publicKey: null, devices: [] },
      });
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

async function deviceFixture(page: Page) {
  const f = stagingFixtures();
  const state = {
    accountId: f.actors[0].id,
    signedOut: false,
    lookupUnavailable: false,
    lookupUrls: [] as string[],
    pushDevices: [] as { id: string; label: string; current: boolean }[],
    revocations: 0,
    beforeRevoke: async () => {},
    session: {
      id: "current-test-session",
      token: "isolated-test-token",
      userAgent: "Test browser",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    },
  };
  await page.context().route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/world"))
      return route.fulfill(
        state.signedOut
          ? { status: 401, json: { error: "Sign in" } }
          : {
              json: {
                ...world(f.state, f.actors[0]),
                browserSessionId: state.session.id,
              },
            },
      );
    if (path.endsWith("/push"))
      return route.fulfill({
        json: { publicKey: null, devices: state.pushDevices },
      });
    if (path.endsWith("/push/subscribe"))
      return route.fulfill({ json: { id: state.pushDevices[0]?.id } });
    if (path.endsWith("/get-session")) {
      state.lookupUrls.push(route.request().url());
      return route.fulfill(
        state.lookupUnavailable
          ? { status: 503, json: { message: "Session lookup unavailable" } }
          : { json: { session: state.session, user: { id: f.actors[0].id } } },
      );
    }
    if (path.endsWith("/list-sessions"))
      return route.fulfill({ json: [state.session] });
    if (path.endsWith("/revoke-session") || path.endsWith("/sign-out")) {
      const revoked = state.session.id;
      state.revocations++;
      await state.beforeRevoke();
      if (state.session.id === revoked) state.signedOut = true;
      return route.fulfill({ json: { status: true } });
    }
    if (path.includes("list-user-passkeys")) return route.fulfill({ json: [] });
    return route.fulfill({
      status: 404,
      json: { error: "Unavailable in fixture" },
    });
  });
  return state;
}

test("signing out this device clears private browser drafts", async ({
  page,
}) => {
  const state = await deviceFixture(page);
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
  await expect.poll(() => state.signedOut).toBe(true);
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

test("device revocation requires a fresh current-session identification", async ({
  page,
}) => {
  const state = await deviceFixture(page);
  state.lookupUnavailable = true;
  await page.goto("/settings?section=security");
  await page.evaluate(() =>
    localStorage.setItem(
      "little-hint:draft:private",
      "keep until sign-out succeeds",
    ),
  );
  const revoke = page.getByRole("button", { name: /Sign out .*signed in/ });
  state.lookupUrls.length = 0;
  await revoke.click();
  expect(
    state.lookupUrls.some(
      (url) => new URL(url).searchParams.get("disableCookieCache") === "true",
    ),
  ).toBe(true);
  await expect(
    page.getByText(
      "We could not identify this browser's sign-in. Refresh and try again.",
    ),
  ).toBeVisible();
  expect(state.revocations).toBe(0);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("little-hint:draft:private"),
    ),
  ).toBeTruthy();
  state.lookupUnavailable = false;
  const navigated = page.waitForURL((url) => url.pathname === "/", {
    waitUntil: "domcontentloaded",
  });
  await revoke.click();
  await navigated;
  expect(state.revocations).toBe(1);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("little-hint:draft:private"),
    ),
  ).toBeNull();
});

test("a delayed device sign-out does not reset a replacement session in another tab", async ({
  page,
}) => {
  await page.context().grantPermissions(["notifications"]);
  const state = await deviceFixture(page);
  let release!: () => void;
  state.beforeRevoke = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  await page.goto("/settings?section=security");
  await page.evaluate(() => {
    localStorage.setItem("little-hint:drafts:fixture", "old draft");
    localStorage.setItem("little-hint:draft-optin:fixture", "yes");
    localStorage.setItem("little-hint:drafts:revoked-only", "private old draft");
  });
  await page
    .getByRole("button", { name: /Sign out .* on this device/ })
    .click();
  await expect.poll(() => state.revocations).toBe(1);
  // A same-account replacement session must be a different browser lifetime.
  state.session = {
    ...state.session,
    id: "replacement-session",
    token: "replacement-test-token",
  };
  const replacement = await page.context().newPage();
  await replacement.clock.install();
  await replacement.goto(page.url());
  await replacement
    .getByRole("button", { name: "Add item", exact: true })
    .click();
  await expect(replacement.getByRole("dialog")).toBeVisible();
  await replacement.evaluate(() => {
    sessionStorage.setItem("little-hint:scroll", "replacement session marker");
    localStorage.setItem("little-hint:push-device", "replacement-device");
    localStorage.setItem(
      "little-hint:push-account",
      localStorage.getItem("little-hint:last-account")!,
    );
    localStorage.setItem("little-hint:push-binding", "replacement-binding");
    localStorage.setItem("little-hint:push-session", "replacement-session");
    localStorage.setItem("little-hint:drafts:fixture", "replacement draft");
  });
  state.pushDevices = [
    { id: "replacement-device", label: "Replacement device", current: true },
  ];
  // Cleanup may observe the replacement session before its IndexedDB work
  // finishes and refresh in place instead of navigating. Both paths reload world.
  const oldPageDone = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/world"),
  );
  release();
  await oldPageDone;
  await expect
    .poll(() =>
      replacement.evaluate(() =>
        localStorage.getItem("little-hint:drafts:revoked-only"),
      ),
    )
    .toBeNull();
  await expect(
    page.getByRole("button", { name: "Add item", exact: true }),
  ).toBeEnabled();
  await expect(replacement.getByRole("dialog")).toBeVisible();
  expect(
    await replacement.evaluate(() =>
      sessionStorage.getItem("little-hint:scroll"),
    ),
  ).toBe("replacement session marker");
  expect(
    await replacement.evaluate(() =>
      localStorage.getItem("little-hint:push-binding"),
    ),
  ).toBe("replacement-binding");
  expect(
    await replacement.evaluate(() =>
      localStorage.getItem("little-hint:drafts:fixture"),
    ),
  ).toBe("replacement draft");
  expect(
    await replacement.evaluate(() =>
      localStorage.getItem("little-hint:draft-optin:fixture"),
    ),
  ).toBe("yes");
  expect(state.signedOut).toBe(false);
  await replacement.close();
});

test("ordinary sign-out captures the old session before a replacement world arrives", async ({
  page,
}) => {
  const state = await deviceFixture(page);
  let release!: () => void;
  state.beforeRevoke = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  await page.clock.install();
  await page.goto("/settings?section=device");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect.poll(() => state.revocations).toBe(1);
  state.session = {
    ...state.session,
    id: "replacement-session",
    token: "replacement-token",
  };
  // Refresh the initiating tab while its old sign-out response is held.
  await page.clock.fastForward(21000);
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(() =>
    sessionStorage.setItem("little-hint:scroll", "replacement"),
  );
  release();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeEnabled();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("little-hint:scroll")),
  ).toBe("replacement");
  expect(state.signedOut).toBe(false);
});

for (const replaceSession of [false, true])
  test(`confirmed sign-out clears before the push lock; replacement=${replaceSession}`, async ({
    page,
  }) => {
    const state = await deviceFixture(page);
    await page.clock.install();
    await page.goto("/settings?section=security");
    const blocker = await page.context().newPage();
    await blocker.goto(page.url());
    await blocker.evaluate(async () => {
      let acquired!: () => void;
      const ready = new Promise<void>((resolve) => {
        acquired = resolve;
      });
      void navigator.locks.request(
        "little-hint:push-binding",
        () =>
          new Promise<void>((resolve) => {
            (window as any).releasePush = resolve;
            acquired();
          }),
      );
      await ready;
      localStorage.setItem("little-hint:drafts:locked", "private draft");
    });

    await page
      .getByRole("button", { name: /Sign out .* on this device/ })
      .click();
    await expect
      .poll(() =>
        page.evaluate(() => localStorage.getItem("little-hint:drafts:locked")),
      )
      .toBeNull();
    await expect(
      blocker.getByRole("button", { name: "Add item", exact: true }),
    ).toHaveCount(0);
    if (replaceSession) {
      state.signedOut = false;
      state.session = { ...state.session, id: "replacement-session", token: "replacement-token" };
      await page.clock.fastForward(21000);
      await page.evaluate(() => {
        window.dispatchEvent(new Event("offline"));
        window.dispatchEvent(new Event("online"));
      });
      await page.getByRole("button", { name: "Add item", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      const refreshed = page.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith("/world"),
      );
      await blocker.evaluate(() => (window as any).releasePush());
      await refreshed;
      await expect(page.getByRole("dialog")).toBeVisible();
    } else {
      const navigated = page.waitForURL((url) => url.pathname === "/", {
        waitUntil: "domcontentloaded",
      });
      await blocker.evaluate(() => (window as any).releasePush());
      await navigated;
    }
    await blocker.close();
  });

test("sign-out prevents a pending worker binding read from publishing a new binding", async ({ page }) => {
  const state = await deviceFixture(page);
  state.pushDevices = [{ id: "old-device", label: "This device", current: true }];
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript(({ accountId }) => {
    if (!localStorage.getItem("test:push-initialized")) {
      localStorage.setItem("test:push-initialized", "yes");
      localStorage.setItem("little-hint:push-device", "old-device");
      localStorage.setItem("little-hint:push-account", accountId);
      localStorage.setItem("little-hint:push-binding", "old-binding");
      localStorage.setItem("little-hint:push-session", "current-test-session");
    }
    Object.defineProperty(navigator.serviceWorker, "getRegistration", {
      value: async () => ({
        active: {
          postMessage(data: { type: string }, ports: MessagePort[]) {
            const messages = JSON.parse(localStorage.getItem("test:push-messages") || "[]");
            messages.push(data.type);
            localStorage.setItem("test:push-messages", JSON.stringify(messages));
            if (data.type === "GET_PUSH_BINDING")
              (window as any).releaseBindingRead = () => ports[0].postMessage({ ok: true, bindingId: "old-binding" });
            else ports[0].postMessage({ ok: true });
          },
        },
        pushManager: { getSubscription: async () => ({ toJSON: () => ({}), unsubscribe: async () => true }) },
      }),
    });
  }, { accountId: state.accountId });
  await page.goto("/settings?section=security");
  await page.waitForFunction(() => typeof (window as any).releaseBindingRead === "function");
  await page.evaluate(() => localStorage.setItem("little-hint:drafts:pending-bind", "private"));
  await page.getByRole("button", { name: /Sign out .* on this device/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("little-hint:drafts:pending-bind"))).toBeNull();
  const navigated = page.waitForURL((url) => url.pathname === "/");
  await page.evaluate(() => (window as any).releaseBindingRead());
  await navigated;
  const result = await page.evaluate(() => ({
    messages: JSON.parse(localStorage.getItem("test:push-messages") || "[]"),
    binding: localStorage.getItem("little-hint:push-binding"),
  }));
  expect(result.messages).toContain("CLEAR_PUSH");
  expect(result.messages).not.toContain("BIND_PUSH");
  expect(result.binding).toBeNull();
});
