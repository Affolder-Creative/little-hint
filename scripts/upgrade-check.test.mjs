import test from "node:test";
import assert from "node:assert/strict";
import { configuration, baseline } from "./upgrade-check.mjs";
import { assertPreserved } from "./upgrade/assertions.mjs";
test("upgrade requires an explicit candidate and pins a published baseline", () => {
  for (const value of [undefined, "", "--help", "bad image"])
    assert.throws(() => configuration(value, "/checks"));
  assert.match(
    baseline,
    /^ghcr\.io\/affolder-creative\/little-hint@sha256:[a-f0-9]{64}$/,
  );
});
test("disposable stack has no external volumes, ingress or live providers", () => {
  const config = configuration("candidate:test", "/checks");
  assert.equal(config.networks.default.internal, true);
  for (const volume of Object.values(config.volumes))
    assert.deepEqual(volume, {});
  for (const service of Object.values(config.services)) {
    assert.equal(service.ports, undefined);
    assert.equal(service.env_file, undefined);
    assert.equal(service.environment.OPENAI_API_KEY, undefined);
    assert.equal(service.environment.SMTP_HOST, undefined);
  }
  for (const name of ["app", "worker"]) {
    assert.equal(config.services[name].image, "candidate:test");
    assert.equal(config.services[name].environment.PAID_DAILY_LIMIT, "0");
    assert.equal(config.services[name].environment.SCRAPING_PROVIDER, "none");
  }
});
const original = {
  records: [{ id: "gift", amountCents: 1200 }],
  users: [{ id: "user", email: "alex@example.test" }],
  barrier: [{ id_hash: "closed" }],
  uploadHash: "original",
  views: { recipient: { items: [{ title: "Gift" }] }, buyer: { purchased: 1 } },
};
test("schema 28 derives private stock alerts only from outstanding reservations", () => {
  const before = structuredClone(original);
  before.schemaVersion = 27;
  before.users = ["recipient", "buyer"].map((id) => ({ id, email: id }));
  const ids = ["outstanding", "purchased", "former"];
  before.records = ids.flatMap((id) => [
    { kind: "items", id, data: { id, creatorId: "recipient" } },
    {
      kind: "reservations",
      id: `reservation-${id}`,
      data: {
        itemId: id,
        buyerId: "buyer",
        quantity: 2,
        purchased: id === "purchased" ? 2 : 1,
        former: id === "former",
      },
    },
  ]);
  before.views = Object.fromEntries(
    before.users.map(({ id }) => [
      id,
      {
        items: ids.map((itemId) => ({
          id: itemId,
          isRecipient: id === "recipient",
        })),
      },
    ]),
  );
  const after = structuredClone(before);
  after.schemaVersion = 28;
  for (const [user, view] of Object.entries(after.views))
    for (const item of view.items) {
      item.stockPreference = "default";
      item.stockWatching = user === "buyer" && item.id === "outstanding";
    }
  assert.doesNotThrow(() => assertPreserved(after, before));
  for (const corrupt of [
    (v) => {
      v.views.recipient.items[0].stockWatching = true;
    },
    (v) => {
      v.views.buyer.items[1].stockWatching = true;
    },
    (v) => {
      v.views.buyer.items[2].stockWatching = true;
    },
    (v) => {
      v.views.buyer.items[0].stockPreference = "on";
    },
    (v) => {
      delete v.views.buyer.items[0].stockWatching;
    },
  ]) {
    const changed = structuredClone(after);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, before), /views changed/);
  }
});
test("schema 24 preserves facts while removing recipient purchase signals", () => {
  const before = structuredClone(original);
  before.schemaVersion = 23;
  before.users = [
    { id: "recipient", email: "recipient" },
    { id: "buyer", email: "buyer" },
  ];
  const list = {
    id: "list",
    revision: 1,
    ownerIds: ["person"],
    pendingOwnerIds: [],
    groupIds: ["group"],
    mode: "surprise",
    modeLocked: false,
    revealPolicyLocked: true,
  };
  before.records = [
    {
      kind: "people",
      id: "person",
      data: { id: "person", userId: "recipient", guardians: [] },
    },
    { kind: "lists", id: "list", data: list },
    {
      kind: "items",
      id: "gift",
      data: {
        id: "gift",
        listId: "list",
        recipientIds: ["person"],
        quantity: 1,
      },
    },
    {
      kind: "reservations",
      id: "reservation",
      data: {
        id: "reservation",
        itemId: "gift",
        buyerId: "buyer",
        purchased: 1,
        quantity: 1,
      },
    },
  ];
  const blocked = {
    canArchive: false,
    canTrash: false,
    canPurge: false,
    overrideOperations: [],
  };
  before.views = {
    recipient: {
      lists: [{ ...list, canEdit: true, lifecycle: blocked }],
      items: [
        {
          id: "gift",
          isRecipient: true,
          canShop: false,
          canEdit: true,
          archived: false,
          lifecycle: blocked,
        },
      ],
    },
    buyer: {
      items: [
        {
          id: "gift",
          isRecipient: false,
          canShop: true,
          canEdit: false,
          archived: false,
          available: 0,
          reserved: 1,
          purchased: 1,
          lifecycle: blocked,
        },
      ],
    },
  };
  const after = structuredClone(before);
  after.schemaVersion = 24;
  Object.assign(after.records[1].data, { modeLocked: true, revision: 2 });
  Object.assign(after.views.recipient.lists[0], {
    modeLocked: true,
    revision: 2,
    lifecycle: {
      canArchive: true,
      canTrash: true,
      canPurge: true,
      overrideOperations: [],
    },
  });
  Object.assign(after.views.recipient.items[0], {
    canReportPurchase: false,
    lifecycle: {
      canArchive: true,
      canTrash: true,
      canPurge: true,
      overrideOperations: [],
    },
  });
  Object.assign(after.views.buyer.items[0], {
    canReportPurchase: true,
    purchaseReports: [],
  });
  assertPreserved(after, before);
  for (const corrupt of [
    (v) => {
      v.views.recipient.items[0].purchaseReports = [
        { buyerName: "Hidden buyer" },
      ];
    },
    (v) => {
      v.views.recipient.items[0].lifecycle.canTrash = false;
    },
    (v) => {
      v.records[3].data.purchased = 0;
    },
    (v) => {
      v.records.push({
        kind: "purchaseReports",
        id: "invented",
        data: { quantity: 1 },
      });
    },
  ]) {
    const changed = structuredClone(after);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, before));
  }
});
test("unchanged upgrade evidence passes", () =>
  assertPreserved(structuredClone(original), original));
for (const field of Object.keys(original))
  test(`rejects lost or altered ${field}`, () => {
    const changed = structuredClone(original);
    delete changed[field];
    assert.throws(() => assertPreserved(changed, original));
    changed[field] = null;
    assert.throws(() => assertPreserved(changed, original));
  });
test("rejects financial corruption and new privacy leakage", () => {
  const changed = structuredClone(original);
  changed.records[0].amountCents++;
  assert.throws(() => assertPreserved(changed, original));
  const leaked = structuredClone(original);
  leaked.views.recipient.buyerId = "user";
  assert.throws(() => assertPreserved(leaked, original));
});

test("upgrade adds explicit shopping eligibility without changing legacy permissions", () => {
  const baseline = structuredClone(original);
  baseline.views.recipient.items[0].isRecipient = true;
  baseline.views.buyer = {
    buying: [{ item: { title: "Gift", isRecipient: false } }],
  };
  const current = structuredClone(baseline);
  current.views.recipient.items[0].canShop = false;
  current.views.buyer.buying[0].item.canShop = true;
  assertPreserved(current, baseline);
  // Recovery boots the released image, which still omits the explicit flag.
  assertPreserved(baseline, baseline);
  for (const item of [
    current.views.recipient.items[0],
    current.views.buyer.buying[0].item,
  ]) {
    item.canShop = !item.canShop;
    assert.throws(() => assertPreserved(current, baseline));
    item.canShop = !item.canShop;
  }
  current.views.recipient.items[0].reservations = [{ buyerId: "private" }];
  assert.throws(() => assertPreserved(current, baseline));
});

test("upgrade derives idea reuse permission from retained ownership and viewer identity", () => {
  const before = structuredClone(original);
  before.users = [
    { id: "creator", email: "creator@example.test" },
    { id: "admin", email: "admin@example.test" },
  ];
  const ideas = [
    { id: "idea" },
    { id: "archived", archived: true },
    { id: "group", kind: "group" },
    { id: "wish", listId: "list" },
    { id: "child", parentItemId: "group" },
    { id: "draft", publicationState: "draft" },
    { id: "trashed", deletedAt: "2026-12-05" },
  ].map((item) => ({ creatorId: "creator", ...item }));
  before.records = ideas.map((data) => ({
    kind: "items",
    id: data.id,
    data,
  }));
  // Admin edit permission must not be mistaken for ownership. Exercise nested
  // Buying and product views as well as the main item collection.
  const views = () => ({
    items: ideas.map(({ id }) => ({ id, isRecipient: false, canEdit: true })),
    buying: [{ item: { id: "idea", isRecipient: false, canEdit: true } }],
    products: [{ id: "child", isRecipient: false, canEdit: true }],
  });
  before.views = {
    "creator@example.test": views(),
    "admin@example.test": views(),
  };
  const after = structuredClone(before);
  for (const [email, view] of Object.entries(after.views)) {
    for (const item of view.items)
      item.canReuseIdea =
        email === "creator@example.test" &&
        ["idea", "archived", "group"].includes(item.id);
    view.buying[0].item.canReuseIdea = email === "creator@example.test";
    view.products[0].canReuseIdea = false;
  }
  assertPreserved(after, before);
  assertPreserved(before, before); // Recovery still boots the pinned release.
  assertPreserved(after, after);
  for (const corrupt of [
    (v) => {
      v.views["creator@example.test"].items[0].canReuseIdea = false;
    },
    (v) => {
      v.views["creator@example.test"].items[1].canReuseIdea = false;
    },
    (v) => {
      v.views["creator@example.test"].items[3].canReuseIdea = true;
    },
    (v) => {
      v.views["creator@example.test"].items[5].canReuseIdea = true;
    },
    (v) => {
      v.views["creator@example.test"].items[6].canReuseIdea = true;
    },
    (v) => {
      v.views["admin@example.test"].buying[0].item.canReuseIdea = true;
    },
    (v) => {
      v.views["creator@example.test"].products[0].canReuseIdea = true;
    },
    (v) => {
      v.records[0].data.creatorId = "admin";
    },
    (v) => {
      v.users[0].id = "admin";
    },
  ]) {
    const bad = structuredClone(after);
    corrupt(bad);
    assert.throws(() => assertPreserved(bad, before));
  }
});

test("upgrade derives archive and editable-wish attribution from retained records", () => {
  const baseline = structuredClone(original);
  baseline.records = [
    {
      id: "gift",
      kind: "items",
      data: {
        id: "gift",
        listId: "list",
        creatorId: "author",
        archived: false,
      },
    },
    {
      id: "person",
      kind: "people",
      data: { id: "person", userId: "author", name: "Alex" },
    },
  ];
  const wish = {
    id: "gift",
    listId: "list",
    title: "Gift",
    archived: true,
    isRecipient: true,
    canEdit: true,
  };
  baseline.views = {
    recipient: { items: [wish] },
    buyer: {
      buying: [{ item: { ...wish, isRecipient: false, canEdit: false } }],
    },
  };
  const candidate = structuredClone(baseline);
  Object.assign(candidate.views.recipient.items[0], {
    individuallyArchived: false,
    creatorName: "Alex",
  });
  candidate.views.buyer.buying[0].item.individuallyArchived = false;
  assertPreserved(candidate, baseline);
  assertPreserved(baseline, baseline); // Recovery still runs the pinned release.
  for (const corrupt of [
    (v) => {
      v.views.recipient.items[0].individuallyArchived = true;
    },
    (v) => {
      v.views.recipient.items[0].creatorName = "Someone else";
    },
    (v) => {
      v.views.buyer.buying[0].item.creatorName = "Alex";
    },
    (v) => {
      v.views.recipient.items[0].reservations = [{ buyerId: "private" }];
    },
    (v) => {
      v.views.recipient.items[0].title = "Changed";
    },
  ]) {
    const changed = structuredClone(candidate);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, baseline));
  }
  baseline.records.pop();
  candidate.records.pop();
  candidate.views.recipient.items[0].creatorName = "Former member";
  assertPreserved(candidate, baseline);
});

test("upgrade retains existing gift-idea attribution evidence", () => {
  const baseline = structuredClone(original);
  baseline.records = [
    {
      id: "idea",
      kind: "items",
      data: { id: "idea", creatorId: "author", archived: true },
    },
  ];
  baseline.views.recipient.items = [
    {
      id: "idea",
      isRecipient: true,
      canEdit: false,
      creatorName: "Alex",
      archived: true,
    },
  ];
  const candidate = structuredClone(baseline);
  candidate.views.recipient.items[0].individuallyArchived = true;
  assertPreserved(candidate, baseline);
  delete candidate.views.recipient.items[0].creatorName;
  assert.throws(() => assertPreserved(candidate, baseline));
});

test("failed startup cleans only its two disposable projects and excludes operator credentials", async () => {
  const { mkdtempSync, writeFileSync, readFileSync, rmSync } =
    await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { spawnSync } = await import("node:child_process");
  const path = await import("node:path");
  const directory = mkdtempSync(path.join(tmpdir(), "upgrade-failure-test-"));
  const log = path.join(directory, "calls.jsonl");
  try {
    writeFileSync(
      path.join(directory, "docker"),
      `#!${process.execPath}\nconst fs=require('node:fs');const args=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({args,secret:process.env.SMTP_PASS,database:process.env.DATABASE_URL})+'\\n');process.exit(args.includes('up')?23:0);\n`,
      { mode: 0o755 },
    );
    const result = spawnSync(process.execPath, ["scripts/upgrade-check.mjs"], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: directory,
        LITTLE_HINT_IMAGE: "candidate:test",
        SMTP_PASS: "must-not-enter",
        DATABASE_URL: "must-not-enter",
      },
    });
    assert.notEqual(result.status, 0);
    const calls = readFileSync(log, "utf8").trim().split("\n").map(JSON.parse);
    assert.ok(
      calls.every((c) => c.secret === undefined && c.database === undefined),
    );
    const cleaned = calls.filter((c) => c.args.includes("down"));
    assert.equal(cleaned.length, 2);
    const names = cleaned.map((c) => c.args[c.args.indexOf("-p") + 1]);
    assert.match(names[0], /^little-hint-upgrade-[a-f0-9-]{36}$/);
    assert.equal(names[1], names[0] + "-restore");
    assert.ok(cleaned.every((c) => c.args.includes("--volumes")));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("schema 9 accepts only the exact lifecycle baseline and preserves legacy evidence", () => {
  const baseline = structuredClone(original);
  baseline.schemaVersion = 8;
  const item = { id: "gift", recipientIds: ["recipient"], archived: true };
  const reservation = {
    id: "plan",
    itemId: "gift",
    buyerId: "giver",
    quantity: 2,
    purchased: 1,
    titleSnapshot: "Gift",
  };
  baseline.records = [
    { id: "gift", kind: "items", data: item },
    { id: "plan", kind: "reservations", data: reservation },
  ];
  baseline.views.buyer = {
    buying: [{ ...reservation, item: { ...item, isRecipient: false } }],
    contributionHistory: [
      { contribution: { reservationId: "plan", amountCents: 1200 } },
    ],
  };
  const candidate = structuredClone(baseline);
  candidate.schemaVersion = 9;
  const added = {
    sourceState: "archived",
    sourceVersion: 1,
    sourceRecipientIds: ["recipient"],
  };
  Object.assign(candidate.records[1].data, added);
  Object.assign(candidate.views.buyer.buying[0], added, {
    sourceReviewedBy: {},
    planActions: {
      canRecordPurchase: false,
      canRelease: true,
      requiresReview: true,
    },
  });
  candidate.views.buyer.contributionHistory[0].sourceState = "archived";
  assertPreserved(candidate, baseline);
  assertPreserved(baseline, baseline); // Restoring the pre-upgrade backup.
  assertPreserved(candidate, candidate); // Candidate recreation is exact.
  for (const corrupt of [
    (v) => {
      v.records[1].data.sourceState = "active";
    },
    (v) => {
      v.records[1].data.sourceVersion = 2;
    },
    (v) => {
      delete v.records[1].data.sourceRecipientIds;
    },
    (v) => {
      v.records[1].data.purchased = 0;
    },
    (v) => {
      v.views.buyer.buying[0].planActions.canRecordPurchase = true;
    },
    (v) => {
      v.views.recipient.items[0].sourceRecipientIds = ["private"];
    },
    (v) => {
      v.views.buyer.contributionHistory[0].contribution.amountCents++;
    },
  ]) {
    const changed = structuredClone(candidate);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, baseline));
  }
});

test("upgrade permits empty discussions for recipient-visible content without weakening surprise checks", () => {
  for (const listed of [false, true]) {
    const baseline = structuredClone(original);
    const item = {
      id: "gift",
      visibility: "visible",
      publicationState: "published",
      ...(listed ? { listId: "list" } : {}),
    };
    baseline.records = [
      { id: "gift", kind: "items", data: item },
      { id: "list", kind: "lists", data: { mode: "transparent" } },
    ];
    baseline.views = {
      recipient: { items: [{ id: "gift", isRecipient: true }] },
    };
    const candidate = structuredClone(baseline);
    candidate.views.recipient.items[0].comments = [];
    assertPreserved(candidate, baseline);
    assertPreserved(baseline, baseline);
    candidate.views.recipient.items[0].comments = [{ body: "Secret plan" }];
    assert.throws(() => assertPreserved(candidate, baseline));
    candidate.views.recipient.items[0].comments = [];
    if (listed) {
      baseline.records[1].data.mode = "surprise";
      candidate.records[1].data.mode = "surprise";
    } else {
      item.visibility = "hidden";
      candidate.records[0].data.visibility = "hidden";
    }
    assert.throws(() => assertPreserved(candidate, baseline));
  }
});

test("upgrade derives visibility metadata from retained audiences without accepting changed values", () => {
  for (const [listId, visibility, scope] of [
    [undefined, "private", "only-me"],
    [undefined, "hidden", "shared"],
    ["list", "private", "shared"],
  ]) {
    const baseline = structuredClone(original);
    baseline.records = [
      { id: "gift", kind: "items", data: { id: "gift", listId, visibility } },
      { id: "list", kind: "lists", data: { id: "list", groupIds: ["family"] } },
      {
        id: "family",
        kind: "groups",
        data: { id: "family", memberIds: ["a", "b"] },
      },
      { id: "a", kind: "people", data: { userId: "a" } },
      { id: "b", kind: "people", data: { userId: "b" } },
    ];
    baseline.views.recipient.items = [{ id: "gift", isRecipient: false }];
    const candidate = structuredClone(baseline);
    candidate.views.recipient.items[0].visibilityScope = scope;
    assertPreserved(candidate, baseline);
    assertPreserved(baseline, baseline);
    candidate.views.recipient.items[0].visibilityScope =
      scope === "shared" ? "only-me" : "shared";
    assert.throws(() => assertPreserved(candidate, baseline));
  }
});

test("schema 13 permits only derived admin fields and retains privacy evidence", () => {
  const baseline = structuredClone(original);
  baseline.schemaVersion = 12;
  baseline.users = [
    { id: "admin", email: "admin@example.test" },
    { id: "member", email: "member@example.test" },
  ];
  const group = {
    id: "group",
    ownerId: "admin",
    memberIds: ["admin", "member"],
  };
  const list = { id: "list", ownerIds: ["person"], groupIds: ["group"] };
  baseline.records = [
    { id: "group", kind: "groups", data: group },
    { id: "list", kind: "lists", data: list },
    {
      id: "person",
      kind: "people",
      data: { id: "person", userId: "member", name: "Member" },
    },
    {
      id: "gift",
      kind: "items",
      data: { id: "gift", listId: "list", creatorId: "member" },
    },
  ];
  const gift = { id: "gift", isRecipient: false, canEdit: false, comments: [] };
  baseline.views = Object.fromEntries(
    baseline.users.map((u) => [
      u.email,
      {
        groups: [structuredClone(group)],
        lists: [{ ...list, canEdit: u.id === "member" }],
        items: [{ ...gift, canEdit: u.id === "member" }],
      },
    ]),
  );
  const candidate = structuredClone(baseline);
  candidate.schemaVersion = 13;
  candidate.records[0].data.adminIds = [];
  for (const [email, view] of Object.entries(candidate.views)) {
    const owner = email === "admin@example.test";
    Object.assign(view.groups[0], { adminIds: [], canAdminister: owner });
    Object.assign(view.lists[0], {
      canEdit: true,
      canManagePolicy: !owner,
      canViewGiftSummary: !owner,
    });
    Object.assign(view.items[0], { canEdit: true, adminDetailsOnly: owner });
  }
  assertPreserved(candidate, baseline);
  assertPreserved(baseline, baseline);
  for (const corrupt of [
    (v) => {
      v.records[0].data.adminIds = ["member"];
    },
    (v) => {
      v.views["member@example.test"].groups[0].canAdminister = true;
    },
    (v) => {
      v.views["admin@example.test"].lists[0].canManagePolicy = true;
    },
    (v) => {
      v.views["admin@example.test"].items[0].reservations = [
        { buyerId: "private" },
      ];
    },
    (v) => {
      v.views["admin@example.test"].items.push({ id: "private-gift" });
    },
  ]) {
    const changed = structuredClone(candidate);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, baseline));
  }
});

function shoppingUpgradeFixture(legacy = false) {
  const baseline = structuredClone(original);
  baseline.schemaVersion = 13;
  const item = {
    id: "gift",
    title: "Jacket",
    url: "https://www.shop.test/jacket?size=M",
    priceCents: 12000,
    recipientIds: ["recipient"],
    pricing: {
      baseline: 15000,
      baselineLabel: "when tracking started",
      generation: "original-watch-generation",
      status: "verified",
      checkedAt: "2026-11-19T00:00:00.000Z",
      paused: true,
    },
  };
  if (legacy)
    item.purchaseOffers = [
      {
        url: item.url + "&utm_source=duplicate",
        retailer: "Duplicate",
        priceCents: 1,
      },
      {
        url: "https://rei.test/jacket?size=M",
        retailer: "REI",
        priceCents: 10000,
        checkedAt: "2026-11-18T00:00:00.000Z",
        identity: { obsolete: true },
      },
      {
        url: "https://rei.test/jacket?size=M&utm_source=duplicate",
        retailer: "Duplicate",
        priceCents: 2,
      },
      {
        url: "https://rei.test/jacket?size=L",
        retailer: "REI large",
        priceCents: 11000,
        checkedAt: "2026-11-17T00:00:00.000Z",
      },
    ];
  baseline.records = [
    { kind: "items", id: "gift", data: item },
    {
      kind: "items",
      id: "unlinked",
      data: { id: "unlinked", url: "", priceCents: null },
    },
    {
      kind: "priceWatches",
      id: "watch",
      data: {
        id: "watch",
        itemId: "gift",
        userId: "buyer",
        generation: item.pricing.generation,
        lastNotifiedPrice: 15000,
      },
    },
    {
      kind: "priceChanges",
      id: "history",
      data: {
        id: "history",
        itemId: "gift",
        oldPriceCents: 15000,
        priceCents: 12000,
      },
    },
  ];
  baseline.views = {
    recipient: {
      items: [{ ...structuredClone(item), isRecipient: true, canEdit: false }],
    },
    buyer: {
      buying: [
        {
          id: "plan",
          purchased: 1,
          item: {
            ...structuredClone(item),
            isRecipient: false,
            reservations: [{ id: "plan", buyerId: "buyer", quantity: 1 }],
          },
        },
      ],
    },
  };
  const candidate = structuredClone(baseline);
  candidate.schemaVersion = 14;
  const migrated = candidate.records[0].data;
  migrated.shoppingOffers = [
    {
      id: "gift:primary",
      url: item.url,
      label: "shop.test",
      priceCents: 12000,
      pricing: structuredClone(item.pricing),
    },
  ];
  migrated.primaryOfferId = "gift:primary";
  if (legacy) {
    for (const [index, old] of [
      item.purchaseOffers[1],
      item.purchaseOffers[3],
    ].entries())
      migrated.shoppingOffers.push({
        id: `00000000-0000-4000-8000-00000000000${index + 1}`,
        url: old.url,
        label: old.retailer,
        priceCents: old.priceCents,
        pricing: {
          baseline: old.priceCents,
          baselineLabel: "when tracking started",
          generation: `00000000-0000-4000-8000-00000000000${index + 3}`,
          checkedAt: old.checkedAt,
          status: "verified",
        },
      });
    migrated.pricing.generation = "00000000-0000-4000-8000-000000000005";
    delete migrated.purchaseOffers;
  }
  candidate.records[1].data.shoppingOffers = [];
  for (const view of [
    candidate.views.recipient.items[0],
    candidate.views.buyer.buying[0].item,
  ]) {
    view.shoppingOffers = structuredClone(migrated.shoppingOffers);
    view.primaryOfferId = migrated.primaryOfferId;
    view.pricing = structuredClone(migrated.pricing);
    delete view.purchaseOffers;
  }
  return { baseline, candidate };
}

test("schema 14 preserves primary URLs, prices, tracking, and unlinked items", () => {
  const { baseline, candidate } = shoppingUpgradeFixture();
  assertPreserved(candidate, baseline);
  assertPreserved(baseline, baseline); // Recovery restores the released snapshot.
  assertPreserved(candidate, candidate); // Subsequent boots preserve exact IDs.
  for (const corrupt of [
    (v) => {
      delete v.records[1].data.shoppingOffers;
    },
    (v) => {
      v.records[0].data.url = "https://wrong.test/";
    },
    (v) => {
      v.records[0].data.priceCents++;
    },
    (v) => {
      v.records[0].data.shoppingOffers[0].priceCents++;
    },
    (v) => {
      v.records[0].data.shoppingOffers[0].pricing.paused = false;
    },
    (v) => {
      v.records[0].data.pricing.generation = "changed";
    },
    (v) => {
      v.records[0].data.primaryOfferId = "wrong";
    },
    (v) => {
      v.views.recipient.items[0].shoppingOffers[0].url = "https://wrong.test/";
    },
    (v) => {
      v.views.recipient.items[0].reservations = [{ buyerId: "private" }];
    },
    (v) => {
      v.views.buyer.buying[0].purchased = 0;
    },
    (v) => {
      v.records[2].data.lastNotifiedPrice++;
    },
    (v) => {
      v.records[3].data.priceCents++;
    },
  ]) {
    const changed = structuredClone(candidate);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, baseline));
  }
});

test("schema 14 migrates legacy offers with fresh bound UUIDs and distinct variants", () => {
  const { baseline, candidate } = shoppingUpgradeFixture(true);
  assertPreserved(candidate, baseline);
  assertPreserved(baseline, baseline);
  assertPreserved(candidate, candidate);
  for (const corrupt of [
    (v) => {
      v.records[0].data.shoppingOffers.pop();
    },
    (v) => {
      v.records[0].data.shoppingOffers.push(
        structuredClone(v.records[0].data.shoppingOffers[1]),
      );
    },
    (v) => {
      v.records[0].data.shoppingOffers[1].id = "not-a-uuid";
    },
    (v) => {
      v.records[0].data.shoppingOffers[1].pricing.generation =
        v.records[0].data.shoppingOffers[1].id;
    },
    (v) => {
      v.records[0].data.shoppingOffers[1].pricing.checkedAt =
        "2026-11-20T00:00:00.000Z";
    },
    (v) => {
      v.records[0].data.shoppingOffers[1].priceCents++;
    },
    (v) => {
      v.records[0].data.shoppingOffers[1].pricing.identity = { obsolete: true };
    },
    (v) => {
      v.records[0].data.pricing.generation =
        baseline.records[0].data.pricing.generation;
    },
    (v) => {
      v.records[0].data.shoppingOffers[0].pricing.generation =
        v.records[0].data.pricing.generation;
    },
    (v) => {
      v.records[0].data.shoppingOffers[1].id =
        "00000000-0000-4000-8000-000000000099";
    }, // Persisted/view ID mismatch.
    (v) => {
      v.records[2].data.generation = v.records[0].data.pricing.generation;
    }, // Watch must re-baseline on its next check.
    (v) => {
      v.views.recipient.items[0].purchaseOffers =
        baseline.records[0].data.purchaseOffers;
    },
  ]) {
    const changed = structuredClone(candidate);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, baseline));
  }
  const recreated = structuredClone(candidate);
  recreated.records[0].data.shoppingOffers[1].id =
    "00000000-0000-4000-8000-000000000099";
  assert.throws(() => assertPreserved(recreated, candidate));
});

test("schema 14 invalidates only unfinished legacy price jobs and retains their targets", () => {
  const { baseline, candidate } = shoppingUpgradeFixture();
  for (const status of ["pending", "running", "complete", "failed"]) {
    const row = {
      kind: "priceChecks",
      id: status,
      data: {
        id: status,
        status,
        itemId: "gift",
        url: baseline.records[0].data.url,
        generation: "original-watch-generation",
        token: "lease-token",
        leaseUntil: "later",
        requestedBy: "buyer",
        outcome: "verified",
      },
    };
    baseline.records.push(row);
    const migrated = structuredClone(row);
    if (["pending", "running"].includes(status)) {
      delete migrated.data.token;
      delete migrated.data.leaseUntil;
      Object.assign(migrated.data, {
        status: "failed",
        outcome: "skipped",
        error: "Superseded by shopping-offer migration.",
      });
    }
    candidate.records.push(migrated);
  }
  assertPreserved(candidate, baseline);
  for (const corrupt of [
    (v) => {
      v.records[4].data.token = "lease-token";
    },
    (v) => {
      v.records[5].data.status = "running";
    },
    (v) => {
      delete v.records[5].data.requestedBy;
    },
    (v) => {
      v.records[6].data.status = "failed";
    },
    (v) => {
      delete v.records[7].data.token;
    },
  ]) {
    const changed = structuredClone(candidate);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, baseline));
  }
});

test("schema 16 derives sources while preserving prices and retailer evidence", () => {
  for (const [priceCents, priceMaxCents, source] of [
    [10900, null, "shops"],
    [100, null, "custom"],
    [0, null, "custom"],
    [null, null, "custom"],
    [10900, 15000, "custom"],
  ]) {
    const before = structuredClone(original);
    before.schemaVersion = 15;
    const item = {
      id: "gift",
      priceCents,
      priceMaxCents,
      shoppingOffers: [
        { id: "shop", url: "https://shop.example/gift", priceCents: 10900 },
      ],
      pricing: { baseline: 10900, generation: "original" },
    };
    before.records = [{ id: item.id, kind: "items", data: item }];
    before.views.recipient.items = [
      { ...structuredClone(item), isRecipient: true },
    ];
    const after = structuredClone(before);
    after.schemaVersion = 16;
    for (const value of [
      after.records[0].data,
      after.views.recipient.items[0],
    ]) {
      value.priceSource = source;
      if (source === "custom") value.pricing.paused = true;
    }
    assertPreserved(after, before);
    const changed = structuredClone(after);
    changed.records[0].data.priceCents = 9000;
    assert.throws(() => assertPreserved(changed, before));
    const wrongSource = structuredClone(after);
    wrongSource.records[0].data.priceSource =
      source === "shops" ? "custom" : "shops";
    assert.throws(() => assertPreserved(wrongSource, before));
    const changedShop = structuredClone(after);
    changedShop.records[0].data.shoppingOffers[0].priceCents = 9000;
    assert.throws(() => assertPreserved(changedShop, before));
  }
});

test("schema 16 distinguishes legacy scalar links from explicitly empty shops", () => {
  for (const explicitEmpty of [false, true]) {
    const before = structuredClone(original);
    before.schemaVersion = 15;
    const item = {
      id: "gift",
      url: "https://shop.example/gift",
      priceCents: 10900,
      ...(explicitEmpty ? { shoppingOffers: [] } : {}),
    };
    before.records = [{ id: "gift", kind: "items", data: item }];
    const after = structuredClone(before);
    after.schemaVersion = 16;
    after.records[0].data.priceSource = explicitEmpty ? "custom" : "shops";
    assertPreserved(after, before);
  }
});

test("schema 18 derives offer capabilities without inventing offers or exposing recipients", () => {
  const baseline = structuredClone(original);
  baseline.schemaVersion = 17;
  baseline.records = [
    {
      id: "wish",
      kind: "items",
      data: { id: "wish", listId: "list", archived: false },
    },
    {
      id: "private",
      kind: "items",
      data: { id: "private", visibility: "private", archived: false },
    },
    {
      id: "archived",
      kind: "items",
      data: { id: "archived", listId: "list", archived: true },
    },
    { id: "list", kind: "lists", data: { id: "list", mode: "surprise" } },
  ];
  baseline.views = {
    recipient: { items: [{ id: "wish", isRecipient: true, canShop: false }] },
    buyer: {
      items: [
        { id: "wish", isRecipient: false, canShop: true, archived: false },
        { id: "private", isRecipient: false, canShop: true, archived: false },
        { id: "archived", isRecipient: false, canShop: true, archived: true },
      ],
    },
  };
  const candidate = structuredClone(baseline);
  candidate.schemaVersion = 18;
  candidate.views.buyer.items[0].canOfferContribution = true;
  candidate.views.buyer.items[0].contributionOffers = [];
  candidate.views.buyer.items[1].canOfferContribution = false;
  candidate.views.buyer.items[2].canOfferContribution = false;
  assertPreserved(candidate, baseline);
  assertPreserved(baseline, baseline);
  for (const corrupt of [
    (v) => {
      v.views.buyer.items[0].canOfferContribution = false;
    },
    (v) => {
      delete v.views.buyer.items[0].contributionOffers;
    },
    (v) => {
      v.views.buyer.items[0].contributionOffers = [{ amountCents: 100 }];
    },
    (v) => {
      v.views.buyer.items[1].canOfferContribution = true;
    },
    (v) => {
      v.views.buyer.items[2].canOfferContribution = true;
    },
    (v) => {
      v.views.recipient.items[0].canOfferContribution = false;
    },
    (v) => {
      v.views.recipient.items[0].contributionOffers = [];
    },
  ]) {
    const bad = structuredClone(candidate);
    corrupt(bad);
    assert.throws(() => assertPreserved(bad, baseline));
  }
});

test("schema 20 preserves legacy privacy and derives independent locks", () => {
  const before = structuredClone(original);
  before.schemaVersion = 19;
  before.records = [
    {
      id: "shared",
      kind: "lists",
      data: {
        id: "shared",
        revision: 3,
        mode: "surprise",
        modeLocked: true,
        groupIds: ["family"],
        ownerIds: ["recipient"],
        pendingOwnerIds: [],
      },
    },
    {
      id: "private",
      kind: "lists",
      data: {
        id: "private",
        revision: 1,
        mode: "transparent",
        modeLocked: false,
        groupIds: [],
        ownerIds: ["recipient"],
        pendingOwnerIds: [],
      },
    },
    {
      id: "event",
      kind: "groupEvents",
      data: { id: "event", revision: 2, mode: "surprise" },
    },
  ];
  before.views = {
    recipient: {
      lists: before.records
        .filter((r) => r.kind === "lists")
        .map((r) => structuredClone(r.data)),
      groupEvents: [structuredClone(before.records[2].data)],
    },
  };
  const after = structuredClone(before);
  after.schemaVersion = 20;
  after.records[0].data.revealPolicyLocked = true;
  after.records[1].data.revealPolicyLocked = false;
  Object.assign(after.records[2].data, {
    modeLocked: true,
    revealPolicyLocked: true,
  });
  after.views.recipient.lists[0].revealPolicyLocked = true;
  after.views.recipient.lists[1].revealPolicyLocked = false;
  Object.assign(after.views.recipient.groupEvents[0], {
    modeLocked: true,
    revealPolicyLocked: true,
  });
  assertPreserved(after, before);
  assertPreserved(before, before);
  for (const corrupt of [
    (v) => {
      v.records[0].data.modeLocked = false;
    },
    (v) => {
      v.records[1].data.revealPolicyLocked = true;
    },
    (v) => {
      v.views.recipient.groupEvents[0].modeLocked = false;
    },
    (v) => {
      v.views.recipient.lists[0].mode = "transparent";
    },
    (v) => {
      v.views.recipient.lists[0].lockReason = "reservation";
    },
  ]) {
    const bad = structuredClone(after);
    corrupt(bad);
    assert.throws(() => assertPreserved(bad, before));
  }
});

test("schema 19 adds only the buyer's derived cost preview", async () => {
  const { createHash } = await import("node:crypto");
  const before = structuredClone(original);
  before.schemaVersion = 18;
  before.users = [{ id: "buyer", email: "buyer@example.test" }];
  before.records = [
    {
      id: "plan",
      kind: "reservations",
      data: { id: "plan", buyerId: "buyer", quantity: 1, purchased: 1 },
    },
  ];
  before.views = {
    "buyer@example.test": {
      buying: [{ id: "plan", item: { id: "wish", archived: false } }],
    },
    "other@example.test": { buying: [{ id: "plan" }] },
  };
  const after = structuredClone(before);
  after.schemaVersion = 19;
  after.views["buyer@example.test"].buying[0].recordedCost = {
    status: "incomplete",
    token: createHash("sha256")
      .update(JSON.stringify(["plan", 1, 1, false, []]))
      .digest("hex"),
  };
  assertPreserved(after, before);
  for (const corrupt of [
    (v) => {
      v.views["buyer@example.test"].buying[0].recordedCost.totalCents = 100;
    },
    (v) => {
      v.views["buyer@example.test"].buying[0].recordedCost.token = "unreviewed";
    },
    (v) => {
      v.views["other@example.test"].buying[0].recordedCost =
        v.views["buyer@example.test"].buying[0].recordedCost;
    },
  ]) {
    const bad = structuredClone(after);
    corrupt(bad);
    assert.throws(() => assertPreserved(bad, before));
  }
});

function protectionUpgradeFixture() {
  const before = structuredClone(original);
  before.schemaVersion = 20;
  before.users = [
    { id: "admin", email: "admin@example.test" },
    { id: "buyer", email: "buyer@example.test" },
    { id: "reader", email: "reader@example.test" },
  ];
  const list = {
    id: "list",
    ownerIds: ["recipient"],
    mode: "surprise",
    groupIds: ["family"],
  };
  const eventList = { ...list, id: "event-list", groupEventId: "event" };
  const gift = {
    id: "gift",
    listId: "list",
    recipientIds: ["recipient"],
    archived: false,
  };
  const set = { ...gift, id: "set", kind: "group" };
  const child = { ...gift, id: "child", parentItemId: "set" };
  const free = { ...gift, id: "free" };
  const eventGift = { ...gift, id: "event-gift", listId: "event-list" };
  before.records = [
    ...[list, eventList].map((data) => ({ kind: "lists", id: data.id, data })),
    ...[gift, set, child, free, eventGift].map((data) => ({
      kind: "items",
      id: data.id,
      data,
    })),
    {
      kind: "people",
      id: "recipient",
      data: { id: "recipient", userId: "admin", admin: true },
    },
    { kind: "groupEvents", id: "event", data: { id: "event" } },
    ...[gift, child, eventGift].map((item) => ({
      kind: "reservations",
      id: `purchase-${item.id}`,
      data: {
        id: `purchase-${item.id}`,
        itemId: item.id,
        buyerId: "buyer",
        quantity: 2,
        purchased: 1,
        ordinary: true,
      },
    })),
    {
      kind: "reservations",
      id: "reservation-only",
      data: {
        id: "reservation-only",
        itemId: "free",
        buyerId: "buyer",
        purchased: 0,
        quantity: 1,
      },
    },
  ];
  const giftView = (item, isRecipient, canEdit) => ({
    ...structuredClone(item),
    isRecipient,
    canEdit,
  });
  before.views = {
    "admin@example.test": {
      lists: [
        { ...list, canEdit: true },
        { ...eventList, canEdit: true },
      ],
      groupEvents: [{ id: "event", canManage: true }],
      items: [
        giftView(gift, true, true),
        {
          ...giftView(set, true, true),
          products: [giftView(child, true, true)],
        },
        giftView(free, true, true),
        giftView(eventGift, true, true),
      ],
    },
    "buyer@example.test": {
      lists: [{ ...list, canEdit: true }],
      items: [giftView(child, false, true)],
      buying: [{ id: "purchase-gift", item: giftView(gift, false, true) }],
    },
    "reader@example.test": {
      lists: [{ ...list, canEdit: false }],
      items: [giftView(gift, false, false)],
    },
  };
  const after = structuredClone(before);
  after.schemaVersion = 21;
  const denied = {
    canArchive: false,
    canTrash: false,
    canPurge: false,
    overrideOperations: [],
  };
  const allowed = {
    canArchive: true,
    canTrash: true,
    canPurge: true,
    overrideOperations: [],
  };
  const adminBlocked = {
    ...denied,
    overrideOperations: ["archive", "trash", "purge"],
  };
  const admin = after.views["admin@example.test"];
  admin.items[0].lifecycle = structuredClone(adminBlocked);
  admin.items[1].lifecycle = structuredClone(adminBlocked);
  admin.items[1].products[0].lifecycle = structuredClone(adminBlocked);
  admin.items[2].lifecycle = structuredClone(allowed);
  admin.items[3].lifecycle = structuredClone(adminBlocked);
  admin.lists[0].lifecycle = {
    ...denied,
    canArchive: true,
    overrideOperations: ["trash", "purge"],
  };
  admin.lists[1].lifecycle = structuredClone(denied);
  admin.groupEvents[0].lifecycle = structuredClone(admin.lists[0].lifecycle);
  const buyer = after.views["buyer@example.test"];
  const message =
    "This gift is marked as purchased and cannot be archived or removed.";
  buyer.items[0].lifecycle = { ...denied, message };
  buyer.buying[0].item.lifecycle = { ...denied, message };
  buyer.lists[0].lifecycle = {
    ...denied,
    canArchive: true,
    message:
      "This collection contains purchased gifts. You can archive it instead.",
  };
  after.views["reader@example.test"].items[0].lifecycle =
    structuredClone(denied);
  after.views["reader@example.test"].lists[0].lifecycle =
    structuredClone(denied);
  return { before, after };
}

test("schema 21 derives lifecycle permissions from retained purchases and viewer authority", () => {
  const { before, after } = protectionUpgradeFixture();
  assertPreserved(after, before);
  assertPreserved(before, before);
  assertPreserved(after, after);
  for (const corrupt of [
    (v) => {
      delete v.views["admin@example.test"].items[0].lifecycle;
    },
    (v) => {
      v.views["admin@example.test"].items[0].lifecycle.canTrash = true;
    },
    (v) => {
      v.views["admin@example.test"].items[0].lifecycle.message = "Purchased!";
    },
    (v) => {
      v.views["admin@example.test"].items[1].products[0].lifecycle.canArchive =
        true;
    },
    (v) => {
      v.views["admin@example.test"].items[2].lifecycle.canTrash = false;
    },
    (v) => {
      v.views["admin@example.test"].lists[0].lifecycle.canArchive = false;
    },
    (v) => {
      v.views["admin@example.test"].lists[1].lifecycle.overrideOperations = [
        "trash",
      ];
    },
    (v) => {
      v.views["admin@example.test"].groupEvents[0].lifecycle.canPurge = true;
    },
    (v) => {
      v.views[
        "buyer@example.test"
      ].buying[0].item.lifecycle.overrideOperations = ["trash"];
    },
    (v) => {
      delete v.views["buyer@example.test"].items[0].lifecycle.message;
    },
    (v) => {
      v.views["reader@example.test"].items[0].lifecycle.canArchive = true;
    },
    (v) => {
      v.views["reader@example.test"].lists[0].lifecycle.message = "Purchased!";
    },
    (v) => {
      v.records.find((r) => r.id === "purchase-gift").data.purchased = 0;
    },
  ]) {
    const bad = structuredClone(after);
    corrupt(bad);
    assert.throws(() => assertPreserved(bad, before));
  }
});

test("schema 21 never explains exchange or hidden-source purchases to another editor", () => {
  for (const hidden of ["exchange", "review", "source"]) {
    const { before, after } = protectionUpgradeFixture();
    for (const evidence of [before, after]) {
      evidence.users.find((u) => u.email === "buyer@example.test").id =
        "another-editor";
      const purchase = evidence.records.find(
        (r) => r.id === "purchase-gift",
      ).data;
      if (hidden === "exchange") purchase.exchangeId = "secret-exchange";
      if (hidden === "review") purchase.privacyReview = true;
      if (hidden === "source")
        delete evidence.views["buyer@example.test"].buying;
    }
    if (hidden !== "source")
      delete after.views["buyer@example.test"].buying[0].item.lifecycle.message;
    delete after.views["buyer@example.test"].lists[0].lifecycle.message;
    assertPreserved(after, before);
    const leaked = structuredClone(after);
    leaked.views["buyer@example.test"].lists[0].lifecycle.message =
      "This collection contains purchased gifts. You can archive it instead.";
    assert.throws(() => assertPreserved(leaked, before));
  }
});

test("schema 22 retains source policy without inventing given status or exposing history", () => {
  const before = structuredClone(original);
  before.schemaVersion = 21;
  before.records = [
    {
      id: "list",
      kind: "lists",
      data: {
        id: "list",
        mode: "surprise",
        revealAfter: "2026-12-26",
        timeZone: "UTC",
      },
    },
    { id: "wish", kind: "items", data: { id: "wish", listId: "list" } },
    { id: "draw", kind: "exchanges", data: { id: "draw", status: "drawn" } },
    {
      id: "purchase",
      kind: "reservations",
      data: {
        id: "purchase",
        itemId: "wish",
        purchased: 1,
        exchangeId: "draw",
      },
    },
    {
      id: "unavailable",
      kind: "reservations",
      data: { id: "unavailable", itemId: "removed", purchased: 1 },
    },
  ];
  before.views = {
    buyer: { buying: [{ id: "purchase", item: { id: "wish" } }] },
    recipient: { items: [{ id: "wish" }] },
  };
  const after = structuredClone(before);
  after.schemaVersion = 22;
  Object.assign(after.records[3].data, {
    sourceListId: "list",
    sourceListMode: "surprise",
    sourceRevealAfter: "2026-12-26",
    sourceTimeZone: "UTC",
    sourceExchangeRevealGivenGivers: false,
  });
  assertPreserved(after, before);
  assertPreserved(after, after);
  for (const corrupt of [
    (v) => {
      v.records[3].data.sourceListMode = "transparent";
    },
    (v) => {
      v.records[3].data.sourceExchangeRevealGivenGivers = true;
    },
    (v) => {
      v.records[3].data.givenQuantity = 1;
    },
    (v) => {
      v.records[3].data.purchased = 2;
    },
    (v) => {
      v.records.push({
        kind: "receivedGifts",
        id: "invented",
        data: { title: "Wish" },
      });
    },
    (v) => {
      v.views.recipient.giverNames = ["Buyer"];
    },
    (v) => {
      v.views.buyer.buying[0].sourceListMode = "surprise";
    },
    (v) => {
      v.records[4].data.sourceListMode = "surprise";
    },
  ]) {
    const changed = structuredClone(after);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, before));
  }
});

test("upgrade compares list membership and permissions independently of database row order", () => {
  const before = structuredClone(original);
  before.views.recipient.lists = [
    { id: "b", mode: "surprise", itemOrder: ["second", "first"] },
    { id: "a", mode: "transparent", canEdit: false },
  ];
  const reordered = structuredClone(before);
  reordered.views.recipient.lists.reverse();
  assertPreserved(reordered, before);
  for (const corrupt of [
    (v) => {
      v.views.recipient.lists[0].canEdit = true;
    },
    (v) => {
      v.views.recipient.lists[1].itemOrder.reverse();
    },
    (v) => {
      v.views.recipient.lists[1].mode = "transparent";
    },
    (v) => {
      v.views.recipient.lists.pop();
    },
    (v) => {
      v.views.recipient.lists.push({ id: "private" });
    },
  ]) {
    const changed = structuredClone(reordered);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, before));
  }
});

test("upgrade compares Buying identities independently of database row order", () => {
  const before = structuredClone(original);
  before.views.buyer.buying = [
    { id: "b", purchased: 2, inHandQuantity: 1, item: { title: "Gift B" } },
    { id: "a", purchased: 0, item: { title: "Gift A" } },
  ];
  const reordered = structuredClone(before);
  reordered.views.buyer.buying.reverse();
  assertPreserved(reordered, before);
  for (const corrupt of [
    (v) => {
      v.views.buyer.buying[0].purchased = 1;
    },
    (v) => {
      v.views.buyer.buying[1].inHandQuantity = 2;
    },
    (v) => {
      v.views.buyer.buying[1].givenQuantity = 1;
    },
    (v) => {
      v.views.buyer.buying[1].item.title = "Changed";
    },
    (v) => {
      v.views.buyer.buying.pop();
    },
    (v) => {
      v.views.recipient.buying = [{ id: "b", purchased: 2 }];
    },
  ]) {
    const changed = structuredClone(reordered);
    corrupt(changed);
    assert.throws(() => assertPreserved(changed, before));
  }
});

test("schema 26 preserves locks and derives only scoped admin override controls", () => {
  const before = structuredClone(original);
  before.schemaVersion = 25;
  before.users = [
    { id: "admin", email: "admin" },
    { id: "shopper", email: "shopper" },
  ];
  before.records = [
    { kind: "people", id: "person", data: { userId: "admin", admin: true } },
  ];
  const lists = [
    { id: "owned", canEdit: true, modeLocked: true },
    { id: "private", canEdit: false, modeLocked: true },
    {
      id: "event-list",
      canEdit: true,
      groupEventId: "event",
      modeLocked: false,
    },
  ];
  before.views = {
    admin: { lists, groupEvents: [{ id: "event" }] },
    shopper: { lists: structuredClone(lists) },
  };
  const after = structuredClone(before);
  after.schemaVersion = 26;
  after.views.admin.lists.forEach(
    (l) => (l.canOverridePolicy = l.id === "owned"),
  );
  after.views.shopper.lists.forEach((l) => (l.canOverridePolicy = false));
  after.views.admin.groupEvents[0].canOverridePolicy = true;
  assert.doesNotThrow(() => assertPreserved(after, before));
  after.views.shopper.lists[0].canOverridePolicy = true;
  assert.throws(() => assertPreserved(after, before), /views changed/);
  after.views.shopper.lists[0].canOverridePolicy = false;
  after.views.admin.lists[0].modeLocked = false;
  assert.throws(() => assertPreserved(after, before), /views changed/);
});
