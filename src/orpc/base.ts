import { ORPCError, os } from '@orpc/server'
import { auth } from '#/lib/auth'

/** Turns database constraint errors into answers the caller can act on. */
const databaseErrors = os
  .$context<{ headers?: Headers }>()
  .middleware(async ({ next }) => {
    try {
      return await next()
    } catch (error) {
      const code = (error as { cause?: { code?: string } }).cause?.code
      if (code === '23505') {
        throw new ORPCError('CONFLICT', { message: 'Веќе постои' })
      }
      if (code === '23503') {
        throw new ORPCError('CONFLICT', {
          message: 'Поврзана ставка недостасува или сè уште се користи',
        })
      }
      throw error
    }
  })

/** Anyone. `context.user` is set when signed in. */
export const publicProcedure = os
  .$context<{ headers?: Headers }>()
  .use(databaseErrors)
  .use(async ({ context, next }) => {
    const session = context.headers
      ? await auth.api.getSession({ headers: context.headers })
      : null
    return next({ context: { user: session?.user ?? null } })
  })

export const userProcedure = publicProcedure.use(({ context, next }) => {
  if (!context.user) {
    throw new ORPCError('UNAUTHORIZED', { message: 'Прво најави се' })
  }
  return next({ context: { user: context.user } })
})

export const adminProcedure = userProcedure.use(({ context, next }) => {
  if (context.user.role !== 'admin') {
    throw new ORPCError('FORBIDDEN', { message: 'Само за администратори' })
  }
  return next()
})

export const isAdmin = (user: { role?: string | null } | null) =>
  user?.role === 'admin'
