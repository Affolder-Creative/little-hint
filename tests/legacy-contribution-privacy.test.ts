import { describe, expect, it } from "vitest";
import { commandWithAudience as command } from "./discussion-command";
import { contributionHistory } from "../src/server/buying-history";
import type { Contribution, Reservation } from "../src/shared/model";
import { fixture, draw } from "./privacy-fixture";

describe("legacy buyer anonymity", () => {
  it.each(["explicit", "inferred"])(
    "blocks new enrollment during %s privacy review",
    (review) => {
      const f = fixture();
      const { giver, observer } = draw(f);
      const created = command(f.state, giver, "reservations.create", {
        itemId: f.item.id,
        quantity: 1,
        ordinary: true,
      }) as Reservation;
      const r = f.state.reservations.find((r) => r.id === created.id)!;
      r.poolTargetCents = 5000;
      if (review === "explicit") r.privacyReview = true;
      else delete r.ordinary;
      expect(() =>
        command(f.state, observer, "contributions.create", {
          reservationId: r.id,
          amountCents: 1000,
        }),
      ).toThrow("Shared gift not found.");
      expect(f.state.contributions).toEqual([]);
      expect(contributionHistory(f.state, observer, {}).rows).toEqual([]);
      // An explicit ordinary-gift review reopens legitimate enrollment.
      r.privacyReview = false;
      r.ordinary = true;
      expect(
        command(f.state, observer, "contributions.create", {
          reservationId: r.id,
          amountCents: 1000,
        }),
      ).toMatchObject({ userId: observer.id });
    },
  );

  it("preserves an existing contributor's payment settlement during review", () => {
    const f = fixture();
    const { giver, observer } = draw(f);
    const created = command(f.state, giver, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
      ordinary: true,
    }) as Reservation;
    const r = f.state.reservations.find((r) => r.id === created.id)!;
    r.poolTargetCents = 5000;
    const pledged = command(f.state, observer, "contributions.create", {
      reservationId: r.id,
      amountCents: 1000,
    }) as Contribution;
    const c = f.state.contributions.find((c) => c.id === pledged.id)!;
    r.privacyReview = true;
    command(f.state, observer, "contributions.update", {
      id: c.id,
      revision: c.revision,
      status: "sent",
      acknowledgeHiddenSource: true,
    });
    command(f.state, giver, "contributions.update", {
      id: c.id,
      revision: c.revision,
      status: "received",
    });
    expect(c.status).toBe("received");
    expect(c.amountCents).toBe(1000);
  });
});
