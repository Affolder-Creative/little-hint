import { afterEach, beforeEach, expect, it, vi } from "vitest";

let makeApp: typeof import("../src/server/app").makeApp;
let appUrl: string;
let app: Awaited<ReturnType<typeof makeApp>> | undefined;

beforeEach(async () => {
  vi.stubEnv("APP_ENV", "test");
  // Better Auth captures NODE_ENV when it loads.
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TEST", undefined);
  vi.stubEnv("BETTER_AUTH_SECRET", "auth-rate-limit-test-secret-only");
  vi.stubEnv("TRUSTED_PROXIES", undefined);
  ({ makeApp } = await import("../src/server/app"));
  ({ appUrl } = await import("../src/server/auth"));
});

afterEach(async () => {
  await app?.close();
  app = undefined;
  vi.unstubAllEnvs();
});

function requestOtp(
  remoteAddress: string,
  headers: Record<string, string> = {},
) {
  return app!.inject({
    method: "POST",
    url: "/api/auth/email-otp/send-verification-otp",
    remoteAddress,
    headers: { origin: new URL(appUrl).origin, ...headers },
    // Better Auth counts requests before body validation. An invalid body
    // exercises the real limiter without writing to the DB or sending mail.
    payload: {},
  });
}

it("gives direct clients separate OTP allowances and ignores incoming IP headers", async () => {
  app = await makeApp();
  const client = "192.0.2.1";
  expect((await requestOtp(client)).statusCode).toBe(400);
  expect(
    (await requestOtp(client, { "x-forwarded-for": "198.51.100.1" }))
      .statusCode,
  ).toBe(400);
  expect(
    (
      await requestOtp(client, {
        "x-forwarded-for": "198.51.100.2, 198.51.100.3",
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await requestOtp(client, {
        "x-forwarded-for": "198.51.100.4",
        "x-little-hint-client-ip": "198.51.100.5",
      })
    ).statusCode,
  ).toBe(429);
  expect((await requestOtp("192.0.2.2")).statusCode).toBe(400);
});

it("uses the client selected by Fastify behind trusted proxies", async () => {
  const proxy = "192.0.2.10";
  vi.stubEnv("TRUSTED_PROXIES", `${proxy},192.0.2.11`);
  app = await makeApp();
  const request = (client: string, earlierHop: string) =>
    requestOtp(proxy, {
      "x-forwarded-for": `${earlierHop}, ${client}, 192.0.2.11`,
    });

  for (let i = 1; i <= 3; i++)
    expect((await request("203.0.113.1", `198.51.100.${i}`)).statusCode).toBe(
      400,
    );
  expect((await request("203.0.113.1", "198.51.100.4")).statusCode).toBe(429);
  expect((await request("203.0.113.2", "198.51.100.4")).statusCode).toBe(400);
});
