import { db, attendanceTable, employeesTable, leavesTable, holidaysTable } from "@workspace/db";
import { attendanceDate } from "./attendance-time.js";
import { eq, and } from "drizzle-orm";

function parseDateStr(str: string): Date {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function isSunday(d: Date): boolean {
  return d.getDay() === 0;
}

export async function syncAbsentAttendance(employeeId?: number): Promise<void> {
  // 1. Get employees to sync
  let employees = [];
  if (employeeId) {
    employees = await db.select().from(employeesTable).where(eq(employeesTable.id, employeeId));
  } else {
    employees = await db.select().from(employeesTable).where(eq(employeesTable.status, "active"));
  }

  const today = parseDateStr(attendanceDate());
  const todayStr = formatDate(today);
  const yesterday = addDays(today, -1);
  const yesterdayStr = formatDate(yesterday);
  const ninetyDaysAgo = addDays(today, -90);

  // Fetch all holidays once
  const holidays = await db.select().from(holidaysTable);
  const holidayDates = new Set(holidays.map((h) => h.date));

  for (const emp of employees) {
    if (!emp.joiningDate) continue;

    const joiningDate = parseDateStr(emp.joiningDate);
    // Start date is the later of joiningDate or 90 days ago
    const startDate = joiningDate > ninetyDaysAgo ? joiningDate : ninetyDaysAgo;

    // Fetch existing attendance records for this employee
    const existingRecords = await db
      .select({ date: attendanceTable.date, status: attendanceTable.status })
      .from(attendanceTable)
      .where(eq(attendanceTable.employeeId, emp.id));
    const existingByDate = new Map(existingRecords.map((r) => [r.date, r.status]));

    // Fetch approved leaves for this employee
    const approvedLeaves = await db
      .select()
      .from(leavesTable)
      .where(and(eq(leavesTable.employeeId, emp.id), eq(leavesTable.status, "Approved")));

    let currentDate = startDate;
    const batchInserts = [];
    const batchUpdates: { date: string; remarks: string }[] = [];

    while (formatDate(currentDate) <= yesterdayStr) {
      const dateStr = formatDate(currentDate);
      const existingStatus = existingByDate.get(dateStr);
      const isHolidayOrSunday = holidayDates.has(dateStr) || isSunday(currentDate);

      if (existingStatus) {
        if (existingStatus === "Absent" && isHolidayOrSunday) {
          batchUpdates.push({
            date: dateStr,
            remarks: holidayDates.has(dateStr) ? "Company holiday" : "Sunday",
          });
        }
      } else {
        const leave = approvedLeaves.find(
          (l) => dateStr >= l.fromDate && dateStr <= l.toDate
        );

        if (leave) {
          batchInserts.push({
            employeeId: emp.id,
            date: dateStr,
            status: "On Leave",
            remarks: `Approved Leave: ${leave.leaveType}`,
          });
        } else if (isHolidayOrSunday) {
          batchInserts.push({
            employeeId: emp.id,
            date: dateStr,
            status: "Present",
            remarks: holidayDates.has(dateStr) ? "Company holiday" : "Sunday",
          });
        } else {
          batchInserts.push({
            employeeId: emp.id,
            date: dateStr,
            status: "Absent",
            remarks: "System auto-marked: Unmarked attendance",
          });
        }
      }

      currentDate = addDays(currentDate, 1);
    }

    // Today should be marked present if it is a holiday or Sunday and no attendance exists yet
    if (!existingByDate.has(todayStr) && (holidayDates.has(todayStr) || isSunday(today))) {
      const leave = approvedLeaves.find(
        (l) => todayStr >= l.fromDate && todayStr <= l.toDate
      );

      if (leave) {
        batchInserts.push({
          employeeId: emp.id,
          date: todayStr,
          status: "On Leave",
          remarks: `Approved Leave: ${leave.leaveType}`,
        });
      } else {
        batchInserts.push({
          employeeId: emp.id,
          date: todayStr,
          status: "Present",
          remarks: holidayDates.has(todayStr)
            ? "Company holiday"
            : "Sunday",
        });
      }
    }

    if (batchInserts.length > 0) {
      await db.insert(attendanceTable).values(batchInserts).onConflictDoNothing();
    }

    for (const update of batchUpdates) {
      await db
        .update(attendanceTable)
        .set({ status: "Present", remarks: update.remarks })
        .where(and(eq(attendanceTable.employeeId, emp.id), eq(attendanceTable.date, update.date)));
    }
  }
}
