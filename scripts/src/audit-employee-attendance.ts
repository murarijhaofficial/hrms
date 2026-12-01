import { config } from "dotenv";
import pg from "pg";
config({ path: ".env", quiet: true });
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  const users = await client.query(`SELECT u.role, count(*)::int AS users,
    count(*) FILTER (WHERE e.id IS NULL)::int AS missing_profiles
    FROM users u LEFT JOIN employees e ON e.id=u.employee_id GROUP BY u.role`);
  const columns = await client.query(`SELECT table_name,column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name IN ('attendance','attendance_settings','office_locations')
    ORDER BY table_name,ordinal_position`);
  console.log(JSON.stringify({ users: users.rows, columns: columns.rows }, null, 2));
} finally {
  await client.end();
}
