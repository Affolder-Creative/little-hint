import { beforeEach, afterEach, expect, it, vi } from "vitest";
vi.mock("../src/client/image-store", () => ({
  captureProductImages: vi.fn(async () => []),
  clearProductImages: vi.fn(async () => {}),
}));
vi.mock("better-auth/react", () => ({ createAuthClient: () => ({}) }));
import {
  captureAccountWork,
  currentBrowserSession,
  capturePersonalDataSnapshot,
  clearPersonalData,
  setApiAccount,
} from "../src/client/api";
const fetchMock = vi.fn();
beforeEach(() => {
  setApiAccount(null);
  setApiAccount("alice");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());
it("binds writes and uploads to the initiating account", async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ url: "/photo" })));
  setApiAccount("alice", "session-one");
  const work = captureAccountWork("alice");
  await work.api("imports", { url: "https://example.test/product" });
  expect(fetchMock.mock.calls[0][1].headers["X-Little-Hint-Account"]).toBe(
    "alice",
  );
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ url: "/photo" })));
  await work.upload(new File(["photo"], "private.png"));
  expect(fetchMock.mock.calls[0][1].headers["X-Little-Hint-Session"]).toBe(
    "session-one",
  );
  expect(fetchMock.mock.calls[1][1].headers["X-Little-Hint-Session"]).toBe(
    "session-one",
  );
  expect(fetchMock.mock.calls[1][1].headers["X-Little-Hint-Account"]).toBe(
    "alice",
  );
});
it("stops queued writes after switching accounts, even when the original account returns", async () => {
  const work = captureAccountWork("alice");
  setApiAccount("bob");
  setApiAccount("alice");
  await expect(work.api("items", { title: "Private draft" })).rejects.toThrow(
    "account changed",
  );
  await expect(work.upload(new File(["private"], "photo.png"))).rejects.toThrow(
    "account changed",
  );
  expect(fetchMock).not.toHaveBeenCalled();
});
it("does not start another upload or apply an old response after an account transition", async () => {
  let release!: (response: Response) => void;
  fetchMock.mockImplementation(
    () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      }),
  );
  const work = captureAccountWork("alice");
  const upload = work.upload(new File(["private"], "first.png"));
  const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
  setApiAccount("bob");
  expect(signal.aborted).toBe(true);
  release(new Response(JSON.stringify({ url: "/old-photo" })));
  await expect(upload).rejects.toThrow("account changed");
  await expect(
    work.upload(new File(["private"], "second.png")),
  ).rejects.toThrow("account changed");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it("rejects import continuations from a closed editor", async () => {
  let live = true;
  const work = captureAccountWork("alice", () => live);
  live = false;
  await expect(
    work.api("imports", { url: "https://example.test" }),
  ).rejects.toThrow("account changed");
  expect(fetchMock).not.toHaveBeenCalled();
});
it("clears private drafts and invalidates queued work at sign-out", async () => {
  const storage: Record<string, unknown> = {
    "little-hint:draft:alice": "private",
    "little-hint:draft-optin:alice": "yes",
    "little-hint:last-account": "alice",
    "little-hint:theme": "dark",
  };
  Object.defineProperty(storage, "getItem", {
    value: (key: string) => storage[key] ?? null,
  });
  Object.defineProperty(storage, "removeItem", {
    value: (key: string) => {
      delete storage[key];
    },
  });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", { removeItem: vi.fn() });
  const work = captureAccountWork("alice");
  await clearPersonalData();
  expect(Object.keys(storage)).toEqual(["little-hint:theme"]);
  expect(() => work.assertCurrent()).toThrow("account changed");
});

it("does not invalidate replacement-session work when old sign-out cleanup completes", async () => {
  vi.stubGlobal("localStorage", { removeItem: vi.fn(), setItem: vi.fn() });
  vi.stubGlobal("sessionStorage", { removeItem: vi.fn() });
  setApiAccount("alice", "old-session");
  const old = captureAccountWork("alice");
  setApiAccount("alice", "replacement-session");
  const replacement = captureAccountWork("alice");
  expect(await clearPersonalData("old-session")).toBe(false);
  expect(() => old.assertCurrent()).toThrow("account changed");
  expect(() => replacement.assertCurrent()).not.toThrow();
});

it("a captured absent session never clears a later sign-in", async () => {
  vi.stubGlobal("localStorage", { removeItem: vi.fn(), setItem: vi.fn() });
  vi.stubGlobal("sessionStorage", { removeItem: vi.fn() });
  setApiAccount(null);
  const absent = currentBrowserSession();
  setApiAccount("alice", "replacement-session");
  const work = captureAccountWork("alice");
  expect(await clearPersonalData(absent)).toBe(false);
  expect(() => work.assertCurrent()).not.toThrow();
});

it("preserves drafts and opt-in changed after sign-out began", async () => {
  const storage: Record<string, string> = {
    "little-hint:drafts:alice": "old",
    "little-hint:draft-optin:alice": "yes",
    "little-hint:drafts:bob": "old bob",
  };
  Object.defineProperties(storage, {
    getItem: { value: (key: string) => storage[key] ?? null },
    removeItem: {
      value: (key: string) => {
        delete storage[key];
      },
    },
  });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", { removeItem: vi.fn() });
  setApiAccount("alice", "old");
  const snapshot = capturePersonalDataSnapshot();
  storage["little-hint:drafts:alice"] = "replacement draft";
  storage["little-hint:drafts:new"] = "new account draft";
  setApiAccount("alice", "replacement");
  await clearPersonalData("old", snapshot);
  expect(storage["little-hint:drafts:alice"]).toBe("replacement draft");
  expect(storage["little-hint:draft-optin:alice"]).toBe("yes");
  expect(storage["little-hint:drafts:new"]).toBe("new account draft");
  expect(storage["little-hint:drafts:bob"]).toBeUndefined();
});

it("discards a slow privacy-sensitive response after observing a new policy", async () => {
  const { api, advancePolicyEpoch } = await import("../src/client/api");
  let release!: (value: unknown) => void;
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const pending = api("lists/example/gift-summary");
  advancePolicyEpoch();
  release({ ok: true, json: async () => ({ gifts: ["Previously visible"] }) });
  await expect(pending).rejects.toThrow("Gifting settings changed");
});
