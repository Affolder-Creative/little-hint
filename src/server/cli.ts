import { privacyPreflight } from "./privacy-review";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { pool, migrate, transact, readState } from "./db";
import { session, verification } from "./schema";
import { stamp, command, activateAccount } from "./domain";
import type { Actor } from "../shared/model";
import {
  assertStagingSeed,
  assertStagingDatabase,
  assertPreviewSeed,
  assertPreviewDatabase,
} from "./deployment";
import { seedPreview } from "./preview-seed";
import { seedStaging } from "./staging-seed";
import { addHouseholdScenario } from "./household-fixtures";
const cmd = process.argv[2];
try {
  if (process.env.APP_ENV === "preview") assertPreviewDatabase();
  if (process.env.APP_ENV === "staging") assertStagingDatabase();
  if (cmd === "privacy-preflight") {
    console.log(JSON.stringify(privacyPreflight(await readState()), null, 2));
  } else if (cmd === "migrate") {
    await migrate();
    console.log("Database migrations applied.");
  } else if (cmd === "seed-preview" || cmd === "ensure-preview") {
    assertPreviewSeed();
    await migrate();
    const emails = await seedPreview(
      pool,
      process.env,
      cmd === "ensure-preview",
    );
    console.log(
      emails.length
        ? "Synthetic preview fixtures created."
        : "Existing preview data retained.",
    );
  } else if (cmd === "seed-staging") {
    assertStagingSeed();
    await migrate();
    const emails = await seedStaging(pool);
    console.log(
      `Synthetic staging data created. Retrieve sign-in codes from Mailpit: ${emails.join(", ")}`,
    );
  } else if (cmd === "seed-households") {
    assertStagingSeed();
    const { rows } = await pool.query(
      'SELECT id,name,email FROM "user" WHERE email = ANY($1)',
      [
        ["alex", "sam", "jamie", "riley", "taylor"].map(
          (n) => `${n}@example.test`,
        ),
      ],
    );
    const added = await transact((s) => addHouseholdScenario(s, rows));
    console.log(
      added
        ? "Synthetic household scenario added."
        : "Household scenario already exists; nothing changed.",
    );
  } else if (cmd === "bootstrap") {
    const email = process.argv[3]?.trim().toLowerCase();
    if (!email || !/^\S+@\S+\.\S+$/.test(email))
      throw new Error("Usage: npm run bootstrap -- admin@example.com");
    await transact((s) => {
      if (
        s.people.some((p) => p.admin) ||
        s.invitations.some((i) => i.bootstrap && !i.revoked)
      )
        throw new Error("Administrator bootstrap already exists.");
      s.invitations.push({
        ...stamp(),
        email,
        bootstrap: true,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      });
    });
    console.log(
      "Administrator invitation created for 24 hours. Sign in with the specified email.",
    );
  } else if (cmd === "demo") {
    if (process.env.NODE_ENV === "production")
      throw new Error("Demo data is disabled in production.");
    await migrate();
    const actors: Actor[] = [
      { id: randomUUID(), name: "Alex Morgan", email: "alex@example.test" },
      { id: randomUUID(), name: "Sam Morgan", email: "sam@example.test" },
      { id: randomUUID(), name: "Jamie Chen", email: "jamie@example.test" },
      { id: randomUUID(), name: "Riley Morgan", email: "riley@example.test" },
    ];
    const count = await pool.query('SELECT count(*) FROM "user"');
    if (Number(count.rows[0].count))
      throw new Error("Demo requires an empty development database.");
    for (const a of actors)
      await pool.query(
        'INSERT INTO "user"(id,name,email,email_verified) VALUES($1,$2,$3,true)',
        [a.id, a.name, a.email],
      );
    await transact((s) => {
      actors.forEach((a, n) => {
        s.invitations.push({
          ...stamp(),
          email: a.email,
          bootstrap: n === 0,
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
        });
        activateAccount(s, a);
      });
      const g = command(s, actors[0], "groups.create", {
        name: "The Morgan circle",
      }) as any;
      g.memberIds = actors.map((a) => a.id);
      const gifts = [
        [
          "A slower Sunday",
          "A ceramic pour-over set",
          "For slow mornings and a really good cup of coffee.",
          4800,
          ["Kitchen", "Coffee"],
        ],
        [
          "Everyday favorites",
          "A little room for ideas",
          "A linen-bound journal for all the things worth keeping.",
          2400,
          ["Creative", "Journaling"],
        ],
        [
          "Outside, together",
          "A weekend on the trail",
          "A lightweight daypack for the next little adventure.",
          8500,
          ["Outdoors", "Travel"],
        ],
        [
          "Things I would love",
          "Music for a quiet evening",
          "A record to add to the Sunday listening stack.",
          3200,
          ["Music", "Vinyl"],
        ],
      ];
      actors.forEach((a, n) => {
        const l = command(s, a, "lists.create", {
          name: gifts[n][0],
          ownerIds: [s.people.find((p) => p.userId === a.id)!.id],
          groupIds: [g.id],
          mode: "surprise",
          description: "Illustrative development data.",
        }) as any;
        command(s, a, "items.create", {
          listId: l.id,
          title: gifts[n][1],
          description: gifts[n][2],
          priceCents: gifts[n][3],
          tags: gifts[n][4],
          quantity: 1,
        });
      });
    });
    console.log(
      "Illustrative demo data created. Sign in as alex@example.test; development email is saved under .local/mail.",
    );
  } else if (cmd === "purge-anonymous-sms-challenges") {
    const { removed, cancelled } = await transact((s) => {
      const before = s.smsChallenges.length;
      s.smsChallenges = s.smsChallenges.filter(
        (ch) => ch.purpose !== "login" || !!ch.userId,
      );
      let cancelled = 0;
      for (const ch of s.smsChallenges) {
        if (
          ch.purpose === "login" &&
          ["pending", "checking"].includes(ch.state)
        ) {
          ch.state = "cancelled";
          delete ch.codeHash;
          cancelled++;
        }
      }
      return { removed: before - s.smsChallenges.length, cancelled };
    });
    console.log(`Removed ${removed} anonymous SMS challenge records.`);
    console.log(`Cancelled ${cancelled} account-linked SMS login challenges.`);
  } else if (cmd === "invalidate-sessions") {
    // The restore procedure stops app and worker before invalidation so no
    // request can finish issuing a session after this transaction commits.
    await transact(async (s, tx) => {
      await tx.delete(session);
      await tx.delete(verification);
      for (const challenge of s.smsChallenges)
        if (["queued", "pending", "checking"].includes(challenge.state))
          challenge.state = "cancelled";
      s.invitations.forEach((i) => {
        i.revoked = true;
      });
      s.links.forEach((l) => {
        l.consumed = true;
      });
      s.notices
        .filter((n) => n.status === "pending")
        .forEach((n) => {
          n.status = "failed";
          n.error = "Restored backup: reconcile delivery before retry.";
        });
      s.imports
        .filter((j) => j.status === "running")
        .forEach((j) => {
          j.status = "failed";
          j.error = "Restored backup: restart this import if needed.";
        });
    });
    console.log(
      "Sessions, verification codes, invitations and pending links invalidated.",
    );
  } else
    throw new Error(
      "Commands: migrate, bootstrap <email>, demo, seed-preview, ensure-preview, seed-staging, seed-households, invalidate-sessions, purge-anonymous-sms-challenges",
    );
} finally {
  await pool.end();
}
