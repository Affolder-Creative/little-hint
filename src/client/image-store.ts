import { productImageAccept } from "./image-format";
import { productItems } from "../shared/item-groups";
import { itemPhotos } from "../shared/item-photos";
import type { World } from "../shared/model";

const DB = "little-hint-product-images-v1";
const SIGNAL = "little-hint:image-clear";
const channel =
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel(SIGNAL)
    : undefined;
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_ENTRIES = 200;
const AGE = 30 * 86400000;
type Usage = {
  key: string;
  account: string;
  sessionId?: string | null;
  url: string;
  used: number;
  size: number;
};
type StoredEntry = Usage & { bytes: ArrayBuffer; type: string };
async function entries() {
  return transaction<Usage[]>("readonly", (store) => store.getAll(), "usage");
}
let account = "";
let allowed = new Set<string>();
let enabled = false;
let prefetchEnabled = false;
let generation = 0;
let browserSessionId: string | null = null;
let revocationVersion = 0;
let accessVersion = 0;
const accessRequests = new Map<string, number>();
const revocations = new Map<string, { version: number; cleaned: boolean }>();
let prefetchEpoch = 0;
let database: Promise<IDBDatabase> | undefined;
const memory = new Map<string, Blob>();
const pending = new Map<
  string,
  { promise: Promise<Blob>; controller: AbortController; speculative: boolean }
>();
let writes: Promise<unknown> = Promise.resolve();
const mediaUrl = /^\/api\/v1\/media\/[^/?]+$/;
const imageViewers = new Map<
  string,
  Set<{ revoke: () => void; restore: () => void }>
>();

export function onProductImageRevoked(
  url: string,
  revoke: () => void,
  restore: () => void,
) {
  if (!mediaUrl.test(url)) return () => {};
  const viewers = imageViewers.get(url) ?? new Set();
  imageViewers.set(url, viewers);
  const viewer = { revoke, restore };
  viewers.add(viewer);
  if (revocations.has(url) && !allowed.has(url)) revoke();
  return () => {
    viewers.delete(viewer);
    if (!viewers.size) imageViewers.delete(url);
  };
}

function revokeProductImages(urls: Set<string>) {
  const denied = new Map<string, { version: number; cleaned: boolean }>();
  const version = ++revocationVersion;
  for (const url of urls) {
    const revocation = { version, cleaned: false };
    revocations.set(url, revocation);
    accessRequests.set(url, ++accessVersion);
    denied.set(url, revocation);
    allowed.delete(url);
  }
  for (const key of memory.keys())
    if (urls.has(key.split("?")[0])) memory.delete(key);
  for (const [key, task] of pending)
    if (urls.has(key.split("?")[0])) {
      task.controller.abort();
      pending.delete(key);
    }
  for (const url of urls)
    imageViewers.get(url)?.forEach((viewer) => viewer.revoke());
  return denied;
}

function grantPhoto(url: string, version = ++accessVersion) {
  accessRequests.set(url, version);
  const restore = !allowed.has(url);
  allowed.delete(url);
  allowed.add(url);
  if (restore) imageViewers.get(url)?.forEach((viewer) => viewer.restore());
}

function db() {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("images", { keyPath: "key" });
      request.result.createObjectStore("usage", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Image storage unavailable"));
  }));
}
async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  name = "images",
): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(name, mode);
    const request = run(tx.objectStore(name));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const imageStorageLock = <T,>(task: () => Promise<T>): Promise<T> =>
  navigator.locks
    ? navigator.locks.request("little-hint:image-storage", task)
    : task();
async function updateStores(
  run: (images: IDBObjectStore, usage: IDBObjectStore) => void,
) {
  return imageStorageLock(async () => {
    const database = await db();
    return new Promise<void>((resolve, reject) => {
      const tx = database.transaction(["images", "usage"], "readwrite");
      run(tx.objectStore("images"), tx.objectStore("usage"));
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  });
}
const removeEntry = (key: string) =>
  updateStores((images, usage) => {
    images.delete(key);
    usage.delete(key);
  });
function write(run: () => Promise<unknown>) {
  writes = writes
    .catch(() => {})
    .then(run)
    .catch(() => {});
  return writes;
}
export function imageCacheKey(owner: string, url: string) {
  return `${owner}|v1|${url}`;
}
export function retainedImages<T extends { used: number; size: number }>(
  entries: T[],
  now = Date.now(),
) {
  let bytes = 0;
  return entries
    .sort((a, b) => b.used - a.used)
    .filter((entry, index) => {
      bytes += entry.size;
      return (
        index < MAX_ENTRIES && bytes <= MAX_BYTES && now - entry.used < AGE
      );
    });
}
function remember(url: string, blob: Blob) {
  memory.delete(url);
  memory.set(url, blob);
  let bytes = [...memory.values()].reduce((sum, b) => sum + b.size, 0);
  while (memory.size > 20 || bytes > 10 * 1024 * 1024) {
    const key = memory.keys().next().value!;
    bytes -= memory.get(key)!.size;
    memory.delete(key);
  }
}
function cancel(speculativeOnly = false) {
  for (const [url, task] of pending) {
    if (!speculativeOnly || task.speculative) {
      task.controller.abort();
      pending.delete(url);
    }
  }
}
export function captureProductImages() {
  // Queue the cross-tab lock synchronously, before any auth request can begin.
  return imageStorageLock(entries).catch(() => [] as Usage[]);
}
export async function clearProductImages(
  broadcast = true,
  expectedSessionId?: string | null,
  captured: Usage[] = [],
) {
  const clearView =
    expectedSessionId === undefined || expectedSessionId === browserSessionId;
  if (clearView) {
    browserSessionId = null;
    generation++;
    prefetchEpoch++;
    account = "";
    enabled = prefetchEnabled = false;
    allowed.clear();
    revocations.clear();
    accessRequests.clear();
    cancel();
    memory.clear();
    window.dispatchEvent(new Event("product-images-cleared"));
  }
  if (broadcast) {
    try {
      const message = {
        sessionId: expectedSessionId,
        captured,
        nonce: crypto.randomUUID(),
      };
      if (channel) channel.postMessage(message);
      else localStorage.setItem(SIGNAL, JSON.stringify(message));
    } catch {
      /* Storage can be unavailable. */
    }
  }
  await write(() =>
    updateStores((images, usage) => {
      if (expectedSessionId === undefined) {
        images.clear();
        usage.clear();
        return;
      }
      const cursor = usage.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        const entry = row.value as Usage;
        const prior = captured.find((item) => item.key === entry.key);
        if (
          !entry.sessionId ||
          entry.sessionId === expectedSessionId ||
          (prior && JSON.stringify(prior) === JSON.stringify(entry))
        ) {
          images.delete(entry.key);
          row.delete();
        }
        row.continue();
      };
    }),
  );
}
if (channel)
  channel.onmessage = (event) => {
    void clearProductImages(false, event.data?.sessionId, event.data?.captured);
  };
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key === SIGNAL && event.newValue) {
      try {
        const data = JSON.parse(event.newValue);
        void clearProductImages(false, data.sessionId, data.captured);
      } catch {}
    }
  });
if (typeof window !== "undefined")
  window.addEventListener("offline", () => cancelImagePrefetch());
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelImagePrefetch();
  });

export function configureProductImages(world: World | null | undefined) {
  if (!world) {
    if (account) void clearProductImages(true, browserSessionId);
    return;
  }
  // Without cross-tab ordering, use network photos rather than persist private bytes.
  const nextEnabled = world.imageDelivery?.cacheEnabled === true && !!navigator.locks;
  if (
    (account &&
      (account !== world.me.id ||
        browserSessionId !== (world.browserSessionId ?? null))) ||
    (enabled && !nextEnabled)
  )
    void clearProductImages(true, browserSessionId);
  account = world.me.id;
  browserSessionId = world.browserSessionId ?? null;
  enabled = nextEnabled;
  prefetchEnabled = enabled && world.imageDelivery?.prefetchEnabled === true;
  if (world.paged) {
    void validateProductImages(world.me.id);
    return;
  }
  const next = new Set(
    [...world.items, ...productItems(world.items)]
      .flatMap(itemPhotos)
      .filter(Boolean),
  );
  const denied = revokeProductImages(
    new Set(
      [...allowed, ...imageViewers.keys()].filter((url) => !next.has(url)),
    ),
  );
  const revalidate: string[] = [];
  for (const url of next) {
    if (revocations.has(url) && !allowed.has(url)) revalidate.push(url);
    else if (!allowed.has(url)) grantPhoto(url);
  }
  for (let i = 0; i < revalidate.length; i += 200)
    void validateBatch(
      revalidate.slice(i, i + 200),
      [],
      account,
      generation,
    ).catch(() => {});
  if (!prefetchEnabled) cancelImagePrefetch();
  for (const url of memory.keys()) if (!permitted(url)) memory.delete(url);
  for (const [url, task] of pending)
    if (!permitted(url)) {
      task.controller.abort();
      pending.delete(url);
    }
  const owner = account;
  void write(async () => {
    const records = await entries();
    const keep = new Set(
      retainedImages(
        records.filter(
          (e) =>
            enabled && e.account === owner && next.has(e.url.split("?")[0]),
        ),
      ).map((e) => e.key),
    );
    for (const entry of records)
      if (!keep.has(entry.key)) await removeEntry(entry.key);
    for (const revocation of denied.values()) revocation.cleaned = true;
  });
}
function permitted(url: string) {
  return (
    enabled &&
    /^\/api\/v1\/media\/[^/?]+(?:\?size=card)?$/.test(url) &&
    allowed.has(url.split("?")[0])
  );
}
export function cachedProductImage(url: string) {
  return permitted(url) ? memory.get(url) : undefined;
}
export function canPrefetchImages() {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return (
    prefetchEnabled &&
    ![...pending.values()].some((task) => !task.speculative) &&
    navigator.onLine &&
    !document.hidden &&
    !connection?.saveData &&
    !["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")
  );
}
export async function loadProductImage(
  url: string,
  speculative = false,
): Promise<Blob> {
  if (!permitted(url) || (speculative && !canPrefetchImages()))
    throw new Error("Image cache unavailable");
  if (!speculative) {
    // A requested detail image adopts its prefetch; unrelated speculative work yields.
    const own = pending.get(url);
    if (own) own.speculative = false;
    cancel(true);
  }
  const cached = memory.get(url);
  if (cached) {
    remember(url, cached);
    return cached;
  }
  const prior = pending.get(url);
  if (prior) return prior.promise;
  const epoch = generation,
    ownerSession = browserSessionId,
    owner = account;
  const photo = url.split("?")[0];
  const revocation = revocations.get(photo);
  const key = imageCacheKey(owner, url);
  const controller = new AbortController();
  const valid = () =>
    generation === epoch &&
    browserSessionId === ownerSession &&
    account === owner &&
    revocations.get(photo) === revocation &&
    permitted(url) &&
    !controller.signal.aborted;
  const promise = (async () => {
    let blob: Blob | undefined;
    try {
      // A fresh grant can arrive while deletion is still queued.
      if (!revocation || revocation.cleaned) {
        const entry = await transaction<StoredEntry | undefined>(
          "readonly",
          (store) => store.get(key),
        );
        if (entry && Date.now() - entry.used < AGE)
          blob = new Blob([entry.bytes], { type: entry.type });
      }
    } catch {
      /* Use the network when storage is unavailable. */
    }
    if (!valid()) throw new Error("Image access changed");
    if (!blob) {
      const accept = await productImageAccept();
      if (!valid()) throw new Error("Image access changed");
      const response = await fetch(url, {
        headers: { Accept: accept },
        signal: controller.signal,
        credentials: "same-origin",
        cache: "no-store",
        priority: speculative ? "low" : "high",
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/")
      )
        throw new Error("Photo unavailable");
      blob = await response.blob();
    }
    if (!valid()) throw new Error("Image access changed");
    remember(url, blob);
    const saved = blob;
    void write(async () => {
      if (!valid()) return;
      const bytes = await saved.arrayBuffer();
      if (!valid()) return;
      const usage: Usage = {
        key,
        account: owner,
        sessionId: ownerSession,
        url,
        size: bytes.byteLength,
        used: Date.now(),
      };
      await updateStores((images, metadata) => {
        if (!valid()) return;
        images.put({ ...usage, bytes, type: saved.type } satisfies StoredEntry);
        metadata.put(usage);
      });
      const records = await entries();
      const keep = new Set(retainedImages(records).map((e) => e.key));
      for (const entry of records)
        if (!keep.has(entry.key)) await removeEntry(entry.key);
    });
    return blob;
  })();
  pending.set(url, { promise, controller, speculative });
  try {
    return await promise;
  } finally {
    if (pending.get(url)?.promise === promise) pending.delete(url);
  }
}
const prefetchQueue: Array<{ url: string; epoch: number; batch: number }> = [];
let prefetchRunning = false;
export function prefetchProductImage(url: string, prioritize = false) {
  if (!canPrefetchImages() || memory.has(url) || pending.has(url)) return;
  const prior = prefetchQueue.findIndex((task) => task.url === url);
  if (prior >= 0) prefetchQueue.splice(prior, 1);
  const task = { url, epoch: generation, batch: prefetchEpoch };
  if (prioritize) prefetchQueue.unshift(task);
  else prefetchQueue.push(task);
  void drainPrefetch();
}
async function drainPrefetch() {
  if (prefetchRunning) return;
  prefetchRunning = true;
  try {
    while (prefetchQueue.length) {
      const task = prefetchQueue.shift()!;
      if (
        task.epoch === generation &&
        task.batch === prefetchEpoch &&
        canPrefetchImages()
      )
        await loadProductImage(task.url, true).catch(() => {});
    }
  } finally {
    prefetchRunning = false;
  }
}

export function cancelImagePrefetch() {
  prefetchQueue.length = 0;
  prefetchEpoch++;
  cancel(true);
}
export function forgetProductImage(url: string) {
  memory.delete(url);
  const key = imageCacheKey(account, url);
  return write(() => removeEntry(key));
}

/** Wait for pending persistence work when checking durable storage. */
export function flushImageWrites() {
  return writes;
}

/** Capture before requesting the collection, not when its response arrives. */
export function captureImageGrant() {
  return { generation, revocationVersion, accessVersion: ++accessVersion };
}

/** Grants are ephemeral and come only from a fresh authorized API response. */
export function grantProductImages(
  owner: string,
  value: unknown,
  request: ReturnType<typeof captureImageGrant>,
) {
  if (owner !== account || request.generation !== generation) return;
  const visit = (value: unknown, depth = 0) => {
    if (depth > 3 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const v of value.slice(0, 200)) visit(v, depth + 1);
      return;
    }
    const row = value as Record<string, unknown>;
    for (const photo of itemPhotos(row)) {
      if (!mediaUrl.test(photo)) continue;
      if (
        (revocations.get(photo)?.version ?? 0) > request.revocationVersion ||
        (accessRequests.get(photo) ?? 0) > request.accessVersion
      )
        continue;
      grantPhoto(photo, request.accessVersion);
    }
    for (const key of ["rows", "item", "gift"]) visit(row[key], depth + 1);
  };
  visit(value);
  while (allowed.size > 200) allowed.delete(allowed.values().next().value!);
}
async function validateProductImages(owner: string) {
  const epoch = generation;
  try {
    const records = await entries().catch(() => []);
    if (owner !== account || epoch !== generation) return;
    const urls = [
      ...new Set([
        ...imageViewers.keys(),
        ...allowed,
        ...records
          .filter((e) => e.account === owner)
          .map((e) => e.url.split("?")[0]),
      ]),
    ];
    const batches = [];
    for (let i = 0; i < urls.length; i += 200)
      batches.push(
        validateBatch(urls.slice(i, i + 200), records, owner, epoch),
      );
    await Promise.all(batches);
  } catch {
    /* A failed refresh does not grant access to previously unseen images. */
  }
}

async function validateBatch(
  urls: string[],
  records: Usage[],
  owner: string,
  epoch: number,
) {
  const requestedVersion = revocationVersion;
  const requestId = ++accessVersion;
  for (const url of urls) accessRequests.set(url, requestId);
  const response = await fetch(
    `/api/v1/media/access?ids=${encodeURIComponent(urls.map((u) => u.split("/").pop()).join(","))}`,
    { credentials: "same-origin" },
  );
  if (!response.ok || owner !== account || epoch !== generation) return;
  const ids = (await response.json()) as string[];
  if (owner !== account || epoch !== generation) return;
  const permittedUrls = new Set(ids.map((id) => `/api/v1/media/${id}`));
  urls = urls.filter((url) => accessRequests.get(url) === requestId);
  const denied = revokeProductImages(
    new Set(urls.filter((url) => !permittedUrls.has(url))),
  );
  for (const url of urls)
    if (
      permittedUrls.has(url) &&
      (revocations.get(url)?.version ?? 0) <= requestedVersion
    )
      grantPhoto(url, requestId);
  await write(() =>
    updateStores((images, usage) => {
      const remove = (key: string) => {
        images.delete(key);
        usage.delete(key);
      };
      for (const row of records) if (row.account !== owner) remove(row.key);
      // A rendition may have been persisted while the access request was pending.
      for (const url of denied.keys()) {
        remove(imageCacheKey(owner, url));
        remove(imageCacheKey(owner, `${url}?size=card`));
      }
    }),
  );
  for (const revocation of denied.values()) revocation.cleaned = true;
}
