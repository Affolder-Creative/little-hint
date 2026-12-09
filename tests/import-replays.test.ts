import { afterEach, expect, it, vi } from "vitest";
import { command, idempotent, stamp } from "../src/server/domain";
import { emptyState, type ImportJob } from "../src/shared/model";
afterEach(() => vi.unstubAllEnvs());
function fixture() {
  vi.stubEnv("SCRAPING_PROVIDER", "auto");
  const state = emptyState();
  const actor = { id: "alice", email: "alice@example.test", name: "Alice" };
  const person = { ...stamp(), name: "Alice", userId: actor.id, guardians: [] };
  state.people.push(person);
  const list = command(state, actor, "lists.create", {
    name: "Wishes",
    ownerIds: [person.id],
    groupIds: [],
    mode: "surprise",
  }) as { id: string };
  const input = {
    url: "https://example.com/gift",
    draft: { listId: list.id, fields: { title: "Draft" }, touched: ["title"] },
  };
  const key = stamp().id;
  const first = idempotent(
    state,
    actor,
    key,
    "imports.create",
    input,
  ) as ImportJob;
  return { state, actor, input, key, first, job: state.imports[0] };
}
it("replays the live import status so a lost create response can resume polling", () => {
  const f = fixture();
  f.job.status = "running";
  f.job.diagnostic = { stage: "lookup", reason: "private diagnostics" };
  const replay = idempotent(
    f.state,
    f.actor,
    f.key,
    "imports.create",
    f.input,
  ) as ImportJob;
  expect(replay).toMatchObject({
    id: f.first.id,
    status: "running",
    draft: { revision: 1 },
    replayed: true,
  });
  expect(replay).not.toHaveProperty("diagnostic");
  expect(f.state.imports).toHaveLength(1);
  f.job.status = "complete";
  f.job.result = { title: "Current shop title" };
  expect(
    idempotent(f.state, f.actor, f.key, "imports.create", f.input),
  ).toMatchObject({
    status: "complete",
    result: { title: "Current shop title" },
  });
});
it("returns the current draft revision on retry without applying the edit twice", () => {
  const f = fixture();
  const key = stamp().id;
  const edit = {
    id: f.job.id,
    revision: 1,
    fields: { title: "Edited" },
    touched: ["title"],
  };
  idempotent(f.state, f.actor, key, "imports.update", edit);
  const replay = idempotent(
    f.state,
    f.actor,
    key,
    "imports.update",
    edit,
  ) as ImportJob;
  expect(replay.draft).toMatchObject({
    revision: 2,
    fields: { title: "Edited" },
  });
  command(f.state, f.actor, "imports.update", {
    ...edit,
    revision: replay.draft!.revision,
    fields: { title: "Next edit" },
  });
  expect(f.job.draft!.revision).toBe(3);
  expect(
    idempotent(f.state, f.actor, key, "imports.update", edit),
  ).toMatchObject({ draft: { revision: 3, fields: { title: "Next edit" } } });
});
it("reauthorizes import replay ownership and refuses removed jobs", () => {
  const f = fixture();
  f.job.userId = "bob";
  expect(() =>
    idempotent(f.state, f.actor, f.key, "imports.create", f.input),
  ).toThrow("Import not found");
  f.state.imports = [];
  expect(() =>
    idempotent(f.state, f.actor, f.key, "imports.create", f.input),
  ).toThrow("Import not found");
  expect(f.state.imports).toHaveLength(0);
});

it("manual retry resets automatic attempts and diagnostics while preserving draft edits and usage", () => {
  const f = fixture();
  f.job.status = "failed";
  f.job.unlockerRetry = {
    attempts: 2,
    status: "finished",
    configuration: "old",
  };
  f.job.diagnostic = { stage: "ai-web", reason: "AI request rejected" };
  f.job.diagnostics = [f.job.diagnostic];
  f.state.usage.push({ ...stamp(), key: "test:brightdata", count: 2 });
  const view = command(f.state, f.actor, "imports.retry", {
    id: f.job.id,
  }) as ImportJob;
  expect(f.job.status).toBe("pending");
  expect(f.job.unlockerRetry).toBeUndefined();
  expect(f.job.diagnostics).toBeUndefined();
  expect(view.draft?.fields.title).toBe("Draft");
  expect(f.state.usage[0].count).toBe(2);
});

it.each(["edited", "removed", "group"])(
  "adds a saved draft with a %s product link",
  (mode) => {
    const f = fixture();
    const originalUrl = f.job.url;
    const url = mode === "edited" ? `${originalUrl}?variant=walnut` : "";
    const products =
      mode === "group"
        ? [{ title: "Walnut box", url: originalUrl }]
        : undefined;
    command(f.state, f.actor, "imports.update", {
      id: f.job.id,
      revision: f.job.draft!.revision,
      fields: { title: "Edited gift", url },
      touched: ["title", "url"],
    });
    const saved = command(f.state, f.actor, "items.create", {
      listId: f.job.draft!.listId,
      title: "Edited gift",
      url,
      importId: f.job.id,
      importDraftRevision: f.job.draft!.revision,
      ...(products ? { kind: "group", products } : {}),
    });
    expect(saved).toMatchObject({ title: "Edited gift", url });
    expect(f.job.draft!.state).toBe("published");
    expect(f.job.url).toBe(originalUrl);
  },
);

it("adds an edited friend idea once while preserving its saved details", () => {
  const f = fixture();
  const friend = command(f.state, f.actor, "friends.create", {
    name: "Friend",
  }) as { id: string; personId: string };
  const originalUrl = "https://shop.example/box";
  const url = `${originalUrl}?wood=walnut`;
  const job = command(f.state, f.actor, "imports.create", {
    url: originalUrl,
    draft: {
      kind: "idea",
      recipientId: friend.personId,
      friendEntryId: friend.id,
      fields: { title: "Box" },
      touched: ["title"],
    },
  }) as ImportJob;
  const fields = {
    title: "Engraved wood gift box",
    url,
    description: "Keep the engraving note",
    tags: "Keepsake, Storage",
    priceSource: "custom",
    priceCents: 8900,
    priceMaxCents: 11900,
    shoppingOffers: [
      {
        id: "walnut",
        url,
        label: "Shop",
        note: "Walnut, engraved",
        priceCents: 8900,
      },
    ],
    primaryOfferId: "walnut",
  };
  command(f.state, f.actor, "imports.update", {
    id: job.id,
    revision: job.draft!.revision,
    fields,
    touched: Object.keys(fields),
  });
  const active = f.state.imports.find((j) => j.id === job.id)!;
  const input = {
    ...fields,
    tags: ["Keepsake", "Storage"],
    recipientIds: [friend.personId],
    friendEntryId: friend.id,
    importId: job.id,
    importDraftRevision: active.draft!.revision,
  };
  const key = stamp().id;
  const saved = idempotent(f.state, f.actor, key, "items.create", input) as {
    id: string;
  };
  expect(f.state.items.find((i) => i.id === saved.id)).toMatchObject({
    ...fields,
    tags: ["Keepsake", "Storage"],
    recipientIds: [friend.personId],
  });
  expect(active.draft!.state).toBe("published");
  expect(active.draft!.fields).toEqual(fields);
  expect(active.url).toBe(originalUrl);
  expect(
    idempotent(f.state, f.actor, key, "items.create", input),
  ).toMatchObject({ id: saved.id, replayed: true });
  expect(() =>
    command(f.state, f.actor, "items.create", {
      ...input,
      allowDuplicate: true,
    }),
  ).toThrow("This draft has already been added or changed.");
  expect(f.state.items).toHaveLength(1);
});

it("keeps the draft active when a changed-link publication has a stale revision", () => {
  const f = fixture();
  const draft = structuredClone(f.job.draft);
  expect(() =>
    command(f.state, f.actor, "items.create", {
      listId: f.job.draft!.listId,
      title: "Edited gift",
      url: `${f.job.url}?variant=walnut`,
      importId: f.job.id,
      importDraftRevision: 0,
    }),
  ).toThrow("This draft changed. Reopen it before saving.");
  expect(f.job.draft).toEqual(draft);
  expect(f.state.items).toHaveLength(0);
});
