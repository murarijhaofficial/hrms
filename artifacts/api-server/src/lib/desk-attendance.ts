import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { invalidate } from "./cache.js";
import { logger } from "./logger.js";

// Conditional UPDATE makes this safe across concurrent workers and manual Day End.
// Reports remain unsubmitted: automatic checkout must not invent EOD activity.
export async function closeDeskAttendance(now = new Date()): Promise<number> {
  const result = await db.execute(sql`
    UPDATE attendance a
    SET check_out_time = ((a.date::date + TIME '18:30') AT TIME ZONE 'Asia/Kolkata'),
        working_hours = GREATEST(0, ROUND((EXTRACT(EPOCH FROM
          (((a.date::date + TIME '18:30') AT TIME ZONE 'Asia/Kolkata') - a.check_in_time)) / 3600)::numeric, 2))
    FROM employees e
    WHERE e.id = a.employee_id AND e.role = 'Desk Employee'
      AND a.check_in_time IS NOT NULL AND a.check_out_time IS NULL
      AND ((a.date::date + TIME '18:30') AT TIME ZONE 'Asia/Kolkata') <= ${now.toISOString()}::timestamptz
    RETURNING a.id
  `);
  if (result.rows.length) await invalidate(["attendance", "tracking", "dashboard"]);
  return result.rows.length;
}

export function startDeskAttendanceCloser(): void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await closeDeskAttendance();
    } catch (err) {
      logger.error({ err }, "Automatic Desk Employee checkout failed");
    } finally {
      running = false;
    }
  };
  // Catch up after a restart; every stored checkout is exactly 18:30 IST.
  void tick();
  setInterval(() => void tick(), 15_000).unref();
}
