/**
 * Remove @allviewindia.com login/employee records and create the Super Admin.
 *
 * Run from the workspace root with SUPER_ADMIN_PASSWORD set:
 *   pnpm --filter @workspace/scripts seed
 */
import { config } from "dotenv";
import { resolve } from "path";
import { fileURLToPath } from "url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
config({ path: resolve(__dirname, "../../.env") });
if (!process.env.DATABASE_URL) {
  config({ path: resolve(__dirname, "../../../artifacts/api-server/.env") });
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Ensure the workspace .env exists.");
}

if (!process.env.SUPER_ADMIN_PASSWORD) {
  throw new Error("SUPER_ADMIN_PASSWORD must be set in the environment.");
}

import bcrypt from "bcryptjs";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const superAdmin = {
  userId: "SA1",
  name: "Super Admin",
  email: "admin@khushiideveloper.com",
  password: process.env.SUPER_ADMIN_PASSWORD,
  role: "SUPER_ADMIN",
};

const employeeDataTables = [
  "attendance",
  "location_tracks",
  "salary_structures",
  "payroll",
  "leaves",
  "leave_balances",
  "expenses",
  "visits",
  "notifications",
];

async function main() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const employeeResult = await client.query<{ id: number }>(
      "SELECT id FROM employees WHERE lower(email) LIKE $1",
      ["%@allviewindia.com"],
    );
    const employeeIds = employeeResult.rows.map(({ id }) => id);

    for (const table of employeeDataTables) {
      await client.query(
        `DELETE FROM ${table} WHERE employee_id = ANY($1::integer[])`,
        [employeeIds],
      );
    }

    await client.query(
      "UPDATE employees SET manager_id = NULL WHERE manager_id = ANY($1::integer[])",
      [employeeIds],
    );
    await client.query(
      "UPDATE departments SET head_id = NULL WHERE head_id = ANY($1::integer[])",
      [employeeIds],
    );
    await client.query(
      `UPDATE users SET employee_id = NULL
       WHERE employee_id = ANY($1::integer[])
         AND lower(email) NOT LIKE $2`,
      [employeeIds, "%@allviewindia.com"],
    );

    const deletedUsers = await client.query(
      `DELETE FROM users
       WHERE lower(email) LIKE $1 OR employee_id = ANY($2::integer[])`,
      ["%@allviewindia.com", employeeIds],
    );
    const deletedEmployees = await client.query(
      "DELETE FROM employees WHERE id = ANY($1::integer[])",
      [employeeIds],
    );

    const passwordHash = await bcrypt.hash(superAdmin.password, 10);
    const adminResult = await client.query<{ id: number }>(
      `INSERT INTO users (user_id, name, email, password, role, is_active, employee_id)
       VALUES ($1, $2, $3, $4, $5, true, NULL)
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         password = EXCLUDED.password,
         role = EXCLUDED.role,
         is_active = true,
         employee_id = NULL,
         updated_at = now()
       RETURNING id`,
      [
        superAdmin.userId,
        superAdmin.name,
        superAdmin.email,
        passwordHash,
        superAdmin.role,
      ],
    );

    await client.query("COMMIT");
    console.log(`Removed ${deletedUsers.rowCount ?? 0} domain user(s).`);
    console.log(`Removed ${deletedEmployees.rowCount ?? 0} domain employee(s) and their linked records.`);
    console.log(`Super Admin ready: ${superAdmin.email} (user #${adminResult.rows[0].id}).`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Seed failed:", message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
