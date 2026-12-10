import { clearProductImages, captureProductImages } from "./image-store";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), passkeyClient()],
});
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export class PolicyReviewError extends Error {
  constructor(
    message: string,
    public acknowledge: () => void,
  ) {
    super(message);
  }
}
let policyEpoch = 0;
export function advancePolicyEpoch() {
  policyEpoch++;
}
export class ApiTimeoutError extends Error {
  constructor() {
    super("Little Hint took too long to respond. Please try again.");
    this.name = "ApiTimeoutError";
  }
}
export const isConnectionError = (error: unknown) =>
  error instanceof TypeError ||
  error instanceof ApiTimeoutError ||
  (error instanceof ApiError && error.status >= 500);
let pendingWrites = 0;
let accountId: string | null = null;
let browserSessionId: string | null = null;
let generation = 0;
let accountRequests = new AbortController();
const uncertain = new Map<string, string>();
export function setApiAccount(id: string | null, sessionId?: string) {
  const nextSessionId = id ? (sessionId ?? null) : null;
  if (id === accountId && nextSessionId === browserSessionId) return;
  accountId = id;
  browserSessionId = nextSessionId;
  generation++;
  accountRequests.abort();
  accountRequests = new AbortController();
  uncertain.clear();
}
export const currentBrowserSession = () => browserSessionId;
export const hasPendingWrites = () => pendingWrites > 0;
const accountClearSignal = "little-hint:account-clear";
const accountChannel =
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel(accountClearSignal)
    : undefined;
function invalidateLocalAccount(expectedSessionId: string | null) {
  if (expectedSessionId !== browserSessionId) return false;
  setApiAccount(null);
  try {
    sessionStorage.removeItem("little-hint:scroll");
  } catch {
    /* Storage may be unavailable. */
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("little-hint:account-cleared"));
  return true;
}
function receiveAccountClear(data: unknown) {
  if (
    data &&
    typeof data === "object" &&
    "sessionId" in data &&
    typeof data.sessionId === "string"
  )
    invalidateLocalAccount(data.sessionId);
}
if (accountChannel)
  accountChannel.onmessage = (event) => receiveAccountClear(event.data);
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key === accountClearSignal && event.newValue) {
      try {
        receiveAccountClear(JSON.parse(event.newValue));
      } catch {
        /* Ignore malformed storage signals. */
      }
    }
  });
export async function api<T = any>(
  path: string,
  body?: unknown,
  options?: {
    signal?: AbortSignal;
    idempotencyKey?: string;
    timeoutMs?: number;
    expectedAccount?: string;
    expectedSession?: string | null;
  },
): Promise<T> {
  const epoch = generation;
  const policy = policyEpoch;
  if (options?.expectedAccount && options.expectedAccount !== accountId)
    throw new Error("Your account changed. Reopen this page to continue.");
  const expectedSession =
    options?.expectedSession === undefined
      ? browserSessionId
      : options.expectedSession;
  if (expectedSession !== browserSessionId)
    throw new Error("Your account changed. Reopen this page to continue.");
  const operation =
    body === undefined ? undefined : JSON.stringify([path, body]);
  const key =
    options?.idempotencyKey ??
    (operation ? (uncertain.get(operation) ?? crypto.randomUUID()) : undefined);
  if (operation && key) uncertain.set(operation, key);
  if (body !== undefined) pendingWrites++;
  const controller = options?.timeoutMs ? new AbortController() : undefined;
  const signal = controller
    ? options?.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal
    : options?.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = async () => {
      const response = await fetch(`/api/v1/${path}`, {
        credentials: "same-origin",
        signal,
        method: body === undefined ? "GET" : "POST",
        headers:
          body === undefined
            ? path === "world"
              ? { "X-Little-Hint-World": "paged-v1" }
              : {}
            : {
                "Content-Type": "application/json",
                "Idempotency-Key": key!,
                ...(expectedSession
                  ? { "X-Little-Hint-Session": expectedSession }
                  : {}),
                ...(accountId
                  ? {
                      "X-Little-Hint-Account":
                        options?.expectedAccount ?? accountId,
                    }
                  : {}),
              },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await response.json().catch((error) => {
        if (!response.ok)
          throw new ApiError(
            response.status,
            "Unable to complete this request.",
          );
        throw error;
      });
      return { response, data };
    };
    const { response, data } = controller
      ? await Promise.race([
          request(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              reject(new ApiTimeoutError());
              controller.abort();
            }, options!.timeoutMs);
          }),
        ])
      : await request();
    if (epoch !== generation && path !== "world")
      throw new Error("Your account changed. Reopen this page to continue.");
    // A retry can be rate-limited after the original request already committed.
    // Only a confirmed success resolves an uncertain operation.
    if (operation && response.ok) uncertain.delete(operation);
    if (!response.ok)
      throw new ApiError(
        response.status,
        data?.error ?? "Unable to complete this request.",
      );
    if (body === undefined && path !== "world" && policy !== policyEpoch)
      throw new Error("Gifting settings changed. Refresh this view.");
    return data;
  } finally {
    clearTimeout(timer);
    if (body !== undefined) pendingWrites--;
  }
}
// Keep continuations bound to the account that started the work, including an
// A -> B -> A transition. The server also checks the actor if cookies changed
// in another tab before this tab has refreshed its world.
export function captureAccountWork(id: string, live = () => true) {
  const epoch = generation;
  const signal = accountRequests.signal;
  const sessionId = browserSessionId;
  const isCurrent = () => live() && id === accountId && epoch === generation;
  const assertCurrent = () => {
    if (!isCurrent())
      throw new Error("Your account changed. Reopen this page to continue.");
  };
  return {
    isCurrent,
    assertCurrent,
    async api<T = any>(
      path: string,
      body?: unknown,
      options?: Parameters<typeof api>[2],
    ): Promise<T> {
      assertCurrent();
      const result = await api<T>(path, body, {
        ...options,
        expectedAccount: id,
        expectedSession: sessionId,
        signal: options?.signal
          ? AbortSignal.any([signal, options.signal])
          : signal,
      });
      assertCurrent();
      return result;
    },
    async upload(file: File): Promise<{ url: string }> {
      assertCurrent();
      const response = await fetch("/api/v1/media", {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Little-Hint-Account": id,
          ...(sessionId ? { "X-Little-Hint-Session": sessionId } : {}),
        },
        body: file,
      });
      const result = await response.json();
      assertCurrent();
      if (!response.ok) throw new ApiError(response.status, result.error);
      return result;
    },
  };
}
export function capturePersonalDataSnapshot() {
  const drafts = Object.fromEntries(
    Object.keys(localStorage)
      .filter(
        (k) =>
          k.startsWith("little-hint:draft") || k === "little-hint:last-account",
      )
      .map((k) => [k, localStorage.getItem(k)]),
  );
  return { drafts, images: captureProductImages() };
}
export async function clearPersonalData(
  expectedSessionId: string | null = browserSessionId,
  snapshot = capturePersonalDataSnapshot(),
) {
  const cleared = invalidateLocalAccount(expectedSessionId);
  const clearedGeneration = generation;
  const { drafts } = snapshot;
  const removable = Object.entries(drafts).filter(([key, value]) => {
    if (localStorage.getItem(key) !== value) return false;
    if (key.startsWith("little-hint:draft-optin:")) {
      const dataKey = key.replace("draft-optin:", "drafts:");
      if (localStorage.getItem(dataKey) !== (drafts[dataKey] ?? null))
        return false;
    }
    return true;
  });
  for (const [key] of removable) localStorage.removeItem(key);
  try {
    if (expectedSessionId) {
      const signal = {
        sessionId: expectedSessionId,
        nonce: crypto.randomUUID(),
      };
      if (accountChannel) accountChannel.postMessage(signal);
      else localStorage.setItem(accountClearSignal, JSON.stringify(signal));
    }
  } catch {
    /* Other tabs still reject writes against the authenticated actor. */
  }
  await clearProductImages(true, expectedSessionId, await snapshot.images);
  return cleared && clearedGeneration === generation;
}
export const dollars = (cents: number | null | undefined) =>
  cents == null
    ? "Price not added"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: cents % 100 ? 2 : 0,
      }).format(cents / 100);
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
