import assert from "node:assert/strict";
import { createHash } from "node:crypto";
function currentViewContract(value, records, userId) {
  if (Array.isArray(value))
    return value.map((child) => currentViewContract(child, records, userId));
  if (!value || typeof value !== "object") return value;
  const view = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      currentViewContract(child, records, userId),
    ]),
  );
  // The pinned release inferred shopping eligibility from isRecipient. Its
  // fixture has signed-in recipients, for whom the new explicit flag is equal.
  // Keep every existing field, including all reservation and privacy evidence.
  if (typeof view.isRecipient === "boolean" && !Object.hasOwn(view, "canShop"))
    view.canShop = !view.isRecipient;
  // New view metadata is derived from retained baseline records, never from
  // candidate output. Preserve existing values so corruption and leaks fail.
  if (typeof view.isRecipient === "boolean") {
    const item = records.find(
      (r) => r.kind === "items" && r.id === view.id,
    )?.data;
    if (item) {
      // Retained gift views prove visibility. Only their creator can reuse a
      // published root idea, including an archive. Wish editing/admin rights
      // never grant this capability. Preserve any explicit candidate value.
      if (userId && !Object.hasOwn(view, "canReuseIdea"))
        view.canReuseIdea =
          item.creatorId === userId &&
          !item.listId &&
          !item.parentItemId &&
          !item.deletedAt &&
          item.publicationState !== "draft";
      if (!Object.hasOwn(view, "visibilityScope")) {
        if (
          !item.listId &&
          ["private", "hidden", "visible"].includes(item.visibility)
        )
          view.visibilityScope =
            item.visibility === "private" ? "only-me" : "shared";
        else if (item.listId) {
          const list = records.find(
            (r) => r.kind === "lists" && r.id === item.listId,
          )?.data;
          // The pinned fixture's wishes have groups with multiple account holders.
          // Prove another reader from retained records; do not guess for other lists.
          const readers = new Set(
            records
              .filter(
                (r) => r.kind === "groups" && list?.groupIds?.includes(r.id),
              )
              .flatMap((r) => r.data.memberIds)
              .filter((id) =>
                records.some(
                  (r) =>
                    r.kind === "people" &&
                    r.data.userId === id &&
                    !r.data.mergedIntoId,
                ),
              ),
          );
          if (!list?.deletedAt && readers.size > 1)
            view.visibilityScope = "shared";
        }
      }
      // Recipient-visible content now exposes a discussion. For the pinned
      // fixture, which has no notes on these items, derive only an empty list.
      // Never discard candidate notes or allow this on surprise content.
      const recipientVisible = item.listId
        ? records.find((r) => r.kind === "lists" && r.id === item.listId)?.data
            .mode === "transparent"
        : item.visibility === "visible";
      if (
        view.isRecipient === true &&
        recipientVisible &&
        item.publicationState !== "draft" &&
        !Object.hasOwn(view, "comments") &&
        !records.some((r) => r.kind === "comments" && r.data.itemId === item.id)
      )
        view.comments = [];
      if (
        !Object.hasOwn(view, "individuallyArchived") &&
        typeof item.archived === "boolean"
      )
        view.individuallyArchived = item.archived;
      if (
        item.listId &&
        view.canEdit === true &&
        !Object.hasOwn(view, "creatorName")
      )
        view.creatorName =
          records.find(
            (r) => r.kind === "people" && r.data.userId === item.creatorId,
          )?.data.name ?? "Former member";
    }
  }
  return view;
}
function currentViewsContract(views, evidence) {
  return Object.fromEntries(
    Object.entries(stableCollectionViews(views)).map(([email, view]) => [
      email,
      currentViewContract(
        view,
        evidence.records,
        evidence.users.find((user) => user.email === email)?.id,
      ),
    ]),
  );
}
// Schema 9 adds a baseline only: derive its exact expected fields from the
// released snapshot, never from candidate output. All prior evidence stays strict.
function lifecycleMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const reservations = new Map();
  for (const row of migrated.records) {
    if (row.kind !== "reservations") continue;
    const r = row.data;
    const item = migrated.records.find(
      (v) => v.kind === "items" && v.id === r.itemId,
    )?.data;
    const list = migrated.records.find(
      (v) => v.kind === "lists" && v.id === item?.listId,
    )?.data;
    const visible = Object.values(migrated.views)
      .flatMap((v) => v.buying ?? [])
      .find((v) => v.id === r.id)?.item;
    r.sourceState ??=
      item?.deletedAt || list?.deletedAt
        ? "removed"
        : !visible
          ? "unavailable"
          : visible.archived
            ? "archived"
            : "active";
    r.sourceVersion ??= 1;
    if (visible) r.sourceRecipientIds ??= item.recipientIds;
    reservations.set(r.id, r);
  }
  for (const view of Object.values(migrated.views)) {
    for (const buying of view.buying ?? []) {
      const r = reservations.get(buying.id);
      assert.ok(r, "Buying record must have retained reservation evidence");
      const requiresReview = r.sourceState !== "active";
      buying.sourceState = r.sourceState;
      buying.sourceVersion = r.sourceVersion;
      if (r.sourceRecipientIds)
        buying.sourceRecipientIds = r.sourceRecipientIds;
      buying.sourceReviewedBy = {};
      buying.planActions = {
        canRecordPurchase:
          !!buying.item &&
          (buying.item.canShop ?? !buying.item.isRecipient) &&
          !requiresReview,
        canRelease: buying.quantity > buying.purchased,
        requiresReview,
      };
    }
    for (const entry of view.contributionHistory ?? []) {
      const r = reservations.get(entry.contribution.reservationId);
      assert.ok(
        r,
        "Contribution history must have retained reservation evidence",
      );
      entry.sourceState = r.sourceState;
    }
  }
  return migrated;
}
// Schema 13 changes write authority, never the set of visible records. Derive
// the expected flags from the released records and authenticated user evidence.
function administrationMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const rows = (kind) =>
    migrated.records.filter((r) => r.kind === kind).map((r) => r.data);
  const people = rows("people"),
    groups = rows("groups"),
    lists = rows("lists"),
    items = rows("items");
  for (const group of groups) group.adminIds ??= [];
  for (const [email, view] of Object.entries(migrated.views)) {
    const userId = migrated.users.find((u) => u.email === email)?.id;
    if (!userId) continue;
    const appAdmin = people.some(
      (p) => p.userId === userId && p.admin && !p.mergedIntoId,
    );
    const controls = (id) =>
      people.some(
        (p) =>
          p.id === id &&
          (p.userId === userId || (!p.userId && p.guardians?.includes(userId))),
      );
    const manages = (g) =>
      appAdmin ||
      (g.memberIds.includes(userId) &&
        (g.ownerId === userId || g.adminIds.includes(userId)));
    const audience = (ids) =>
      appAdmin || groups.some((g) => ids.includes(g.id) && manages(g));
    for (const g of view.groups ?? []) {
      const retained = groups.find((r) => r.id === g.id);
      assert.ok(retained, "Group view must have retained evidence");
      g.adminIds = retained.adminIds;
      g.canAdminister = manages(retained);
    }
    for (const l of view.lists ?? []) {
      const retained = lists.find((r) => r.id === l.id);
      assert.ok(retained, "List view must have retained evidence");
      l.canManagePolicy = l.canEdit;
      l.canViewGiftSummary = retained.ownerIds.some(controls);
      l.canEdit ||=
        retained.groupIds.some((id) =>
          groups.some((g) => g.id === id && g.memberIds.includes(userId)),
        ) && audience(retained.groupIds);
    }
    for (const l of view.lists ?? [])
      if (Object.hasOwn(l, "canManageSettings"))
        l.canManageSettings =
          !lists.find((r) => r.id === l.id).groupEventId && l.canEdit;
    function gifts(value) {
      if (Array.isArray(value)) {
        value.forEach(gifts);
        return;
      }
      if (!value || typeof value !== "object") return;
      if (typeof value.isRecipient === "boolean") {
        const item = items.find((i) => i.id === value.id);
        assert.ok(item, "Gift view must have retained evidence");
        const ordinary = value.canEdit;
        const ids = item.listId
          ? (lists.find((l) => l.id === item.listId)?.groupIds ?? [])
          : item.groupIds;
        value.canEdit ||=
          item.publicationState !== "draft" && audience(ids ?? []);
        value.adminDetailsOnly = value.canEdit && !ordinary;
        if (value.canEdit && item.lastEditorId)
          value.lastEditorName =
            people.find((p) => p.userId === item.lastEditorId)?.name ??
            "Former member";
        for (const note of value.comments ?? [])
          if (value.canEdit && audience(ids ?? [])) note.canDelete = true;
      }
      Object.values(value).forEach(gifts);
    }
    gifts(view);
    for (const exchange of view.exchanges ?? []) {
      const group = groups.find((g) => g.id === exchange.groupId);
      assert.ok(group, "Exchange must have retained group evidence");
      exchange.canManage =
        group.memberIds.includes(userId) &&
        (manages(group) || !!group.eventLeaderIds?.includes(userId));
    }
  }
  return migrated;
}
// Match the migration's conservative duplicate key without importing candidate
// application code: this contract also runs inside the pinned release image.
function offerUrlKey(value) {
  try {
    const url = new URL(value);
    if (
      !/^https?:$/.test(url.protocol) ||
      url.username ||
      url.password ||
      (url.port && !["80", "443"].includes(url.port)) ||
      /\/(auth|login|account|checkout|cart|password|reset|invite|share)(\/|$)/i.test(
        url.pathname,
      )
    )
      return value;
    url.hash = "";
    const amazon =
      /(^|\.)amazon\.(com|ca|co\.uk|de|fr|it|es|com\.au|co\.jp)$/.test(
        url.hostname,
      );
    const allowed = new Set([
      "id",
      "pid",
      "product_id",
      "variant",
      "sku",
      "color",
      "colour",
      "size",
      "currency",
      "locale",
      "lang",
      "country",
      "th",
      "psc",
    ]);
    for (const key of [...url.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (
        lower.startsWith("utm_") ||
        ["gclid", "fbclid", "msclkid"].includes(lower) ||
        (amazon && ["tag", "ref"].includes(lower))
      )
        url.searchParams.delete(key);
      else if (!allowed.has(lower)) return value;
    }
    return url.href;
  } catch {
    return value;
  }
}

// Schema 14 preserves scalar URLs/prices and all buying/privacy evidence. Only
// new UUIDs are nondeterministic; validate their freshness and bind each exact
// value across persisted offers and every visible copy before comparing all data.
function shoppingMigrationContract(evidence, actual) {
  const migrated = structuredClone(evidence);
  const identifiers = new Set();
  function remember(value) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if ((key === "id" || key === "generation") && typeof child === "string")
        identifiers.add(child);
      remember(child);
    }
  }
  remember(evidence);
  const freshUuid = (value) => {
    assert.equal(typeof value, "string", "Migration must generate a UUID");
    assert.match(
      value,
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i,
    );
    assert.ok(!identifiers.has(value), "Migration UUID must be new and unique");
    identifiers.add(value);
    return value;
  };
  const changed = new Map();
  for (const row of migrated.records) {
    const item = row.data;
    if (
      row.kind === "priceChecks" &&
      ["pending", "running"].includes(item.status)
    ) {
      delete item.leaseUntil;
      delete item.token;
      Object.assign(item, {
        status: "failed",
        outcome: "skipped",
        error: "Superseded by shopping-offer migration.",
      });
    }
    if (row.kind !== "items" || item.shoppingOffers) continue;
    const candidate = actual.records?.find(
      (r) => r.kind === "items" && r.id === row.id,
    )?.data;
    const offers = [];
    if (item.url) {
      let label = "Shop";
      try {
        label = new URL(item.url).hostname.replace(/^www\./, "");
      } catch {}
      offers.push({
        id: `${item.id}:primary`,
        url: item.url,
        label,
        ...(Object.hasOwn(item, "priceCents")
          ? { priceCents: item.priceCents }
          : {}),
        ...(item.pricing ? { pricing: structuredClone(item.pricing) } : {}),
      });
    }
    for (const legacy of item.purchaseOffers ?? []) {
      if (offers.some((o) => offerUrlKey(o.url) === offerUrlKey(legacy.url)))
        continue;
      const generated = candidate?.shoppingOffers?.[offers.length];
      offers.push({
        id: freshUuid(generated?.id),
        url: legacy.url,
        label: legacy.retailer,
        priceCents: legacy.priceCents,
        pricing: {
          baseline: legacy.priceCents,
          baselineLabel: "when tracking started",
          generation: freshUuid(generated?.pricing?.generation),
          ...(Object.hasOwn(legacy, "checkedAt")
            ? { checkedAt: legacy.checkedAt }
            : {}),
          status: "verified",
        },
      });
    }
    item.shoppingOffers = offers;
    const primary = offers.find((o) => o.url === item.url);
    if (primary) item.primaryOfferId = primary.id;
    else delete item.primaryOfferId;
    if (offers.length > 1 && item.pricing)
      item.pricing.generation = freshUuid(candidate?.pricing?.generation);
    delete item.purchaseOffers;
    changed.set(item.id, item);
  }
  function gifts(value) {
    if (!value || typeof value !== "object") return;
    if (typeof value.isRecipient === "boolean" && changed.has(value.id)) {
      const item = changed.get(value.id);
      value.shoppingOffers = structuredClone(item.shoppingOffers);
      if (item.primaryOfferId) value.primaryOfferId = item.primaryOfferId;
      else delete value.primaryOfferId;
      if (value.pricing) value.pricing.generation = item.pricing.generation;
      delete value.purchaseOffers;
    }
    Object.values(value).forEach(gifts);
  }
  gifts(migrated.views);
  return migrated;
}

// Schema 16 adds only a derived price source and pauses custom-price checks.
// Keep amounts, retailer prices, history and all unrelated evidence exact.
function priceSourceMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const changed = new Map();
  const now = Date.now();
  for (const row of migrated.records) {
    const item = row.data;
    if (row.kind !== "items" || item.kind === "group") continue;
    const ranged = item.priceCents != null && item.priceMaxCents != null;
    const offers =
      item.shoppingOffers ??
      (item.url
        ? [
            {
              priceCents: ranged ? null : item.priceCents,
              pricing: ranged ? undefined : item.pricing,
            },
          ]
        : []);
    const priced = offers.filter((offer) => offer.priceCents != null);
    const fresh = priced.filter((offer) => {
      const checked = Date.parse(offer.pricing?.checkedAt ?? "");
      return (
        offer.pricing?.status === "verified" &&
        checked <= now &&
        now - checked < 48 * 3600000
      );
    });
    const selected = (fresh.length ? fresh : priced).sort(
      (a, b) => a.priceCents - b.priceCents,
    )[0];
    item.priceSource ??=
      item.priceCents != null &&
      item.priceMaxCents == null &&
      selected?.priceCents === item.priceCents
        ? "shops"
        : "custom";
    if (item.priceSource === "custom" && item.pricing)
      item.pricing.paused = true;
    changed.set(item.id, item);
  }
  function gifts(value) {
    if (!value || typeof value !== "object") return;
    if (typeof value.isRecipient === "boolean" && changed.has(value.id)) {
      const item = changed.get(value.id);
      value.priceSource = item.priceSource;
      if (item.priceSource === "custom" && value.pricing)
        value.pricing.paused = true;
    }
    Object.values(value).forEach(gifts);
  }
  gifts(migrated.views);
  return migrated;
}

// Schema 18 adds offer capabilities to authorized nonrecipient gift views.
// Derive them only from the released view/records. The migration creates no
// offers, so any newly exposed offer or recipient-side capability is a failure.
function contributionOfferMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  assert.ok(
    !migrated.records.some((row) => row.kind === "contributionOffers"),
    "Pre-offer baseline must not contain contribution offers",
  );
  function gifts(value) {
    if (!value || typeof value !== "object") return;
    if (value.isRecipient === false) {
      const item = migrated.records.find(
        (row) => row.kind === "items" && row.id === value.id,
      )?.data;
      if (item) {
        const list = migrated.records.find(
          (row) => row.kind === "lists" && row.id === item.listId,
        )?.data;
        const eligible =
          (value.canShop ?? true) &&
          !value.archived &&
          !item.deletedAt &&
          !list?.deletedAt &&
          item.kind !== "group" &&
          item.publicationState !== "draft" &&
          (!!item.listId || item.visibility !== "private");
        value.canOfferContribution = eligible;
        if (eligible) value.contributionOffers = [];
      }
    }
    Object.values(value).forEach(gifts);
  }
  gifts(migrated.views);
  return migrated;
}

// Schema 19 added a buyer-only cost preview. Keep its amounts and token strict:
// derive them from the old ledger and authorized buyer view, not new output.
function recordedCostMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const rows = (kind) =>
    migrated.records.filter((r) => r.kind === kind).map((r) => r.data);
  for (const [email, view] of Object.entries(migrated.views)) {
    const userId = migrated.users.find((u) => u.email === email)?.id;
    for (const entry of view.buying ?? []) {
      const reservation = rows("reservations").find((r) => r.id === entry.id);
      if (
        !reservation ||
        reservation.buyerId !== userId ||
        Object.hasOwn(entry, "recordedCost")
      )
        continue;
      const records = rows("spendingRecords").filter(
        (r) =>
          r.reservationId === reservation.id &&
          r.ownerId === userId &&
          !r.voided,
      );
      const purchases = records.filter((r) => r.kind === "purchase");
      const refunds = records.filter(
        (r) =>
          r.kind === "refund" &&
          !r.contributionReturnId &&
          purchases.some((p) => p.id === r.sourceId),
      );
      const allowed =
        rows("spendingSettings").some(
          (s) => s.userId === userId && s.enabled,
        ) &&
        !reservation.exchangeId &&
        !!entry.item &&
        !entry.item.archived;
      const complete =
        allowed &&
        reservation.quantity > 0 &&
        reservation.purchased === reservation.quantity &&
        purchases.reduce((n, r) => n + r.quantity, 0) ===
          reservation.quantity &&
        [...purchases, ...refunds].every((r) => r.amountCents !== null);
      const totalCents = complete
        ? purchases.reduce((n, r) => n + r.amountCents, 0) -
          refunds.reduce((n, r) => n + r.amountCents, 0)
        : undefined;
      entry.recordedCost = {
        ...(totalCents === undefined ? {} : { totalCents }),
        token: createHash("sha256")
          .update(
            JSON.stringify([
              reservation.id,
              reservation.quantity,
              reservation.purchased,
              allowed,
              [...purchases, ...refunds]
                .map((r) => [r.id, r.revision, r.amountCents, r.quantity])
                .sort(),
            ]),
          )
          .digest("hex"),
        status:
          totalCents === undefined
            ? "incomplete"
            : totalCents < 0 ||
                totalCents > 100000000 ||
                reservation.poolCostReview ||
                totalCents < (reservation.poolTargetCents ?? 0)
              ? "review"
              : "ready",
      };
    }
  }
  return migrated;
}

// Schema 20 splits the locks without relaxing any legacy privacy promise.
// Derive new flags/revisions only from retained evidence, never candidate output.
function listPolicyMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const rows = (kind) =>
    migrated.records.filter((r) => r.kind === kind).map((r) => r.data);
  const events = new Set(rows("groupEvents").map((e) => e.id));
  const activeItems = new Set([
    ...rows("reservations").map((r) => r.itemId),
    ...rows("contributionOffers").map((o) => o.itemId),
    ...rows("comments").map((c) => c.itemId),
  ]);
  const activeLists = new Set(
    rows("items")
      .filter((i) => activeItems.has(i.id))
      .map((i) => i.listId),
  );
  const lists = new Map();
  for (const list of rows("lists")) {
    const locked =
      list.modeLocked ||
      events.has(list.groupEventId) ||
      activeLists.has(list.id);
    const revealLocked =
      locked ||
      !!list.groupEventId ||
      list.groupIds.length > 0 ||
      (list.ownerIds.length === 1 &&
        list.pendingOwnerIds.length === 0 &&
        rows("coManagement").some(
          (g) => g.status === "active" && g.personId === list.ownerIds[0],
        ));
    if (locked !== list.modeLocked || revealLocked !== list.modeLocked)
      list.revision++;
    list.modeLocked = locked;
    list.revealPolicyLocked = revealLocked;
    lists.set(list.id, list);
  }
  for (const event of rows("groupEvents")) {
    event.modeLocked = true;
    event.revealPolicyLocked = true;
  }
  for (const view of Object.values(migrated.views)) {
    for (const list of view.lists ?? []) {
      const retained = lists.get(list.id);
      assert.ok(retained, "List policy must have retained evidence");
      list.modeLocked = retained.modeLocked;
      list.revealPolicyLocked = retained.revealPolicyLocked;
      list.revision = retained.revision;
    }
    for (const event of view.groupEvents ?? []) {
      assert.ok(
        events.has(event.id),
        "Event policy must have retained evidence",
      );
      event.modeLocked = true;
      event.revealPolicyLocked = true;
    }
  }
  return migrated;
}

// Schema 21 adds lifecycle capabilities, not purchase data. Derive their exact
// values from retained records and each authenticated baseline view. Never copy
// candidate capabilities or remove privacy evidence to make a comparison pass.
function purchaseProtectionMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const rows = (kind) =>
    migrated.records.filter((r) => r.kind === kind).map((r) => r.data);
  const items = rows("items"),
    lists = rows("lists"),
    people = rows("people");
  const reservations = rows("reservations"),
    exchanges = rows("exchanges");
  const visit = (value, fn) => {
    if (!value || typeof value !== "object") return;
    fn(value);
    Object.values(value).forEach((child) => visit(child, fn));
  };
  for (const [email, view] of Object.entries(migrated.views)) {
    const userId = migrated.users.find((u) => u.email === email)?.id;
    const appAdmin =
      !!userId &&
      people.some((p) => p.userId === userId && p.admin && !p.mergedIntoId);
    const visible = new Map();
    visit(view, (value) => {
      if (typeof value.isRecipient === "boolean") visible.set(value.id, value);
    });
    const needsReview = (r, item) =>
      !!r.privacyReview ||
      (r.ordinary !== true &&
        !r.exchangeId &&
        exchanges.some((e) =>
          (e.assignments ?? []).some(
            ([giver, recipient]) =>
              item.recipientIds?.includes(recipient) &&
              (people.some(
                (p) =>
                  p.id === giver &&
                  (p.userId === r.buyerId || p.guardians?.includes(r.buyerId)),
              ) ||
                reservations.some(
                  (other) =>
                    other.buyerId === r.buyerId &&
                    other.giverId === giver &&
                    other.exchangeId === e.id,
                )),
          ),
        ));
    function lifecycle(kind, id, manager) {
      if (!manager)
        return {
          canArchive: false,
          canTrash: false,
          canPurge: false,
          overrideOperations: [],
        };
      const affected = items.filter((item) =>
        kind === "items"
          ? item.id === id || item.parentItemId === id
          : kind === "lists"
            ? item.listId === id
            : lists.some(
                (list) => list.id === item.listId && list.groupEventId === id,
              ),
      );
      const purchases = reservations.filter(
        (r) => r.purchased > 0 && affected.some((i) => i.id === r.itemId),
      );
      const blocked = purchases.length > 0;
      const disclosed =
        blocked &&
        purchases.every((r) => {
          const source = visible.get(r.itemId);
          const item = affected.find((i) => i.id === r.itemId);
          const mode =
            lists.find((l) => l.id === item.listId)?.mode ?? "surprise";
          return (
            !!source &&
            (r.buyerId === userId ||
              (!r.exchangeId &&
                !needsReview(r, item) &&
                (!source.isRecipient || mode === "transparent")))
          );
        });
      return {
        canArchive: kind !== "items" || !blocked,
        canTrash: !blocked,
        canPurge: !blocked,
        ...(disclosed
          ? {
              message:
                kind === "items"
                  ? "This gift is marked as purchased and cannot be archived or removed."
                  : "This collection contains purchased gifts. You can archive it instead.",
            }
          : {}),
        overrideOperations:
          blocked && appAdmin
            ? [...(kind === "items" ? ["archive"] : []), "trash", "purge"]
            : [],
      };
    }
    visit(view, (value) => {
      if (
        typeof value.isRecipient !== "boolean" ||
        Object.hasOwn(value, "lifecycle")
      )
        return;
      const item = items.find((i) => i.id === value.id);
      assert.ok(item, "Lifecycle gift must have retained item evidence");
      const list = lists.find((l) => l.id === item.listId);
      value.lifecycle = lifecycle(
        "items",
        item.id,
        value.canEdit === true && (!item.listId || (!!list && !list.deletedAt)),
      );
    });
    for (const list of view.lists ?? []) {
      const retained = lists.find((l) => l.id === list.id);
      assert.ok(retained, "Lifecycle list must have retained list evidence");
      list.lifecycle ??= lifecycle(
        "lists",
        list.id,
        list.canEdit === true && !retained.groupEventId,
      );
    }
    for (const event of view.groupEvents ?? []) {
      assert.ok(
        rows("groupEvents").some((e) => e.id === event.id),
        "Lifecycle event must have retained event evidence",
      );
      event.lifecycle ??= lifecycle(
        "group-events",
        event.id,
        event.canManage === true,
      );
    }
  }
  return migrated;
}

// Schema 22 retains the policy already known to each buyer, without creating
// received gifts or inventing delivery state. Derive it from baseline evidence;
// never accept values copied from the candidate or expose them in world views.
function givingMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const buying = Object.values(migrated.views).flatMap((v) => v.buying ?? []);
  for (const row of migrated.records) {
    if (row.kind !== "reservations") continue;
    const r = row.data;
    const exchange = migrated.records.find(
      (v) => v.kind === "exchanges" && v.id === r.exchangeId,
    )?.data;
    if (exchange?.status === "drawn")
      r.sourceExchangeRevealGivenGivers = !!exchange.revealGivenGivers;
    const visible = buying.find((v) => v.id === r.id)?.item;
    const item =
      visible &&
      migrated.records.find((v) => v.kind === "items" && v.id === r.itemId)
        ?.data;
    const list =
      item &&
      migrated.records.find((v) => v.kind === "lists" && v.id === item.listId)
        ?.data;
    if (!list) continue;
    r.sourceListId = list.id;
    r.sourceListMode = list.mode;
    if (list.revealAfter != null) r.sourceRevealAfter = list.revealAfter;
    else delete r.sourceRevealAfter;
    if (list.timeZone !== undefined) r.sourceTimeZone = list.timeZone;
  }
  return migrated;
}

// Schema 24 locks at shopping access and removes recipient maintenance signals.
// Reports start empty; derive every capability from baseline facts, never output.
function purchaseReportMigrationContract(evidence) {
  const migrated = structuredClone(evidence);
  const rows = (kind) =>
    migrated.records.filter((r) => r.kind === kind).map((r) => r.data);
  const people = rows("people"),
    items = rows("items"),
    lists = rows("lists");
  const visit = (value, fn) => {
    if (!value || typeof value !== "object") return;
    fn(value);
    Object.values(value).forEach((child) => visit(child, fn));
  };
  for (const event of rows("groupEvents")) {
    if (!event.modeLocked || !event.revealPolicyLocked) {
      event.modeLocked = event.revealPolicyLocked = true;
      event.revision++;
    }
  }
  for (const list of lists) {
    const locked = !!(
      list.modeLocked ||
      list.revealPolicyLocked ||
      list.groupEventId ||
      list.groupIds.length ||
      list.ownerIds.some((id) =>
        people.some((p) => p.id === id && !p.userId && p.guardians.length),
      ) ||
      (list.ownerIds.length === 1 &&
        list.pendingOwnerIds.length === 0 &&
        rows("coManagement").some(
          (g) => g.status === "active" && g.personId === list.ownerIds[0],
        ))
    );
    if (list.modeLocked !== locked || list.revealPolicyLocked !== locked)
      list.revision++;
    list.modeLocked = list.revealPolicyLocked = locked;
  }
  for (const [email, view] of Object.entries(migrated.views)) {
    const userId = migrated.users.find((u) => u.email === email)?.id;
    const self = people.filter((p) => p.userId === userId).map((p) => p.id);
    const recipientMaintenance = (value, affected) => {
      if (
        value.lifecycle &&
        !value.groupEventId &&
        (value.canEdit || value.canManage) &&
        affected.some((i) => i.recipientIds.some((id) => self.includes(id)))
      )
        value.lifecycle = {
          canArchive: true,
          canTrash: true,
          canPurge: true,
          overrideOperations: [],
        };
    };
    visit(view, (value) => {
      if (typeof value.isRecipient !== "boolean") return;
      const item = items.find((i) => i.id === value.id);
      assert.ok(item, "Report eligibility must have retained gift evidence");
      if (item.kind !== "group") {
        value.canReportPurchase =
          (value.canShop ?? !value.isRecipient) && !value.archived;
        if (value.available !== undefined) {
          value.purchaseReports = [];
          if (value.archived) value.available = 0;
        }
      }
      recipientMaintenance(
        value,
        items.filter((i) => i.id === item.id || i.parentItemId === item.id),
      );
    });
    for (const list of view.lists ?? []) {
      const retained = lists.find((l) => l.id === list.id);
      Object.assign(list, {
        modeLocked: retained.modeLocked,
        revealPolicyLocked: retained.revealPolicyLocked,
        revision: retained.revision,
      });
      recipientMaintenance(
        list,
        items.filter((i) => i.listId === list.id),
      );
    }
    for (const event of view.groupEvents ?? []) {
      const retained = rows("groupEvents").find((e) => e.id === event.id);
      Object.assign(event, {
        modeLocked: retained.modeLocked,
        revealPolicyLocked: retained.revealPolicyLocked,
        revision: retained.revision,
      });
      recipientMaintenance(
        event,
        items.filter((i) =>
          lists.some((l) => l.id === i.listId && l.groupEventId === event.id),
        ),
      );
    }
  }
  return migrated;
}

function giftingOverrideMigrationContract(baseline) {
  const migrated = structuredClone(baseline);
  for (const [email, view] of Object.entries(migrated.views)) {
    const userId = migrated.users.find((u) => u.email === email)?.id;
    const admin = migrated.records.some(
      (r) => r.kind === "people" && r.data.userId === userId && r.data.admin,
    );
    for (const list of view.lists ?? [])
      list.canOverridePolicy = !list.groupEventId && admin && !!list.canEdit;
    // Existing event views already prove current group access.
    for (const event of view.groupEvents ?? []) event.canOverridePolicy = admin;
  }
  return migrated;
}

function stockPreferenceMigrationContract(baseline) {
  const migrated = structuredClone(baseline);
  for (const [email, view] of Object.entries(migrated.views)) {
    const userId = migrated.users.find((u) => u.email === email)?.id;
    const visit = (value) => {
      if (!value || typeof value !== "object") return;
      if (
        typeof value.isRecipient === "boolean" &&
        migrated.records.some((r) => r.kind === "items" && r.id === value.id)
      ) {
        value.stockPreference = "default";
        value.stockWatching = migrated.records.some(
          (r) =>
            r.kind === "reservations" &&
            r.data.itemId === value.id &&
            r.data.buyerId === userId &&
            !r.data.former &&
            r.data.quantity > r.data.purchased,
        );
      }
      Object.values(value).forEach(visit);
    };
    visit(view);
  }
  return migrated;
}

// World lists and buying have no API ordering contract: the UI applies saved sorting.
// PostgreSQL row updates may change their physical order during migration.
// Keep every record, permission and explicit itemOrder value in the comparison.
function stableCollectionViews(views) {
  const stable = structuredClone(views);
  for (const view of Object.values(stable))
    for (const key of ["lists", "buying"])
      if (Array.isArray(view?.[key]))
        view[key].sort((a, b) => a.id.localeCompare(b.id));
  return stable;
}

export function assertPreserved(actual, expected) {
  if (actual.schemaVersion >= 9 && (expected.schemaVersion ?? 0) < 9)
    expected = lifecycleMigrationContract(expected);
  if (actual.schemaVersion >= 13 && (expected.schemaVersion ?? 0) < 13)
    expected = administrationMigrationContract(expected);
  if (actual.schemaVersion >= 14 && (expected.schemaVersion ?? 0) < 14)
    expected = shoppingMigrationContract(expected, actual);
  if (actual.schemaVersion >= 16 && (expected.schemaVersion ?? 0) < 16)
    expected = priceSourceMigrationContract(expected);
  if (actual.schemaVersion >= 18 && (expected.schemaVersion ?? 0) < 18)
    expected = contributionOfferMigrationContract(expected);
  if (actual.schemaVersion >= 19 && (expected.schemaVersion ?? 0) < 19)
    expected = recordedCostMigrationContract(expected);
  if (actual.schemaVersion >= 20 && (expected.schemaVersion ?? 0) < 20)
    expected = listPolicyMigrationContract(expected);
  if (actual.schemaVersion >= 21 && (expected.schemaVersion ?? 0) < 21)
    expected = purchaseProtectionMigrationContract(expected);
  if (actual.schemaVersion >= 22 && (expected.schemaVersion ?? 0) < 22)
    expected = givingMigrationContract(expected);
  if (actual.schemaVersion >= 24 && (expected.schemaVersion ?? 0) < 24)
    expected = purchaseReportMigrationContract(expected);
  if (actual.schemaVersion >= 26 && (expected.schemaVersion ?? 0) < 26)
    expected = giftingOverrideMigrationContract(expected);
  if (actual.schemaVersion >= 28 && (expected.schemaVersion ?? 0) < 28)
    expected = stockPreferenceMigrationContract(expected);
  for (const field of ["records", "users", "barrier", "uploadHash", "views"]) {
    assert.ok(Object.hasOwn(actual, field), `Missing ${field} evidence`);
    assert.ok(
      Object.hasOwn(expected, field),
      `Missing baseline ${field} evidence`,
    );
    assert.deepEqual(
      field === "views"
        ? currentViewsContract(actual[field], expected)
        : actual[field],
      field === "views"
        ? currentViewsContract(expected[field], expected)
        : expected[field],
      `${field} changed during upgrade or recovery`,
    );
  }
}
