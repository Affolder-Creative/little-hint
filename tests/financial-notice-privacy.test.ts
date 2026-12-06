import { expect, it } from "vitest";
import { commandWithAudience as command } from "./discussion-command";
import { fixture } from "./privacy-fixture";
import { activityAllowed, emitActivity, inbox } from "../src/server/activity";
import { noticeAllowed } from "../src/server/domain";
import type { Contribution, Reservation } from "../src/shared/model";

it.each(["buyer", "contributor"])(
  "removes plan-wide notices after the %s loses access, preserving settlement",
  (role) => {
    const f = fixture();
    const buyer = f.actors[1],
      donor = f.actors[2];
    const created = command(f.state, buyer, "reservations.create", {
      itemId: f.item.id,
      quantity: 1,
    }) as Reservation;
    const r = f.state.reservations.find((r) => r.id === created.id)!;
    r.poolTargetCents = 5000;
    const c = command(f.state, donor, "contributions.create", {
      reservationId: r.id,
      amountCents: 1000,
    }) as Contribution;
    const viewer = role === "buyer" ? buyer : donor;
    f.state.notices = [];
    const coverage = {
      itemId: f.item.id,
      coverageReservationId: r.id,
      action: "coverage-conflict",
    };
    const funding = {
      itemId: f.item.id,
      reservationId: r.id,
      action: "funded",
    };
    emitActivity(f.state, "contribution", [viewer.id], coverage);
    emitActivity(f.state, "contribution", [viewer.id], funding);
    expect(f.state.notices).toHaveLength(2);
    expect(inbox(f.state, viewer).unreadCount).toBe(2);
    f.group.memberIds = f.group.memberIds.filter((id) => id !== viewer.id);
    for (const notice of f.state.notices) {
      expect(activityAllowed(f.state, notice)).toBe(false);
      expect(noticeAllowed(f.state, notice)).toBe(false);
    }
    expect(inbox(f.state, viewer).unreadCount).toBe(0);
    emitActivity(f.state, "contribution", [viewer.id], coverage);
    emitActivity(f.state, "contribution", [viewer.id], funding);
    expect(f.state.notices).toHaveLength(2);
    emitActivity(f.state, "contribution", [viewer.id], {
      itemId: f.item.id,
      reservationId: r.id,
      contributionId: c.id,
      action: "received",
    });
    expect(f.state.notices).toHaveLength(3);
    expect(noticeAllowed(f.state, f.state.notices[2])).toBe(true);
    expect(inbox(f.state, viewer).unreadCount).toBe(1);
  },
);
