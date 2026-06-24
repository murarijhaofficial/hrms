import pg from "pg";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const r = await pool.query("SELECT id, name, email, role, employee_id as \"employeeId\" FROM users");
  console.log("Users:");
  console.log(r.rows);
} catch(err) {
  console.error("Query failed:", err);
} finally {
  await pool.end();
}
