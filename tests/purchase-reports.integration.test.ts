import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { fixture } from "./privacy-fixture";
import { command, giftView, idempotent, world } from "../src/server/domain";
import { coverageConflict } from "../src/server/gift-coverage";
import { contributionHistory } from "../src/server/buying-history";
import type { Actor, Contribution, State } from "../src/shared/model";

const url = process.env.TEST_DATABASE_URL;
const mail = vi.hoisted(() => vi.fn());
vi.mock("../src/server/notifications", async (original) => ({
  ...(await original<typeof import("../src/server/notifications")>()),
  sendEmail: (...args: unknown[]) => mail(...args),
}));
describe.skipIf(!url)("persisted purchase reports", () => {
  let db: typeof import("../src/server/db");
  let f: ReturnType<typeof fixture>;
  const input = () => ({ itemId: f.item.id, quantity: 1, protected: false });
  const preview = (s: State, values = {}) =>
    command(s, f.actors[1], "purchase-reports.preview", {
      ...input(),
      ...values,
    }) as { token: string };
  const save = (s: State, values = {}) =>
    command(s, f.actors[1], "purchase-reports.save", {
      ...input(),
      ...values,
      reviewToken: preview(s, values).token,
      confirmNotRecorded: true,
      confirmConflict: true,
    }) as { id: string };
  const reserve = (s: State, actor: Actor = f.actors[2]) =>
    command(s, actor, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
      ordinary: true,
      expectedListMode: "surprise",
    }) as { id: string };
  beforeAll(async () => {
    if (new URL(url!).pathname !== "/little_hint_test")
      throw new Error("Use isolated little_hint_test.");
    process.env.DATABASE_URL = url;
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_URL", "http://localhost:3197");
    vi.stubEnv(
      "BETTER_AUTH_SECRET",
      "purchase-report-test-secret-at-least-32-characters",
    );
    db = await import("../src/server/db");
    await db.migrate();
  });
  beforeEach(async () => {
    f = fixture();
    f.item.quantity = 1;
    f.state.preferences.push(world(f.state, f.actors[0]).preferences);
    await db.pool.query("DELETE FROM app_record");
    await db.transact((s) => Object.assign(s, f.state));
  });
  afterAll(async () => {
    await db?.pool.end();
    vi.unstubAllEnvs();
  });

  it.each([true, false])(
    "serializes last-unit report/reservation races (report first: %s)",
    async (reportFirst) => {
      const before = world(await db.readState(), f.actors[0]);
      const review = preview(await db.readState());
      const report = () =>
        db.transact((s) =>
          command(s, f.actors[1], "purchase-reports.save", {
            ...input(),
            reviewToken: review.token,
          }),
        );
      const reservation = () => db.transact((s) => reserve(s));
      const result = await Promise.allSettled(
        reportFirst ? [report(), reservation()] : [reservation(), report()],
      );
      expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      let state = await db.readState();
      if (!state.purchaseReports.length) {
        await db.transact((s) => save(s));
        state = await db.readState();
        expect(state.reservations[0].quantity).toBe(1);
        expect(
          coverageConflict(state, f.actors[2], state.reservations[0]),
        ).toMatchObject({ reviewed: false });
      }
      expect(state.purchaseReports).toHaveLength(1);
      expect(state.spendingRecords).toEqual([]);
      expect(giftView(state, f.actors[3], state.items[0]).available).toBe(0);
      const after = world(state, f.actors[0]);
      expect(after.lists.find((l) => l.id === f.lists[0].id)?.modeLocked).toBe(
        true,
      );
      before.lists.find((l) => l.id === f.lists[0].id)!.modeLocked = true;
      before.lists.sort((a, b) => a.id.localeCompare(b.id));
      after.lists.sort((a, b) => a.id.localeCompare(b.id));
      for (const key of Object.keys(before) as (keyof typeof before)[])
        expect(after[key], `Recipient ${key} must stay unchanged`).toEqual(
          before[key],
        );
    },
  );

  it("retries one committed report without duplicate history or notices", async () => {
    await db.transact((s) => reserve(s));
    const body = {
      ...input(),
      reviewToken: preview(await db.readState()).token,
      confirmNotRecorded: true,
      confirmConflict: true,
    };
    await Promise.all(
      [1, 2].map(() =>
        db.transact((s) =>
          idempotent(
            s,
            f.actors[1],
            "report_integration_retry",
            "purchase-reports.save",
            body,
          ),
        ),
      ),
    );
    const state = await db.readState();
    expect(state.purchaseReports).toHaveLength(1);
    expect(state.purchaseReports[0].history).toHaveLength(1);
    expect(state.notices.filter((n) => n.coverageReservationId)).toHaveLength(
      1,
    );
    expect(await db.readState()).toEqual(state);
  });

  it("loads complete coverage for contributor history without exposing report identity", async () => {
    await db.transact((s) => {
      s.items[0].quantity = 3;
      const r = reserve(s);
      reserve(s, f.actors[3]);
      const record = s.reservations.find((v) => v.id === r.id)!;
      command(s, f.actors[2], "reservations.update", {
        ...record,
        poolTargetCents: 2000,
      });
      command(s, f.actors[1], "contributions.create", {
        reservationId: r.id,
        amountCents: 500,
      });
      save(s, { quantity: 2, protected: true, buyerName: "Hidden buyer" });
    });
    const full = await db.readState();
    const partial = await db.readBuyingState(f.actors[1].id);
    const history = contributionHistory(partial, f.actors[1], {});
    expect(history.rows[0].coverageConflict).toEqual(
      contributionHistory(full, f.actors[1], {}).rows[0].coverageConflict,
    );
    expect(history.rows[0].coverageConflict).toMatchObject({ reviewed: false });
    expect(JSON.stringify(history)).not.toContain("Hidden buyer");
    const c = full.contributions[0];
    await expect(
      db.transact((s) =>
        command(s, f.actors[1], "contributions.update", {
          id: c.id,
          revision: c.revision,
          status: "sent",
        }),
      ),
    ).rejects.toThrow("possible duplicate");
    await db.transact((s) =>
      command(s, f.actors[1], "reservations.review-coverage", {
        id: c.reservationId,
        token: history.rows[0].coverageConflict!.token,
      }),
    );
    await db.transact((s) =>
      command(s, f.actors[1], "contributions.update", {
        id: c.id,
        revision: c.revision,
        status: "sent",
      }),
    );
    expect((await db.readState()).contributions[0].status).toBe("sent");
  });

  it("keeps settlement history but hides live gift signals after a contributor loses access", async () => {
    const [owner, donor, buyer] = f.actors;
    await db.transact((s) => {
      const r = reserve(s, buyer);
      const record = s.reservations.find((v) => v.id === r.id)!;
      command(s, buyer, "reservations.update", {
        ...record,
        poolTargetCents: 2000,
      });
      const c = command(s, donor, "contributions.create", {
        reservationId: r.id,
        amountCents: 500,
      }) as Contribution;
      command(s, donor, "contributions.update", { ...c, status: "sent" });
      command(s, buyer, "contributions.update", { ...c, status: "received" });
      command(s, buyer, "contributions.return", {
        id: c.id,
        revision: c.revision,
        amountCents: 200,
        date: "2026-01-01",
      });
      save(s, { protected: true, buyerName: "Hidden buyer" });
    });

    const app = (await import("fastify")).default();
    const { registerCollections } = await import("../src/server/collections");
    registerCollections(app, async () => donor);
    const before = await db.readBuyingState(donor.id);
    const [c] = before.contributions;
    const url = `/api/v1/buying/contribution/${c.id}`;
    try {
      const visible = await app.inject({ url });
      expect(visible.statusCode, visible.body).toBe(200);
      expect(visible.json().reservation).toMatchObject({
        sourceState: "active",
        sourceVersion: expect.any(Number),
        coverageConflict: { reviewed: false },
      });

      await db.transact((s) => {
        command(s, owner, "groups.remove", {
          groupId: f.group.id,
          userId: donor.id,
        });
        s.lists.find((l) => l.id === f.item.listId)!.archiveAfter =
          "2020-01-01";
      });
      const partial = await db.readBuyingState(donor.id);
      const full = await db.readState();
      const [retained] = partial.contributions;
      expect(retained).toMatchObject({
        amountCents: 500,
        status: "received",
        returns: [{ amountCents: 200, status: "sent" }],
      });
      const expectedRow = {
        contribution: retained,
        title: f.item.title,
        purchaser: false,
        contributorName: donor.name,
        purchaserName: buyer.name,
      };
      expect(contributionHistory(partial, donor, {}).rows).toEqual([
        expectedRow,
      ]);
      expect(world(full, donor).contributionHistory).toEqual([expectedRow]);
      expect(contributionHistory(full, buyer, {}).rows[0]).toMatchObject({
        sourceState: "archived",
        coverageConflict: { reviewed: false },
      });
      const hidden = await app.inject({ url });
      expect(hidden.statusCode, hidden.body).toBe(200);
      expect(hidden.json()).toEqual({
        contribution: retained,
        purchaser: false,
        reservation: {
          id: retained.reservationId,
          titleSnapshot: f.item.title,
        },
      });
      await db.transact((s) =>
        command(s, donor, "contributions.return-update", {
          id: retained.id,
          revision: retained.revision,
          returnId: retained.returns![0].id,
          status: "received",
          date: "2026-01-02",
        }),
      );
      const settled = await app.inject({ url });
      expect(settled.statusCode, settled.body).toBe(200);
      expect(settled.json().contribution.returns[0].status).toBe("received");
    } finally {
      await app.close();
    }
  });

  it("rejects a stale correction atomically and invalidates prior coverage review", async () => {
    await db.transact((s) => {
      reserve(s);
      save(s);
    });
    const state = await db.readState(),
      report = state.purchaseReports[0],
      r = state.reservations[0];
    await db.transact((s) =>
      command(s, f.actors[2], "reservations.review-coverage", {
        id: r.id,
        token: coverageConflict(state, f.actors[2], r)!.token,
      }),
    );
    const edit = {
      reportId: report.id,
      revision: report.revision,
      quantity: 2,
    };
    const review = preview(state, edit);
    await db.transact((s) => save(s, edit));
    await expect(
      db.transact((s) =>
        command(s, f.actors[1], "purchase-reports.save", {
          ...input(),
          ...edit,
          reviewToken: review.token,
          confirmConflict: true,
          confirmNotRecorded: true,
        }),
      ),
    ).rejects.toThrow();
    const after = await db.readState();
    expect(after.purchaseReports[0].history).toHaveLength(2);
    expect(
      coverageConflict(after, f.actors[2], after.reservations[0])?.reviewed,
    ).toBe(false);
    await expect(
      db.transact((s) =>
        command(s, f.actors[2], "reservations.update", {
          ...s.reservations[0],
          purchased: 1,
        }),
      ),
    ).rejects.toThrow("possible duplicate");
    expect((await db.readState()).reservations[0].purchased).toBe(0);
  });

  it("upgrades schema 23 locks without creating report or spending facts", async () => {
    await db.pool.query("DELETE FROM schema_migration WHERE version=24");
    await db.pool.query(
      "UPDATE app_record SET data=data-'modeLocked'-'revealPolicyLocked' WHERE kind='lists'",
    );
    await db.migrate();
    const state = await db.readState();
    expect(state.lists.every((l) => l.modeLocked && l.revealPolicyLocked)).toBe(
      true,
    );
    expect(state.purchaseReports).toEqual([]);
    expect(state.spendingRecords).toEqual([]);
    await db.migrate();
    expect(await db.readState()).toEqual(state);
  });

  it.each([true, false])(
    "serializes a whole claim against correction (claim first: %s)",
    async (claimFirst) => {
      await db.transact((s) =>
        save(s, { buyerPersonId: f.state.people[2].id }),
      );
      const state = await db.readState(),
        report = state.purchaseReports[0];
      const payload = { reportId: report.id, revision: report.revision };
      const reviewed = command(
        state,
        f.actors[2],
        "purchase-reports.claim-preview",
        payload,
      ) as { token: string };
      const claim = () =>
        db.transact((s) =>
          command(s, f.actors[2], "purchase-reports.claim", {
            ...payload,
            reviewToken: reviewed.token,
            confirmed: true,
          }),
        );
      const correction = () =>
        db.transact((s) =>
          save(s, {
            ...payload,
            quantity: 2,
            buyerPersonId: f.state.people[2].id,
          }),
        );
      const result = await Promise.allSettled(
        claimFirst ? [claim(), correction()] : [correction(), claim()],
      );
      expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const after = await db.readState();
      expect(after.purchaseReports[0].history).toHaveLength(2);
      const claimed = after.purchaseReports[0].status === "claimed";
      expect(after.reservations).toHaveLength(claimed ? 1 : 0);
      expect(
        after.spendingRecords.filter((r) => r.kind === "purchase"),
      ).toHaveLength(claimed ? 1 : 0);
    },
  );

  it("commits concurrent claim retries once and persists claimed history across reads", async () => {
    await db.transact((s) =>
      save(s, { buyerPersonId: f.state.people[2].id, protected: true }),
    );
    const state = await db.readState(),
      report = state.purchaseReports[0];
    const payload = { reportId: report.id, revision: report.revision };
    const review = command(
      state,
      f.actors[2],
      "purchase-reports.claim-preview",
      payload,
    ) as { token: string };
    const body = { ...payload, reviewToken: review.token, confirmed: true };
    await Promise.all(
      [1, 2].map(() =>
        db.transact((s) =>
          idempotent(
            s,
            f.actors[2],
            "claim_integration_retry",
            "purchase-reports.claim",
            body,
          ),
        ),
      ),
    );
    const after = await db.readState();
    expect(after.purchaseReports[0].status).toBe("claimed");
    expect(after.reservations).toHaveLength(1);
    expect(after.reservations[0].protectedReport).toBe(true);
    expect(
      after.spendingRecords.filter((r) => r.kind === "purchase"),
    ).toHaveLength(1);
    expect(await db.readState()).toEqual(after);
    expect(giftView(after, f.actors[3], after.items[0]).available).toBe(0);
  });

  it("authorizes real HTTP routes and omits protected identities from admin responses", async () => {
    const app = await (await import("../src/server/app")).makeApp();
    const origin = "http://localhost:3197";
    const post = (path: string, body: unknown, cookie = "") =>
      app.inject({
        method: "POST",
        url: path,
        headers: { origin, cookie, "idempotency-key": crypto.randomUUID() },
        payload: body as Record<string, unknown>,
      });
    const cookies: string[] = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await db.pool.query(
        'TRUNCATE session, account, verification, passkey, "user" CASCADE',
      );
      for (const a of f.actors) {
        vi.setSystemTime(Date.now() + 61_000);
        await db.pool.query(
          'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,$2,$3,true)',
          [a.id, a.name, a.email],
        );
        expect(
          (
            await post("/api/auth/email-otp/send-verification-otp", {
              email: a.email,
              type: "sign-in",
            })
          ).statusCode,
        ).toBe(200);
        const signedIn = await post("/api/auth/sign-in/email-otp", {
          email: a.email,
          otp: mail.mock.calls.at(-1)![1].code,
        });
        expect(signedIn.statusCode, signedIn.body).toBe(200);
        cookies.push(
          ([signedIn.headers["set-cookie"]].flat() as string[])
            .map((c) => c.split(";")[0])
            .join("; "),
        );
      }
      await db.transact((s) => {
        s.people.find((p) => p.userId === f.actors[3].id)!.admin = true;
      });
      const body = {
        ...input(),
        protected: true,
        buyerPersonId: f.state.people[2].id,
      };
      expect(
        (await post("/api/v1/purchase-reports/preview", body, cookies[0]))
          .statusCode,
      ).toBe(404);
      const reviewed = await post(
        "/api/v1/purchase-reports/preview",
        body,
        cookies[1],
      );
      expect(reviewed.statusCode, reviewed.body).toBe(200);
      const saved = await post(
        "/api/v1/purchase-reports/save",
        { ...body, reviewToken: reviewed.json().token },
        cookies[1],
      );
      expect(saved.statusCode, saved.body).toBe(200);
      const id = saved.json().id;
      const get = (cookie: string) =>
        app.inject({
          method: "GET",
          url: `/api/v1/purchase-reports/${id}`,
          headers: { cookie },
        });
      expect((await get(cookies[0])).statusCode).toBe(404);
      expect((await get(cookies[2])).json()).toMatchObject({ canClaim: true });
      const admin = await get(cookies[3]);
      expect(admin.statusCode, admin.body).toBe(200);
      expect(admin.json()).toMatchObject({
        quantity: 1,
        canCorrect: true,
        canEditBuyer: false,
      });
      for (const field of [
        "reporterName",
        "buyerName",
        "buyerPersonId",
        "history",
        "createdAt",
      ])
        expect(admin.json()).not.toHaveProperty(field);
      expect(admin.body).not.toContain(f.actors[1].id);
      const own = await get(cookies[1]);
      expect(own.json()).toMatchObject({
        mine: true,
        buyerPersonId: f.state.people[2].id,
      });
      expect((await db.readState()).spendingRecords).toEqual([]);
      const claimBody = { reportId: id, revision: own.json().revision };
      expect(
        (
          await post(
            "/api/v1/purchase-reports/claim-preview",
            claimBody,
            cookies[0],
          )
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await post(
            "/api/v1/purchase-reports/claim-preview",
            claimBody,
            cookies[3],
          )
        ).statusCode,
      ).toBe(404);
      const claimReview = await post(
        "/api/v1/purchase-reports/claim-preview",
        claimBody,
        cookies[2],
      );
      expect(claimReview.statusCode, claimReview.body).toBe(200);
      const claimed = await post(
        "/api/v1/purchase-reports/claim",
        {
          ...claimBody,
          reviewToken: claimReview.json().token,
          confirmed: true,
        },
        cookies[2],
      );
      expect(claimed.statusCode, claimed.body).toBe(200);
      expect((await get(cookies[0])).statusCode).toBe(404);
      expect((await get(cookies[1])).json()).toMatchObject({
        status: "claimed",
        canCorrect: false,
      });
      expect((await get(cookies[2])).json()).not.toHaveProperty("history");
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });
});
