import { config } from "dotenv";
import { resolve } from "path";

// Try parent directory (if run from scripts/) and current working directory
config({ path: resolve(process.cwd(), "../.env") });
config({ path: resolve(process.cwd(), ".env") });

import { eq, and, sql } from "drizzle-orm";

async function main() {
  const { db, attendanceTable, employeesTable } = await import("@workspace/db");
  const month = "2026-06";
  try {
    const rows = await db
      .select({
        id: attendanceTable.id,
        employeeId: attendanceTable.employeeId,
        employeeName: sql<string>`${employeesTable.firstName} || ' ' || ${employeesTable.lastName}`,
        date: attendanceTable.date,
        status: attendanceTable.status,
      })
      .from(attendanceTable)
      .leftJoin(employeesTable, eq(attendanceTable.employeeId, employeesTable.id))
      .where(
        and(
          sql`to_char(${attendanceTable.date}::date, 'YYYY-MM') = ${month}`
        )
      )
      .orderBy(attendanceTable.date);

    console.log("Count from Drizzle:", rows.length);
    console.log("Latest 10 records:");
    console.log(JSON.stringify(rows.slice(-10), null, 2));
  } catch (err) {
    console.error("Drizzle query failed:", err);
  }
}

main();
