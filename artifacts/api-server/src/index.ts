import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Load workspace settings first, then API-specific fallbacks, before initializing the DB pool.
const envDir = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(envDir, "../../../.env") });
config({ path: resolve(envDir, "../.env") });

const [{ default: app }, { logger }, { runMigrations }, { startDeskAttendanceCloser }] = await Promise.all([
  import("./app.js"),
  import("./lib/logger.js"),
  import("./lib/migrate.js"),
  import("./lib/desk-attendance.js"),
]);

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Run DB migrations before accepting requests
runMigrations()
  .then(() => {
    startDeskAttendanceCloser();
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }
      logger.info({ port }, "Server listening");
    });
  })
  .catch((err) => {
    logger.error({ err }, "Migration failed — starting server anyway");
    // Start anyway so non-DB routes still work
    app.listen(port, () => {
      logger.info({ port }, "Server listening (migrations may have failed)");
    });
  });
