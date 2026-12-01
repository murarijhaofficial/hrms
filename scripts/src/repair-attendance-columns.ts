import { config } from "dotenv";
import pg from "pg";
config({ path: ".env", quiet: true });
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout = '5s'");
  for (const column of ["check_out_lat", "check_out_lng", "distance_km"]) {
    await client.query(`ALTER TABLE attendance ADD COLUMN IF NOT EXISTS ${column} REAL`);
  }
  await client.query("SELECT check_out_lat, check_out_lng, distance_km FROM attendance LIMIT 0");
  await client.query("COMMIT");
  console.log("Attendance columns repaired and verified; existing records preserved.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
