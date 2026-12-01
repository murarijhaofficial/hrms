import { Router, type IRouter } from "express";
import { eq, and, sql } from "drizzle-orm";
import {
  db,
  employeesTable,
  departmentsTable,
  designationsTable,
  usersTable,
  attendanceTable,
  locationTracksTable,
  salaryStructuresTable,
  payrollTable,
  leavesTable,
  leaveBalancesTable,
  expensesTable,
  visitsTable,
  notificationsTable,
} from "@workspace/db";
import {
  ListEmployeesQueryParams,
  CreateEmployeeBody,
  GetEmployeeParams,
  UpdateEmployeeParams,
  UpdateEmployeeBody,
  DeleteEmployeeParams,
} from "@workspace/api-zod";
import { protect, authorize, ownerOrAuthorize } from "../middlewares/auth.js";
import { generateEmployeeId } from "../lib/employee-id.js";
import { uploadToGoogleDrive } from "../lib/google-drive.js";

const router: IRouter = Router();

// ── GET /employees ────────────────────────────────────────────────────────────
router.get(
  "/employees",
  protect,
  authorize("SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER", "EMPLOYEE", "INTERN"),
  async (req, res): Promise<void> => {
    const query = ListEmployeesQueryParams.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: query.error.message });
      return;
    }
    const { departmentId, designationId, status, search } = query.data;

    const employees = await db
      .select({
        id: employeesTable.id,
        employeeId: employeesTable.employeeId,
        firstName: employeesTable.firstName,
        lastName: employeesTable.lastName,
        email: employeesTable.email,
        phone: employeesTable.phone,
        role: employeesTable.role,
        status: employeesTable.status,
        joiningDate: employeesTable.joiningDate,
        departmentId: employeesTable.departmentId,
        departmentName: departmentsTable.name,
        designationId: employeesTable.designationId,
        designationName: designationsTable.name,
        managerId: employeesTable.managerId,
        dateOfBirth: employeesTable.dateOfBirth,
        anniversaryDate: employeesTable.anniversaryDate,
        address: employeesTable.address,
        profilePhoto: employeesTable.profilePhoto,
        createdAt: employeesTable.createdAt,
        bankAccount: employeesTable.bankAccount,
        ifscCode: employeesTable.ifscCode,
        bankName: employeesTable.bankName,
        panNumber: employeesTable.panNumber,
        aadharNumber: employeesTable.aadharNumber,
        emergencyContact: employeesTable.emergencyContact,
        pfNumber: employeesTable.pfNumber,
        esiNumber: employeesTable.esiNumber,
        fatherName: employeesTable.fatherName,
        motherName: employeesTable.motherName,
        spouseName: employeesTable.spouseName,
        maritalStatus: employeesTable.maritalStatus,
        numberOfChildren: employeesTable.numberOfChildren,
        childrenDetails: employeesTable.childrenDetails,
        incentives: employeesTable.incentives,
        targetAssign: employeesTable.targetAssign,
        targetAchieved: employeesTable.targetAchieved,
        netTakeHomeSalary: employeesTable.netTakeHomeSalary,
        branch: employeesTable.branch,
      })
      .from(employeesTable)
      .leftJoin(departmentsTable, eq(employeesTable.departmentId, departmentsTable.id))
      .leftJoin(designationsTable, eq(employeesTable.designationId, designationsTable.id))
      .where(
        and(
          departmentId != null ? eq(employeesTable.departmentId, departmentId) : undefined,
          designationId != null ? eq(employeesTable.designationId, designationId) : undefined,
          status != null ? eq(employeesTable.status, status) : undefined,
          search != null
            ? sql`(${employeesTable.firstName} || ' ' || ${employeesTable.lastName}) ILIKE ${"%" + search + "%"} OR ${employeesTable.email} ILIKE ${"%" + search + "%"} OR ${employeesTable.employeeId} ILIKE ${"%" + search + "%"}`
            : undefined
        )
      );

    // Resolve manager names in a separate query
    const managerIds = [...new Set(employees.map((e) => e.managerId).filter((id): id is number => id != null))];
    const managerMap = new Map<number, string>();
    if (managerIds.length > 0) {
      const managers = await db
        .select({ id: employeesTable.id, firstName: employeesTable.firstName, lastName: employeesTable.lastName })
        .from(employeesTable)
        .where(sql`${employeesTable.id} = ANY(${sql`ARRAY[${sql.join(managerIds.map((id) => sql`${id}`), sql`, `)}]::int[]`})`);
      for (const m of managers) {
        managerMap.set(m.id, `${m.firstName} ${m.lastName}`);
      }
    }

    const userRole = req.user!.role;
    const canSeeSensitive = ["SUPER_ADMIN", "ADMIN", "HR"].includes(userRole);

    const result = employees.map((e) => ({
      ...e,
      managerName: e.managerId ? (managerMap.get(e.managerId) ?? null) : null,
      createdAt: e.createdAt.toISOString(),
      bankAccount: canSeeSensitive ? e.bankAccount : undefined,
      ifscCode: canSeeSensitive ? e.ifscCode : undefined,
      bankName: canSeeSensitive ? e.bankName : undefined,
      panNumber: canSeeSensitive ? e.panNumber : undefined,
      aadharNumber: canSeeSensitive ? e.aadharNumber : undefined,
      emergencyContact: canSeeSensitive ? e.emergencyContact : undefined,
      pfNumber: canSeeSensitive ? e.pfNumber : undefined,
      esiNumber: canSeeSensitive ? e.esiNumber : undefined,
      fatherName: e.fatherName ?? undefined,
      motherName: e.motherName ?? undefined,
      spouseName: e.spouseName ?? undefined,
      maritalStatus: e.maritalStatus ?? undefined,
      numberOfChildren: e.numberOfChildren ?? undefined,
      childrenDetails: e.childrenDetails ?? undefined,
      incentives: e.incentives ?? undefined,
      targetAssign: (e as any).targetAssign ?? undefined,
      targetAchieved: e.targetAchieved ?? undefined,
      netTakeHomeSalary: e.netTakeHomeSalary ?? undefined,
    }));

    res.json(result);
  }
);

// ── POST /employees ───────────────────────────────────────────────────────────
router.post(
  "/employees",
  protect,
  authorize("SUPER_ADMIN", "ADMIN", "HR"),
  async (req, res): Promise<void> => {
    const parsed = CreateEmployeeBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    let profilePhotoUrl = parsed.data.profilePhoto;
    if (profilePhotoUrl && profilePhotoUrl.startsWith("data:")) {
      const fileName = `profile_${parsed.data.firstName}_${parsed.data.lastName}_${Date.now()}.png`;
      const uploadedUrl = await uploadToGoogleDrive(profilePhotoUrl, "profile", fileName);
      if (uploadedUrl) {
        profilePhotoUrl = uploadedUrl;
      }
    }

    let deptName: string | null = null;
    if (parsed.data.departmentId) {
      const [dept] = await db
        .select({ name: departmentsTable.name })
        .from(departmentsTable)
        .where(eq(departmentsTable.id, parsed.data.departmentId));
      deptName = dept?.name ?? null;
    }

    const employeeId = await generateEmployeeId(parsed.data.role ?? "Desk Employee", deptName);

    const insertData = {
      ...parsed.data,
      employeeId,
      profilePhoto: profilePhotoUrl,
      pfNumber: parsed.data.pfNumber ?? null,
      esiNumber: parsed.data.esiNumber ?? null,
      fatherName: parsed.data.fatherName ?? null,
      motherName: parsed.data.motherName ?? null,
      spouseName: parsed.data.spouseName ?? null,
      maritalStatus: parsed.data.maritalStatus ?? null,
      numberOfChildren: parsed.data.numberOfChildren ?? 0,
      childrenDetails: parsed.data.childrenDetails ?? null,
      incentives: parsed.data.incentives ?? 0,
      dateOfBirth: parsed.data.dateOfBirth ?? null,
      anniversaryDate: parsed.data.anniversaryDate ?? null,
      targetAssign: (parsed.data as any).targetAssign ?? 0,
      targetAchieved: parsed.data.targetAchieved ?? 0,
      netTakeHomeSalary: parsed.data.netTakeHomeSalary ?? 0,
    };

    // targetAssign needs explicit typed column reference so Drizzle maps to target_assign column
    const { targetAssign: insertTargetAssign, ...restInsertData } = insertData as any;
    const emailLower = parsed.data.email.trim().toLowerCase();
    const emp = await db.transaction(async (tx) => {
      const [createdEmployee] = await tx
        .insert(employeesTable)
        .values({ ...restInsertData, targetAssign: insertTargetAssign ?? 0 })
        .returning();

      const [existingUser] = await tx
        .select({ id: usersTable.id, employeeId: usersTable.employeeId })
        .from(usersTable)
        .where(sql`LOWER(${usersTable.email}) = ${emailLower}`);

      if (existingUser && !existingUser.employeeId) {
        await tx
          .update(usersTable)
          .set({ employeeId: createdEmployee.id })
          .where(eq(usersTable.id, existingUser.id));
      }

      return createdEmployee;
    });

    res.status(201).json({
      ...emp,
      departmentName: null,
      designationName: null,
      managerName: null,
      createdAt: emp.createdAt.toISOString(),
    });
  }
);

// ── GET /employees/:id ────────────────────────────────────────────────────────
router.get(
  "/employees/:id",
  protect,
  ownerOrAuthorize("SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER", "EMPLOYEE", "INTERN"),
  async (req, res): Promise<void> => {
    const params = GetEmployeeParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const [emp] = await db
      .select({
        id: employeesTable.id,
        employeeId: employeesTable.employeeId,
        firstName: employeesTable.firstName,
        lastName: employeesTable.lastName,
        email: employeesTable.email,
        phone: employeesTable.phone,
        role: employeesTable.role,
        status: employeesTable.status,
        joiningDate: employeesTable.joiningDate,
        departmentId: employeesTable.departmentId,
        departmentName: departmentsTable.name,
        designationId: employeesTable.designationId,
        designationName: designationsTable.name,
        managerId: employeesTable.managerId,
        bankAccount: employeesTable.bankAccount,
        ifscCode: employeesTable.ifscCode,
        bankName: employeesTable.bankName,
        panNumber: employeesTable.panNumber,
        aadharNumber: employeesTable.aadharNumber,
        address: employeesTable.address,
        emergencyContact: employeesTable.emergencyContact,
        profilePhoto: employeesTable.profilePhoto,
        dateOfBirth: employeesTable.dateOfBirth,
        anniversaryDate: employeesTable.anniversaryDate,
        pfNumber: employeesTable.pfNumber,
        esiNumber: employeesTable.esiNumber,
        fatherName: employeesTable.fatherName,
        motherName: employeesTable.motherName,
        spouseName: employeesTable.spouseName,
        maritalStatus: employeesTable.maritalStatus,
        numberOfChildren: employeesTable.numberOfChildren,
        childrenDetails: employeesTable.childrenDetails,
        incentives: employeesTable.incentives,
        targetAssign: employeesTable.targetAssign,
        targetAchieved: employeesTable.targetAchieved,
        netTakeHomeSalary: employeesTable.netTakeHomeSalary,
        branch: employeesTable.branch,
        createdAt: employeesTable.createdAt,
      })
      .from(employeesTable)
      .leftJoin(departmentsTable, eq(employeesTable.departmentId, departmentsTable.id))
      .leftJoin(designationsTable, eq(employeesTable.designationId, designationsTable.id))
      .where(eq(employeesTable.id, params.data.id));

    if (!emp) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    // Resolve manager name
    let managerName: string | null = null;
    if (emp.managerId) {
      const [mgr] = await db
        .select({ firstName: employeesTable.firstName, lastName: employeesTable.lastName })
        .from(employeesTable)
        .where(eq(employeesTable.id, emp.managerId));
      if (mgr) managerName = `${mgr.firstName} ${mgr.lastName}`;
    }

    const userRole = req.user!.role;
    const canSeeSensitive =
      ["SUPER_ADMIN", "ADMIN", "HR"].includes(userRole) ||
      req.user!.employeeId === emp.id;

    res.json({
      ...emp,
      managerName,
      createdAt: emp.createdAt.toISOString(),
      bankAccount: canSeeSensitive ? emp.bankAccount : undefined,
      ifscCode: canSeeSensitive ? emp.ifscCode : undefined,
      bankName: canSeeSensitive ? emp.bankName : undefined,
      panNumber: canSeeSensitive ? emp.panNumber : undefined,
      aadharNumber: canSeeSensitive ? emp.aadharNumber : undefined,
      emergencyContact: canSeeSensitive ? emp.emergencyContact : undefined,
      pfNumber: canSeeSensitive ? emp.pfNumber : undefined,
      esiNumber: canSeeSensitive ? emp.esiNumber : undefined,
      fatherName: emp.fatherName ?? undefined,
      motherName: emp.motherName ?? undefined,
      spouseName: emp.spouseName ?? undefined,
      maritalStatus: emp.maritalStatus ?? undefined,
      numberOfChildren: emp.numberOfChildren ?? undefined,
      childrenDetails: emp.childrenDetails ?? undefined,
      incentives: emp.incentives ?? undefined,
      targetAssign: (emp as any).targetAssign ?? undefined,
      targetAchieved: emp.targetAchieved ?? undefined,
      netTakeHomeSalary: emp.netTakeHomeSalary ?? undefined,
    });
  }
);

// ── PATCH /employees/:id ──────────────────────────────────────────────────────
router.patch(
  "/employees/:id",
  protect,
  ownerOrAuthorize("SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER", "EMPLOYEE", "INTERN"),
  async (req, res): Promise<void> => {
    const params = UpdateEmployeeParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateEmployeeBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const userRole = req.user!.role;
    const isAdmin = ["SUPER_ADMIN", "ADMIN", "HR"].includes(userRole);

    // Fields that only admins/HR can change
    const adminOnlyFields = ["role", "status", "employeeId", "departmentId", "designationId", "managerId"];

    const updateData: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v === undefined) continue;
      if (!isAdmin && adminOnlyFields.includes(k)) {
        // Employees can't change admin-only fields
        continue;
      }
      updateData[k] = v;
    }

    // Extract fields that need explicit Drizzle column mapping (camelCase → snake_case)
    // targetAssign must be set via the typed column ref, not the raw string key
    const extraUpdates: Partial<typeof employeesTable.$inferInsert> = {};
    if (updateData.targetAssign !== undefined) {
      extraUpdates.targetAssign = updateData.targetAssign as number;
      delete updateData.targetAssign;
    }

    if (updateData.profilePhoto && typeof updateData.profilePhoto === "string" && updateData.profilePhoto.startsWith("data:")) {
      const [currEmp] = await db
        .select({ firstName: employeesTable.firstName, lastName: employeesTable.lastName })
        .from(employeesTable)
        .where(eq(employeesTable.id, params.data.id));
      const fName = currEmp?.firstName ?? "employee";
      const lName = currEmp?.lastName ?? params.data.id.toString();
      const fileName = `profile_${fName}_${lName}_${Date.now()}.png`;
      const uploadedUrl = await uploadToGoogleDrive(updateData.profilePhoto, "profile", fileName);
      if (uploadedUrl) {
        updateData.profilePhoto = uploadedUrl;
      }
    }

    if (Object.keys(updateData).length === 0) {
      res.status(400).json({ error: "No updatable fields provided" });
      return;
    }

    const [emp] = await db
      .update(employeesTable)
      .set({ ...updateData, ...extraUpdates })
      .where(eq(employeesTable.id, params.data.id))
      .returning();

    if (!emp) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    // ── Sync employee status → user is_active ────────────────────────────────
    // When admin sets employee to inactive/active, the linked user login
    // account must be deactivated/activated too so they can't log in.
    if (updateData.status !== undefined) {
      const newIsActive = String(updateData.status).toLowerCase() === "active";
      await db
        .update(usersTable)
        .set({ isActive: newIsActive })
        .where(eq(usersTable.employeeId, params.data.id));
    }

    // Resolve manager name
    let managerName: string | null = null;
    if (emp.managerId) {
      const [mgr] = await db
        .select({ firstName: employeesTable.firstName, lastName: employeesTable.lastName })
        .from(employeesTable)
        .where(eq(employeesTable.id, emp.managerId));
      if (mgr) managerName = `${mgr.firstName} ${mgr.lastName}`;
    }

    res.json({
      ...emp,
      departmentName: null,
      designationName: null,
      managerName,
      createdAt: emp.createdAt.toISOString(),
    });
  }
);

// ── DELETE /employees/:id ─────────────────────────────────────────────────────
router.delete(
  "/employees/:id",
  protect,
  authorize("SUPER_ADMIN"),
  async (req, res): Promise<void> => {
    const params = DeleteEmployeeParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    try {
      await db.transaction(async (tx) => {
        // 1. Set manager_id to null for any employee who reports to this employee
        await tx
          .update(employeesTable)
          .set({ managerId: null })
          .where(eq(employeesTable.managerId, params.data.id));

        // 2. Delete linked user account from usersTable
        await tx
          .delete(usersTable)
          .where(eq(usersTable.employeeId, params.data.id));

        // 3. Delete attendance records
        await tx
          .delete(attendanceTable)
          .where(eq(attendanceTable.employeeId, params.data.id));

        // 4. Delete location tracks
        await tx
          .delete(locationTracksTable)
          .where(eq(locationTracksTable.employeeId, params.data.id));

        // 5. Delete salary structures
        await tx
          .delete(salaryStructuresTable)
          .where(eq(salaryStructuresTable.employeeId, params.data.id));

        // 6. Delete payroll records
        await tx
          .delete(payrollTable)
          .where(eq(payrollTable.employeeId, params.data.id));

        // 7. Delete leave requests
        await tx
          .delete(leavesTable)
          .where(eq(leavesTable.employeeId, params.data.id));

        // 8. Delete leave balances
        await tx
          .delete(leaveBalancesTable)
          .where(eq(leaveBalancesTable.employeeId, params.data.id));

        // 9. Delete expenses
        await tx
          .delete(expensesTable)
          .where(eq(expensesTable.employeeId, params.data.id));

        // 10. Delete vendor visits
        await tx
          .delete(visitsTable)
          .where(eq(visitsTable.employeeId, params.data.id));

        // 11. Delete notifications
        await tx
          .delete(notificationsTable)
          .where(eq(notificationsTable.employeeId, params.data.id));

        // 12. Finally delete the employee record
        const [emp] = await tx
          .delete(employeesTable)
          .where(eq(employeesTable.id, params.data.id))
          .returning();

        if (!emp) {
          throw new Error("Employee not found");
        }
      });

      res.sendStatus(204);
    } catch (err: any) {
      if (err.message === "Employee not found") {
        res.status(404).json({ error: "Employee not found" });
      } else {
        res.status(500).json({ error: err.message || "Failed to delete employee and related details" });
      }
    }
  }
);

export default router;
