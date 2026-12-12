import { attachDatabasePool } from '@vercel/functions'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import * as schema from './schema.ts'

function createPool() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // opening a connection to Neon takes over a second, so keep them around.
    // On Vercel they are released quickly, before the function is suspended.
    idleTimeoutMillis: process.env.VERCEL ? 5_000 : 10 * 60_000,
    keepAlive: true,
  })
  pool.on('error', console.error) // the server closed an idle connection
  attachDatabasePool(pool)
  return pool
}

// one pool, also across hot reloads in development
const pool: Pool = ((globalThis as any).__pool ??= createPool())

export const db = drizzle(pool, { schema })
