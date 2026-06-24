import dotenv from "dotenv";
dotenv.config({ path: "../../.env" });

import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq, and, sql } from "drizzle-orm";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

// Define schema objects manually since we don't want build compile steps
import { attendanceTable, employeesTable } from "./src/schema/attendance.js";

try {
  const month = "2026-06";
  const rows = await db
    .select({
      id: attendanceTable.id,
      employeeId: attendanceTable.employeeId,
      date: attendanceTable.date,
      status: attendanceTable.status,
    })
    .from(attendanceTable)
    .where(
      and(
        sql`to_char(${attendanceTable.date}::date, 'YYYY-MM') = ${month}`
      )
    )
    .orderBy(attendanceTable.date);

  console.log("Count from Drizzle:", rows.length);
  console.log("Latest 5 records:", rows.slice(-5));
} catch (err) {
  console.error("Drizzle query failed:", err);
} finally {
  await pool.end();
}
