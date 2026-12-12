import { asc, eq } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import { categories, subjects } from '#/db/schema'
import { adminProcedure, publicProcedure } from '#/orpc/base'
import { byId, found, id, slugify } from './shared'

const name = z.string().min(1)

export const subjectRoutes = {
  list: publicProcedure
    .route({ method: 'GET', path: '/subjects', tags: ['subjects'] })
    .handler(() => db.select().from(subjects).orderBy(asc(subjects.name))),
  create: adminProcedure
    .route({ method: 'POST', path: '/subjects', tags: ['subjects'] })
    .input(z.object({ name }))
    .handler(async ({ input }) => {
      const [row] = await db
        .insert(subjects)
        .values({ name: input.name, slug: slugify(input.name) })
        .returning()
      return row
    }),
  update: adminProcedure
    .route({ method: 'PATCH', path: '/subjects/{id}', tags: ['subjects'] })
    .input(byId.extend({ name }))
    .handler(async ({ input }) => {
      const [row] = await db
        .update(subjects)
        .set({ name: input.name, slug: slugify(input.name) })
        .where(eq(subjects.id, input.id))
        .returning()
      return found(row, 'Subject')
    }),
  delete: adminProcedure
    .route({ method: 'DELETE', path: '/subjects/{id}', tags: ['subjects'] })
    .input(byId)
    .handler(async ({ input }) => {
      const [row] = await db
        .delete(subjects)
        .where(eq(subjects.id, input.id))
        .returning({ id: subjects.id })
      return found(row, 'Subject')
    }),
}

export const categoryRoutes = {
  list: publicProcedure
    .route({ method: 'GET', path: '/categories', tags: ['categories'] })
    .handler(() => db.select().from(categories).orderBy(asc(categories.name))),
  create: adminProcedure
    .route({ method: 'POST', path: '/categories', tags: ['categories'] })
    .input(z.object({ name, parentId: id.nullable().default(null) }))
    .handler(async ({ input }) => {
      const [row] = await db
        .insert(categories)
        .values({ ...input, slug: slugify(input.name) })
        .returning()
      return row
    }),
  update: adminProcedure
    .route({ method: 'PATCH', path: '/categories/{id}', tags: ['categories'] })
    .input(byId.extend({ name }))
    .handler(async ({ input }) => {
      const [row] = await db
        .update(categories)
        .set({ name: input.name, slug: slugify(input.name) })
        .where(eq(categories.id, input.id))
        .returning()
      return found(row, 'Category')
    }),
  delete: adminProcedure
    .route({ method: 'DELETE', path: '/categories/{id}', tags: ['categories'] })
    .input(byId)
    .handler(async ({ input }) => {
      const [row] = await db
        .delete(categories)
        .where(eq(categories.id, input.id))
        .returning({ id: categories.id })
      return found(row, 'Category')
    }),
}
