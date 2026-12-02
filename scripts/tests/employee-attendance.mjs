// Run from the workspace: node scripts/node_modules/tsx/dist/cli.mjs scripts/tests/employee-attendance.mjs
// All fixture writes are rolled back; no real employee attendance is submitted.
import assert from "node:assert/strict";
import { config } from "dotenv";
config({ path: ".env", quiet: true });
// Tests must not change shared caches or keep a Redis socket alive.
process.env.REDIS_URL = "";
const { db, pool, employeesTable, usersTable, attendanceTable, attendanceSettingsTable, ensureEmployeeProfile } = await import("../../lib/db/src/index.ts");
const { eq } = await import("drizzle-orm");
const { default: router } = await import("../../artifacts/api-server/src/routes/attendance.ts");
const { attendanceDate, effectiveCheckout, deskClosingTime } = await import("../../artifacts/api-server/src/lib/attendance-time.ts");
const { closeDeskAttendance } = await import("../../artifacts/api-server/src/lib/desk-attendance.ts");
const rollback = new Error("TEST_ROLLBACK");
let checks = 0;
try {
  await db.transaction(async (tx) => {
    // Exercise the actual endpoint handlers against this rollback-only transaction.
    const originals = {};
    for (const method of ["select", "insert", "update", "execute"]) {
      originals[method] = db[method];
      db[method] = tx[method].bind(tx);
    }
    try {
      const suffix = `${Date.now()}`;
      const [user] = await tx.insert(usersTable).values({
        userId: `TEST-${suffix}`, name: "Attendance Test", email: `test-${suffix}@example.invalid`,
        password: "unused-test-account", role: "EMPLOYEE",
      }).returning();
      const employee = await ensureEmployeeProfile(tx, user.id);
      assert.ok(employee?.id); checks++;
      assert.equal((await ensureEmployeeProfile(tx, user.id)).id, employee.id); checks++;
      const [linked] = await tx.select().from(usersTable).where(eq(usersTable.id, user.id));
      assert.equal(linked.employeeId, employee.id); checks++;
      // Avoid depending on the organization's geofence configuration in this fixture.
      await tx.update(employeesTable).set({ role: "Business Executive" }).where(eq(employeesTable.id, employee.id));
      const today = attendanceDate();
      await tx.insert(attendanceTable).values({ employeeId: employee.id, date: today, status: "Present", remarks: "Sunday" });
      async function call(path, body) {
        const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods.post);
        const response = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
        await layer.route.stack.at(-1).handle({ body, user: { userId: user.id, employeeId: employee.id, role: "EMPLOYEE" } }, response);
        return response;
      }
      const end = { employeeId: employee.id, eodVisits: 0, eodKm: 0, eodLeads: 0, eodOrders: 0, eodCollection: 0, checkOutLat: 20, checkOutLng: 70, distanceKm: 0 };
      assert.equal((await call("/attendance/day-end", end)).statusCode, 409); checks++;
      const start = { employeeId: employee.id, lat: 20, lng: 70, selfieUrl: "data:image/png;base64,dGVzdA==" };
      assert.equal((await call("/attendance/day-start", { ...start, employeeId: employee.id + 1 })).statusCode, 403); checks++;
      const started = await call("/attendance/day-start", start);
      assert.equal(started.statusCode, 201, JSON.stringify(started.body)); checks++;
      assert.ok(started.body.checkInTime); checks++;
      assert.equal((await call("/attendance/day-start", start)).statusCode, 409); checks++;
      const ended = await call("/attendance/day-end", end);
      assert.equal(ended.statusCode, 200, JSON.stringify(ended.body)); checks++;
      assert.equal(ended.body.checkOutLat, 20); checks++;
      assert.equal(ended.body.eodSubmitted, true); checks++;
      assert.equal((await call("/attendance/day-end", end)).statusCode, 409); checks++;
      const rows = await tx.select().from(attendanceTable).where(eq(attendanceTable.employeeId, employee.id));
      assert.equal(rows.length, 1); checks++;
      assert.equal(attendanceDate(new Date("2026-12-01T20:00:00Z")), "2026-12-02"); checks++;
      const early = new Date(`${today}T17:00:00+05:30`);
      const late = new Date(`${today}T19:00:00+05:30`);
      assert.equal(effectiveCheckout("Desk Employee", today, early).getTime(), early.getTime()); checks++;
      assert.equal(effectiveCheckout("Desk Employee", today, late).getTime(), deskClosingTime(today).getTime()); checks++;
      assert.equal(effectiveCheckout("Business Executive", today, late).getTime(), late.getTime()); checks++;
      await tx.update(employeesTable).set({ role: "Desk Employee" }).where(eq(employeesTable.id, employee.id));
      await tx.update(attendanceTable).set({
        checkInTime: new Date(`${today}T09:30:00+05:30`), checkOutTime: null,
        workingHours: null, eodSubmitted: false,
      }).where(eq(attendanceTable.employeeId, employee.id));
      await closeDeskAttendance(new Date(`${today}T18:29:59+05:30`));
      let [auto] = await tx.select().from(attendanceTable).where(eq(attendanceTable.employeeId, employee.id));
      assert.equal(auto.checkOutTime, null); checks++;
      await closeDeskAttendance(new Date(`${today}T18:30:00+05:30`));
      [auto] = await tx.select().from(attendanceTable).where(eq(attendanceTable.employeeId, employee.id));
      assert.equal(auto.checkOutTime.toISOString(), deskClosingTime(today).toISOString()); checks++;
      assert.equal(auto.workingHours, 9); checks++;
      assert.equal(auto.eodSubmitted, false); checks++;
      const report = await call("/attendance/day-end", end);
      assert.equal(report.statusCode, 200); checks++;
      assert.equal(report.body.checkOutTime, deskClosingTime(today).toISOString()); checks++;
      await tx.update(attendanceTable).set({ checkOutTime: early }).where(eq(attendanceTable.employeeId, employee.id));
      await closeDeskAttendance(late);
      [auto] = await tx.select().from(attendanceTable).where(eq(attendanceTable.employeeId, employee.id));
      assert.equal(auto.checkOutTime.toISOString(), early.toISOString()); checks++;

    } finally {
      Object.assign(db, originals);
    }
    throw rollback;
  });
} catch (error) {
  if (error !== rollback) throw error;
  console.log(`${checks} employee/attendance regression checks passed; fixture changes rolled back.`);
} finally {
  await pool.end();
}
