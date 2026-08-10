import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, usersTable, employeesTable, pool } from "@workspace/db";
import { protect, authorize, signToken, type UserRole, USER_ROLES } from "../middlewares/auth.js";
import { generateUserId, ROLE_PREFIX } from "../lib/employee-id.js";
import { z } from "zod";

const router: IRouter = Router();

// ── POST /api/auth/register ───────────────────────────────────────────────────
// Restricted to SUPER_ADMIN and ADMIN only.
// For public-facing registration, use POST /api/users instead.
router.post("/auth/register", protect, authorize("SUPER_ADMIN", "ADMIN"), async (req, res): Promise<void> => {
  try {
    const { name, email, password, role = "EMPLOYEE" } = req.body;

    // Validate required fields (same check as hrms-backend)
    if (!name || !email || !password) {
      res.status(400).json({ message: "All fields are required" });
      return;
    }

    // Validate role
    if (!USER_ROLES.includes(role as UserRole)) {
      res.status(400).json({ message: `Invalid role. Must be one of: ${USER_ROLES.join(", ")}` });
      return;
    }

    // Check existing user
    const existing = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase()));

    if (existing.length > 0) {
      res.status(400).json({ message: "User already exists" });
      return;
    }

    // Hash password (10 rounds matching hrms-backend)
    const hashedPassword = await bcrypt.hash(password, 10);

    // Insert with retry using ON CONFLICT DO NOTHING to avoid exceptions
    let user: any = null;
    const maxAttempts = 10;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const userId = await generateUserId(role as UserRole);
      console.info(`[POST /auth/register] attempting insert with userId=${userId} (attempt ${attempt})`);
      const insertResult = await pool.query<{
        id: number; user_id: string; name: string; email: string; role: string; is_active: boolean; created_at: Date;
      }>(
        `INSERT INTO users (user_id, name, email, password, role, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         ON CONFLICT (user_id) DO NOTHING
         RETURNING id, user_id, name, email, role, is_active, created_at`,
        [userId, name, email.toLowerCase(), hashedPassword, role]
      );
      if (insertResult.rows.length > 0) {
        user = insertResult.rows[0];
        break;
      }
      await new Promise((r) => setTimeout(r, Math.min(100 * attempt, 1000)));
    }
    if (!user) {
      // Final fallback: generate a more unique user id using prefix + timestamp + random
      const prefix = ROLE_PREFIX[role as UserRole] ?? "EMP";
      const fallbackUserId = `${prefix}${Date.now().toString().slice(-5)}${Math.floor(Math.random() * 9000 + 1000)}`;
      try {
        const [u] = await db
          .insert(usersTable)
          .values({
            userId: fallbackUserId,
            name,
            email: email.toLowerCase(),
            password: hashedPassword,
            role: role as UserRole,
            isActive: true,
          })
          .returning({
            id: usersTable.id,
            userId: usersTable.userId,
            name: usersTable.name,
            email: usersTable.email,
            role: usersTable.role,
          });
        user = u;
      } catch (fallbackErr) {
        console.error("Failed fallback insert for user_id", { fallbackUserId, err: fallbackErr });
        throw fallbackErr;
      }
    }

    res.status(201).json({
      message: "User registered successfully",
      user: {
        id: user.id,
        userId: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err: unknown) {
    // If unique violation on user id shows up here it's likely a race; surface a retryable message
    if ((err as any)?.code === "23505" && String((err as any)?.constraint ?? "").includes("user_id")) {
      console.warn("user_id unique violation during auth.register", { err });
      res.status(500).json({ message: "Could not allocate a unique user ID right now. Please retry the operation." });
      return;
    }
    res.status(500).json({ message: "Server Error", error: (err as Error).message });
  }
});

// ── POST /api/auth/login ──────────────────────────────────────────────────────
// Matches hrms-backend: POST /api/auth/login
router.post("/auth/login", async (req, res): Promise<void> => {
  // Debug production issues (405 usually indicates wrong URL/method hitting a different handler)
  console.log("[auth] login hit", { method: req.method, originalUrl: req.originalUrl });
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ message: "Email and password are required" });
      return;
    }

    // Fetch user + linked employee info
    const rows = await db
      .select({
        id: usersTable.id,
        userId: usersTable.userId,
        name: usersTable.name,
        email: usersTable.email,
        password: usersTable.password,
        role: usersTable.role,
        isActive: usersTable.isActive,
        employeeId: usersTable.employeeId,
        // Employee details if linked
        employeeFirstName: employeesTable.firstName,
        employeeLastName: employeesTable.lastName,
        profilePhoto: employeesTable.profilePhoto,
      })
      .from(usersTable)
      .leftJoin(employeesTable, eq(usersTable.employeeId, employeesTable.id))
      .where(eq(usersTable.email, email.toLowerCase()));

    const user = rows[0];

    if (!user) {
      res.status(400).json({ message: "Invalid Email" });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ message: "Account deactivated. Contact HR." });
      return;
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      res.status(400).json({ message: "Invalid Password" });
      return;
    }

    // Update last login
    await db
      .update(usersTable)
      .set({ lastLoginAt: new Date() })
      .where(eq(usersTable.id, user.id));

    // Sign token — carries id + role (same as hrms-backend)
    const token = signToken({
      id: user.id,
      userId: user.userId,
      employeeId: user.employeeId,
      email: user.email,
      role: user.role as UserRole,
      name: user.name,
    });

    res.json({
      message: "Login Successful",
      token,
      user: {
        id: user.id,
        userId: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        employeeId: user.employeeId,
        firstName: user.employeeFirstName,
        lastName: user.employeeLastName,
        profilePhoto: user.profilePhoto,
      },
    });
  } catch (err: unknown) {
    res.status(500).json({ message: "Server Error", error: (err as Error).message });
  }
});

// ── PUT /api/auth/change-password ─────────────────────────────────────────────
// Requires the user to be logged in — verifies old password before setting new one
router.put("/auth/change-password", protect, async (req, res): Promise<void> => {
  try {
    const { oldPassword, newPassword } = req.body;

    // Get the email from the JWT token (not from body — prevents acting on other accounts)
    const rows = await db
      .select({ id: usersTable.id, password: usersTable.password, email: usersTable.email })
      .from(usersTable)
      .where(eq(usersTable.id, req.user!.userId));

    const user = rows[0];
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    const match = await bcrypt.compare(oldPassword, user.password);
    if (!match) {
      res.status(400).json({ message: "Current password is incorrect" });
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ message: "New password must be at least 6 characters" });
      return;
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await db
      .update(usersTable)
      .set({ password: hashed, updatedAt: new Date() })
      .where(eq(usersTable.id, user.id));

    res.json({ message: "Password changed successfully" });
  } catch (err: unknown) {
    res.status(500).json({ message: (err as Error).message });
  }
});

// ── PUT /api/auth/reset-password/:userId ──────────────────────────────────────
// Matches hrms-backend: PUT /api/auth/reset-password/:userId
// Protected: only SUPER_ADMIN, ADMIN, HR can reset others' passwords
router.put(
  "/auth/reset-password/:userId",
  protect,
  authorize("SUPER_ADMIN", "ADMIN", "HR"),
  async (req, res): Promise<void> => {
    try {
      const userIdParam = Array.isArray(req.params["userId"]) ? req.params["userId"][0] : req.params["userId"];
      const id = parseInt(userIdParam ?? "", 10);
      const { newPassword } = req.body;

      if (isNaN(id)) {
        res.status(400).json({ message: "Invalid user ID" });
        return;
      }

      const rows = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.id, id));

      if (!rows.length) {
        res.status(404).json({ message: "User not found" });
        return;
      }

      const hashed = await bcrypt.hash(newPassword, 10);
      await db
        .update(usersTable)
        .set({ password: hashed, updatedAt: new Date() })
        .where(eq(usersTable.id, id));

      res.json({ message: "Password reset successfully" });
    } catch (err: unknown) {
      res.status(500).json({ message: (err as Error).message });
    }
  }
);

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
// Get current logged-in user's profile
router.get("/auth/me", protect, async (req, res): Promise<void> => {
  try {
    const rows = await db
      .select({
        id: usersTable.id,
        userId: usersTable.userId,
        name: usersTable.name,
        email: usersTable.email,
        role: usersTable.role,
        isActive: usersTable.isActive,
        employeeId: usersTable.employeeId,
        lastLoginAt: usersTable.lastLoginAt,
        firstName: employeesTable.firstName,
        lastName: employeesTable.lastName,
        profilePhoto: employeesTable.profilePhoto,
        departmentId: employeesTable.departmentId,
      })
      .from(usersTable)
      .leftJoin(employeesTable, eq(usersTable.employeeId, employeesTable.id))
      .where(eq(usersTable.id, req.user!.userId));

    const user = rows[0];
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    res.json({
      id: user.id,
      userId: user.userId,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      employeeId: user.employeeId,
      firstName: user.firstName,
      lastName: user.lastName,
      profilePhoto: user.profilePhoto,
      departmentId: user.departmentId,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    });
  } catch (err: unknown) {
    res.status(500).json({ message: (err as Error).message });
  }
});

// ── POST /api/auth/logout ─────────────────────────────────────────────────────
router.post("/auth/logout", protect, (_req, res): void => {
  // JWT is stateless — client deletes the token
  res.json({ message: "Logged out successfully" });
});

export default router;
