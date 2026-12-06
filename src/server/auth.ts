import { spendingDefaultForState } from "./settings";
import { smsAuth } from "./sms-auth";
import { betterAuth, APIError } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, readState, transact, pool } from "./db";
import * as schema from "./schema";
import { activateAccount, signupAllowed, normalizedEmail } from "./domain";
import { sendEmail } from "./notifications";
export const appUrl = process.env.APP_URL ?? "http://localhost:5173";
export const authClientIpHeader = "x-little-hint-client-ip";
export function makeAuth() {
  if (
    !process.env.BETTER_AUTH_SECRET ||
    process.env.BETTER_AUTH_SECRET.length < 32
  )
    throw new Error("Set BETTER_AUTH_SECRET to at least 32 random characters.");
  return betterAuth({
    logger: { disabled: true },
    appName: "Little Hint",
    baseURL: appUrl,
    basePath: "/api/auth",
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [appUrl],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: false },
    user: { changeEmail: { enabled: false } },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    advanced: {
      useSecureCookies: appUrl.startsWith("https:"),
      ipAddress: { ipAddressHeaders: [authClientIpHeader] },
    },
    rateLimit: { enabled: true, window: 60, max: 30 },
    databaseHooks: {
      user: {
        update: {
          after: async (user, ctx) => {
            if (ctx?.path !== "/email-otp/change-email") return;
            // Require every device to sign in using the newly verified address.
            await pool.query("DELETE FROM session WHERE user_id=$1", [user.id]);
            await transact((s) => {
              s.pushDevices = s.pushDevices.filter((d) => d.userId !== user.id);
              s.smsChallenges = s.smsChallenges.filter(
                (c) => c.userId !== user.id,
              );
              s.smsGrants = s.smsGrants.filter((g) => g.userId !== user.id);
            });
          },
        },
        create: {
          before: async (u) => {
            if (!signupAllowed(await readState(), u.email))
              throw new APIError("FORBIDDEN", {
                message: "An active invitation is required.",
              });
            return { data: { ...u, email: normalizedEmail(u.email) } };
          },
        },
      },
      session: {
        create: {
          before: async (session, ctx) => {
            const r = await pool.query(
              'SELECT id,email,name,email_verified FROM "user" WHERE id=$1',
              [session.userId],
            );
            const u = r.rows[0];
            if (
              ctx?.path === "/sign-in/email-otp" &&
              u?.email !== normalizedEmail(ctx.body.email)
            )
              throw new APIError("FORBIDDEN", {
                message: "Your email changed. Sign in again.",
              });
            if (!u?.email_verified)
              throw new APIError("FORBIDDEN", {
                message: "Verify your email first.",
              });
            await transact((s) =>
              activateAccount(
                s,
                { id: u.id, email: u.email, name: u.name },
                spendingDefaultForState(s),
                true,
              ),
            );
            return { data: session };
          },
          after: async (session, ctx) => {
            if (ctx?.path !== "/sign-in/email-otp") return;
            // The address can change after the before hook but before INSERT.
            // Check after insertion, before Better Auth returns the token. If
            // a change happens later, the email-change hook deletes this row.
            const current = await pool.query(
              'SELECT email,email_verified FROM "user" WHERE id=$1',
              [session.userId],
            );
            if (
              current.rows[0]?.email_verified &&
              current.rows[0]?.email === normalizedEmail(ctx.body.email)
            )
              return;
            await pool.query("DELETE FROM session WHERE id=$1", [session.id]);
            throw new APIError("FORBIDDEN", {
              message: "Your email changed. Sign in again.",
            });
          },
        },
      },
    },
    plugins: [
      smsAuth(),
      emailOTP({
        changeEmail: { enabled: true, verifyCurrentEmail: true },
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: "hashed",
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type === "change-email") {
            await sendEmail(email, {
              kind: "sign-in",
              purpose: "email-change",
              code: otp,
            });
            return;
          }
          const known = await pool.query(
            'SELECT id FROM "user" WHERE email=$1',
            [normalizedEmail(email)],
          );
          if (!known.rowCount && !signupAllowed(await readState(), email))
            return;
          if (type === "email-verification" && known.rowCount) {
            await sendEmail(email, {
              kind: "sign-in",
              purpose: "email-change",
              code: otp,
            });
            return;
          }
          if (type !== "sign-in") return;
          await sendEmail(email, { kind: "sign-in", code: otp });
        },
      }),
      passkey({
        rpID: new URL(appUrl).hostname,
        rpName: "Little Hint",
        origin: appUrl,
      }),
    ],
  });
}
