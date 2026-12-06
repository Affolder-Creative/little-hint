import "dotenv/config";
import { makeApp } from "./app";
import { pool, smsAndImportLockPool, assertDatabaseCompatibility } from "./db";
const app = await makeApp();
await assertDatabaseCompatibility();
await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    await app.close();
    await Promise.all([pool.end(), smsAndImportLockPool.end()]);
    process.exit(0);
  });
