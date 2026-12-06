import { reconcileOffers } from "./contribution-offers";
import { reconcileGiftLifecycle } from "./gift-lifecycle";
import { schedulePrices } from "./prices";
import { processPrice } from "./price-worker";
import { priceConfig } from "./price-config";
import { recordWorkerMetrics } from "./metrics";
import { ImportPending } from "./brightdata";
import { recordLookupFailure } from "./lookup-diagnostics";
import { pollSmsStatus, alertLowSmsCredit, processSmsLogin } from "./sms";
import {
  deliverWishlistBatch,
  pendingWishlistBatches,
} from "./wishlist-delivery";
import { processDiscovery } from "./gift-discovery-worker";
import { pruneDiscovery } from "./gift-discovery";
import { discoveryConfigForState, effectiveConfig } from "./settings";
import { removeDeletedMedia } from "./media";
import {
  deliverPushBatch,
  pendingPushBatches,
  pushConfiguration,
} from "./push";
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { stamp, archiveDueLists } from "./domain";
import { PgBoss } from "pg-boss";
import {
  readState,
  transact,
  pool,
  smsAndImportLockPool,
  assertDatabaseCompatibility,
} from "./db";
import { lookupDisabledMessage } from "../shared/product-lookup";
import { importProduct } from "./imports";
import { pruneImportCache } from "./import-cache";
import { deliverNotice, pollTelegram } from "./notifications";
import { validateDeployment } from "./deployment";
validateDeployment();
effectiveConfig();
await assertDatabaseCompatibility();
const boss = new PgBoss(process.env.DATABASE_URL!);
boss.on("error", () => console.error("Background queue error."));
await boss.start();
await boss.createQueue("sms-login", {
  policy: "exclusive",
  retryLimit: 0,
  expireInSeconds: 120,
});
await boss.work<{ id: string }>("sms-login", { batchSize: 1 }, async (jobs) => {
  for (const job of jobs) await processSmsLogin(job.data.id);
});
await boss.createQueue("gift-discovery", {
  policy: "exclusive",
  retryLimit: 0,
  expireInSeconds: 240,
});
await boss.work<{ id: string }>(
  "gift-discovery",
  { batchSize: 1 },
  async (jobs) => {
    for (const job of jobs) await processDiscovery(job.data.id);
  },
);
await boss.createQueue("product-import", {
  policy: "exclusive",
  retryLimit: 2,
  retryDelay: 20,
  expireInSeconds: 300,
});
await boss.updateQueue("product-import", { expireInSeconds: 300 });
await boss.createQueue("notification", {
  policy: "exclusive",
  retryLimit: 5,
  retryDelay: 60,
  retryBackoff: true,
  expireInSeconds: 120,
});
await boss.createQueue("wishlist-notification", {
  policy: "exclusive",
  retryLimit: 5,
  retryDelay: 60,
  retryBackoff: true,
  expireInSeconds: 300,
});
await boss.work<{ id: string }>(
  "wishlist-notification",
  { batchSize: 1 },
  async (jobs) => {
    for (const job of jobs) await deliverWishlistBatch(job.data.id);
  },
);
await boss.createQueue("web-push", {
  policy: "exclusive",
  retryLimit: 2,
  retryDelay: 60,
  expireInSeconds: 300,
});
await boss.work<{ ids: string[] }>(
  "web-push",
  { batchSize: 1 },
  async (jobs) => {
    for (const job of jobs) await deliverPushBatch(job.data.ids);
  },
);
await boss.work<{ id: string }>(
  "product-import",
  { batchSize: 1 },
  async (jobs) => {
    for (const job of jobs) {
      const s = await readState(),
        j = s.imports.find((i) => i.id === job.data.id);
      if (
        !j ||
        (j.draft && j.draft.state !== "active") ||
        j.status === "complete" ||
        j.status === "failed"
      )
        continue;
      await transact((s) => {
        const row = s.imports.find((i) => i.id === j.id);
        if (row) row.status = "running";
      });
      try {
        const result = await importProduct(
          j.url,
          j.userId,
          j.forceRefresh,
          j.id,
        );
        await transact((s) => {
          const row = s.imports.find((i) => i.id === j.id);
          if (!row) return;
          if (row.draft && row.draft.state !== "active") return;
          row.status = "complete";
          row.result = result;
          if (
            row.draft?.state === "active" &&
            !s.notices.some((n) => n.importId === row.id)
          )
            s.notices.push({
              ...stamp(),
              userId: row.userId,
              event: "import",
              importId: row.id,
              inbox: true,
              status: "sent",
              attempts: 0,
              delivered: [],
              deliveryChannels: [],
              pushComplete: true,
            });
          row.revision++;
        });
      } catch (error) {
        if (error instanceof ImportPending) continue;
        await transact((s) => {
          const row = s.imports.find((i) => i.id === j.id);
          if (!row) return;
          row.status = "failed";
          recordLookupFailure(row, error);
          row.error =
            error instanceof Error && error.message === lookupDisabledMessage
              ? lookupDisabledMessage
              : "We could not get details from that shop. You can still enter them yourself.";
          row.revision++;
        });
      }
    }
  },
);
await boss.work<{ id: string }>(
  "notification",
  { batchSize: 1 },
  async (jobs) => {
    for (const j of jobs) await deliverNotice(j.data.id);
  },
);
await boss.createQueue("price-check", {
  policy: "exclusive",
  retryLimit: 0,
  expireInSeconds: 360,
});
await boss.work<{ id: string }>(
  "price-check",
  { batchSize: 1 },
  async (jobs) => {
    for (const j of jobs) await processPrice(j.data.id);
  },
);
let busy = false;
let lastCachePrune = 0;
async function dispatch() {
  if (busy) return;
  busy = true;
  try {
    if (Date.now() - lastCachePrune >= 3600000) {
      await pruneImportCache();
      await removeDeletedMedia();
      lastCachePrune = Date.now();
    }
    await writeFile("/tmp/little-hint-worker-heartbeat", String(Date.now()));
    await transact((s) => {
      s.smsChallenges = s.smsChallenges.filter(
        (ch) => ch.userId || Date.now() - Date.parse(ch.createdAt) < 86400000,
      );
      pruneDiscovery(s, discoveryConfigForState(s));
      archiveDueLists(s);
      reconcileGiftLifecycle(s);
      reconcileOffers(s);
      if (effectiveConfig().SCRAPING_PROVIDER !== "none") schedulePrices(s);
      let row = s.usage.find((u) => u.key === "worker-heartbeat");
      if (!row) {
        row = { ...stamp(), key: "worker-heartbeat", count: 0 };
        s.usage.push(row);
      }
      row.count = Date.now();
      if (
        Date.now() -
          (s.usage.find((u) => u.key === "worker-metrics.sampledAt")?.count ??
            0) >=
        60000
      )
        recordWorkerMetrics(s);
    });
    const s = await readState();
    for (const ch of s.smsChallenges.filter(
      (ch) => ch.state === "queued" && ch.purpose === "login",
    ))
      await boss.send("sms-login", { id: ch.id }, { singletonKey: ch.id });
    if (priceConfig().enabled)
      for (const j of s.priceChecks.filter(
        (j) =>
          ["pending", "running"].includes(j.status) &&
          (!j.leaseUntil || Date.parse(j.leaseUntil) <= Date.now()) &&
          (!j.providerState?.nextPollAt ||
            Date.parse(j.providerState.nextPollAt) <= Date.now()),
      ))
        await boss.send("price-check", { id: j.id }, { singletonKey: j.id });
    for (const j of s.giftDiscoveryJobs.filter(
      (j) => j.status === "pending" || j.status === "reviewing",
    ))
      await boss.send("gift-discovery", { id: j.id }, { singletonKey: j.id });
    for (const j of s.imports.filter(
      (j) =>
        (!j.draft || j.draft.state === "active") &&
        (j.status === "pending" || j.status === "running") &&
        (!j.providerState?.nextPollAt ||
          Date.parse(j.providerState.nextPollAt) <= Date.now()) &&
        (!j.unlockerRetry?.nextAttemptAt ||
          Date.parse(j.unlockerRetry.nextAttemptAt) <= Date.now()),
    ))
      await boss.send("product-import", { id: j.id }, { singletonKey: j.id });
    for (const n of s.notices.filter(
      (n) => !n.batchId && n.status === "pending",
    ))
      await boss.send("notification", { id: n.id }, { singletonKey: n.id });
    for (const batch of pushConfiguration() ? pendingPushBatches(s) : [])
      await boss.send(
        "web-push",
        { ids: batch.map((n) => n.id) },
        { singletonKey: batch[0].id },
      );
    for (const batch of pendingWishlistBatches(s))
      await boss.send(
        "wishlist-notification",
        { id: batch.id },
        { singletonKey: batch.id },
      );
    await pollSmsStatus();
    await alertLowSmsCredit();
    await pollTelegram();
  } catch {
    console.error("Background dispatch unavailable; will retry.");
  } finally {
    busy = false;
  }
}
await dispatch();
const timer = setInterval(dispatch, 10000);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    clearInterval(timer);
    await boss.stop();
    await Promise.all([pool.end(), smsAndImportLockPool.end()]);
    process.exit(0);
  });
console.log("Little Hint worker ready.");
