import { eq, sql } from "drizzle-orm";
import { db } from "./index";
import { departmentsTable, employeesTable, usersTable } from "./schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
const employeeRoles: Record<string, string> = {
  HR: "HR Admin", MANAGER: "Manager", TEAM_LEADER: "Team Leader",
  EMPLOYEE: "Desk Employee", INTERN: "Intern",
};

/** The caller's transaction makes account creation and profile linking atomic. */
export async function ensureEmployeeProfile(tx: Transaction, userId: number, options: {
  employeeRole?: string; departmentId?: number | null; phone?: string;
} = {}) {
  const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).for("update");
  if (!user || !employeeRoles[user.role]) return null;
  if (user.employeeId) {
    const [employee] = await tx.select().from(employeesTable).where(eq(employeesTable.id, user.employeeId));
    if (employee) return employee;
  }

  const email = user.email.trim().toLowerCase();
  const matches = await tx.select().from(employeesTable)
    .where(sql`lower(trim(${employeesTable.email})) = ${email}`).for("update");
  if (matches.length > 1) throw new Error("Multiple employee profiles match this email. Resolve the duplicate profiles first.");
  let employee = matches[0];
  if (employee) {
    const [owner] = await tx.select({ id: usersTable.id }).from(usersTable)
      .where(eq(usersTable.employeeId, employee.id));
    if (owner && owner.id !== user.id) throw new Error("This employee profile is already linked to another user.");
  } else {
    const [firstName, ...rest] = user.name.trim().split(/\s+/);
    const role = options.employeeRole ?? employeeRoles[user.role]!;
    const prefixes: Record<string, string> = {
      "HR Admin": "HR", Manager: "MGR", "Team Leader": "TL",
      "Desk Employee": "DSK", "Business Executive": "BEX", Intern: "INT",
    };
    const [department] = options.departmentId
      ? await tx.select().from(departmentsTable).where(eq(departmentsTable.id, options.departmentId))
      : [];
    const deptPrefix = department?.name.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "GEN";
    const prefix = `${prefixes[role] ?? "EMP"}-${deptPrefix}-`;
    const existing = await tx.select({ code: employeesTable.employeeId }).from(employeesTable)
      .where(sql`${employeesTable.employeeId} LIKE ${prefix + "%"}`);
    const codes = new Set(existing.map((row) => row.code));
    let sequence = 1;
    while (!employee) {
      const employeeId = `${prefix}${String(sequence++).padStart(4, "0")}`;
      if (codes.has(employeeId)) continue;
      [employee] = await tx.insert(employeesTable).values({
      employeeId, firstName: firstName || user.name, lastName: rest.join(" "), email,
      phone: options.phone?.trim() ?? "", role,
      status: user.isActive ? "active" : "inactive",
      joiningDate: user.createdAt.toISOString().slice(0, 10),
      departmentId: options.departmentId ?? null,
      }).onConflictDoNothing({ target: employeesTable.employeeId }).returning();
    }
  }
  await tx.update(usersTable).set({ employeeId: employee!.id }).where(eq(usersTable.id, user.id));
  return employee!;
}

/** Repair legacy accounts without replacing existing HR profile data. */
export async function repairEmployeeProfiles() {
  const users = await db.select({ id: usersTable.id }).from(usersTable)
    .leftJoin(employeesTable, eq(usersTable.employeeId, employeesTable.id))
    .where(sql`${usersTable.role} IN ('HR', 'MANAGER', 'TEAM_LEADER', 'EMPLOYEE', 'INTERN') AND ${employeesTable.id} IS NULL`);
  for (const user of users) {
    await db.transaction((tx) => ensureEmployeeProfile(tx, user.id));
  }
  return users.length;
}
