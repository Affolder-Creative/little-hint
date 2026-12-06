import { afterEach, expect, it, vi } from "vitest";
import { reviewToken, reviewTokenMatches } from "../src/server/review-token";
import { deletionReview } from "../src/server/admin-accounts";
import { fixture } from "./privacy-fixture";
import { stamp } from "../src/server/domain-common";

afterEach(() => vi.unstubAllEnvs());

it("randomizes previews while authenticating state, actor, scope and nonce", () => {
  vi.stubEnv(
    "BETTER_AUTH_SECRET",
    "review-token-test-secret-at-least-32-characters",
  );
  const state = { actor: "reviewer", privateReporter: "hidden", quantity: 1 };
  const first = reviewToken("claim", state),
    second = reviewToken("claim", state);
  expect(first).not.toBe(second);
  expect(reviewTokenMatches(first, reviewToken("claim", state, first))).toBe(
    true,
  );
  for (const changed of [
    { ...state, actor: "other" },
    { ...state, quantity: 2 },
  ])
    expect(
      reviewTokenMatches(first, reviewToken("claim", changed, first)),
    ).toBe(false);
  expect(reviewTokenMatches(first, reviewToken("report", state, first))).toBe(
    false,
  );
  const tampered = `${first[0] === "0" ? "1" : "0"}${first.slice(1)}`;
  expect(
    reviewTokenMatches(tampered, reviewToken("claim", state, tampered)),
  ).toBe(false);
  expect(reviewTokenMatches("0".repeat(64), reviewToken("claim", state))).toBe(
    false,
  );
  vi.stubEnv(
    "BETTER_AUTH_SECRET",
    "rotated-review-test-secret-at-least-32-characters",
  );
  expect(reviewTokenMatches(first, reviewToken("claim", state, first))).toBe(
    false,
  );
});

it("does not invalidate an account deletion review for unrelated financial activity", () => {
  const f = fixture();
  const target = {
    id: "unrelated-target",
    name: "Target",
    email: "target@example.test",
  };
  f.state.people.push({
    ...stamp(),
    userId: target.id,
    name: target.name,
    guardians: [],
  });
  const reviewer = f.actors[0];
  const first = deletionReview(f.state, reviewer, target);
  expect(deletionReview(f.state, reviewer, target).token).not.toBe(first.token);
  f.state.contributions.push({
    ...stamp(),
    reservationId: "another-plan",
    userId: f.actors[1].id,
    amountCents: 500,
    status: "received",
  });
  expect(
    reviewTokenMatches(
      first.token,
      deletionReview(f.state, reviewer, target, first.token).token,
    ),
  ).toBe(true);
  expect(
    reviewTokenMatches(
      first.token,
      deletionReview(f.state, f.actors[2], target, first.token).token,
    ),
  ).toBe(false);
  f.state.contributions[0].userId = target.id;
  expect(
    reviewTokenMatches(
      first.token,
      deletionReview(f.state, reviewer, target, first.token).token,
    ),
  ).toBe(false);
});
