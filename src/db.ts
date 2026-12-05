import pg from 'pg';

export type Db = pg.Pool;
export type DbClient = pg.PoolClient;

/** Pool of up to 40 connections: a burst of 30 simultaneous purchases (R07) waits on the event lock, each holding one. */
export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({ connectionString: databaseUrl, max: 40 });
}

/**
 * Runs `fn` inside a transaction on a dedicated client.
 * COMMIT on success, ROLLBACK on error (error is rethrown).
 */
export async function withTx<T>(db: pg.Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors; original error is more useful
    }
    throw err;
  } finally {
    client.release();
  }
}
