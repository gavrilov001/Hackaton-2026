import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { anonymous } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { db } from '#/db/index'
import * as schema from '#/db/auth-schema'

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  emailAndPassword: {
    enabled: true,
  },
  user: {
    additionalFields: {
      // not settable at sign-up; an admin is made directly in the database
      role: { type: 'string', defaultValue: 'user', input: false },
    },
  },
  // the session is read from a signed cookie instead of the database on every
  // request; a changed role or a revoked session takes up to 5 minutes
  session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
  plugins: [
    // one click gives a visitor a learner account of their own
    anonymous({ generateName: () => 'Гостин' }),
    tanstackStartCookies(), // must stay last
  ],
})
