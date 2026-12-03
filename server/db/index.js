import pg from "pg";
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ...(process.env.VERCEL
    ? { max: 1, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 }
    : {}),
});
pool.on("error", (error) =>
  console.error("Idle database connection closed:", error.message),
);
export const query = (sql, values) => pool.query(sql, values);
export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
