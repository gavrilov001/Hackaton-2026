import { ORPCError } from '@orpc/server'
import { asc, eq, max } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  courseSources,
  lessonSources,
  lessons,
  modules,
  sourceTypes,
} from '#/db/schema'
import { adminProcedure, publicProcedure } from '#/orpc/base'
import { visibleCourse } from './courses'
import { byId, found, id } from './shared'

const title = z.string().min(1)
const position = z.number().int().min(0)

async function findLesson(lessonId: number) {
  const [row] = await db.select().from(lessons).where(eq(lessons.id, lessonId))
  return found(row, 'Lesson')
}

async function checkModule(courseId: number, moduleId?: number | null) {
  if (!moduleId) return
  const [row] = await db.select().from(modules).where(eq(modules.id, moduleId))
  if (found(row, 'Module').courseId !== courseId) {
    throw new ORPCError('BAD_REQUEST', {
      message: 'Модулот припаѓа на друг курс',
    })
  }
}

export const moduleRoutes = {
  create: adminProcedure
    .route({ method: 'POST', path: '/modules', tags: ['modules'] })
    .input(z.object({ courseId: id, title, position: position.default(0) }))
    .handler(async ({ input }) => {
      const [row] = await db.insert(modules).values(input).returning()
      return row
    }),
  update: adminProcedure
    .route({ method: 'PATCH', path: '/modules/{id}', tags: ['modules'] })
    .input(
      byId.extend({ title: title.optional(), position: position.optional() }),
    )
    .handler(async ({ input: { id: moduleId, ...changes } }) => {
      const [row] = await db
        .update(modules)
        .set(changes)
        .where(eq(modules.id, moduleId))
        .returning()
      return found(row, 'Module')
    }),
  delete: adminProcedure
    .route({ method: 'DELETE', path: '/modules/{id}', tags: ['modules'] })
    .input(byId)
    .handler(async ({ input }) => {
      const [row] = await db
        .delete(modules)
        .where(eq(modules.id, input.id))
        .returning({ id: modules.id })
      return found(row, 'Module')
    }),
}

export const lessonRoutes = {
  get: publicProcedure
    .route({ method: 'GET', path: '/lessons/{id}', tags: ['lessons'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      const lesson = await findLesson(input.id)
      const [, sources] = await Promise.all([
        visibleCourse(lesson.courseId, context.user),
        db
          .select({
            id: lessonSources.id,
            title: courseSources.title,
            type: courseSources.type,
            pageStart: lessonSources.pageStart,
            pageEnd: lessonSources.pageEnd,
          })
          .from(lessonSources)
          .innerJoin(
            courseSources,
            eq(courseSources.id, lessonSources.courseSourceId),
          )
          .where(eq(lessonSources.lessonId, lesson.id)),
      ])
      return { ...lesson, sources }
    }),
  create: adminProcedure
    .route({ method: 'POST', path: '/lessons', tags: ['lessons'] })
    .input(
      z.object({
        courseId: id,
        moduleId: id.nullable().default(null),
        title,
        content: z.string().default(''),
        position: position.optional(),
      }),
    )
    .handler(async ({ input }) => {
      await checkModule(input.courseId, input.moduleId)
      const [last] = await db
        .select({ position: max(lessons.position) })
        .from(lessons)
        .where(eq(lessons.courseId, input.courseId))
      const [row] = await db
        .insert(lessons)
        .values({
          ...input,
          position: input.position ?? (last.position ?? -1) + 1,
        })
        .returning()
      return row
    }),
  update: adminProcedure
    .route({ method: 'PATCH', path: '/lessons/{id}', tags: ['lessons'] })
    .input(
      byId.extend({
        moduleId: id.nullable().optional(),
        title: title.optional(),
        content: z.string().optional(),
        position: position.optional(),
      }),
    )
    .handler(async ({ input: { id: lessonId, ...changes } }) => {
      const lesson = await findLesson(lessonId)
      await checkModule(lesson.courseId, changes.moduleId)
      const [row] = await db
        .update(lessons)
        .set(changes)
        .where(eq(lessons.id, lessonId))
        .returning()
      return row
    }),
  delete: adminProcedure
    .route({ method: 'DELETE', path: '/lessons/{id}', tags: ['lessons'] })
    .input(byId)
    .handler(async ({ input }) => {
      const [row] = await db
        .delete(lessons)
        .where(eq(lessons.id, input.id))
        .returning({ id: lessons.id })
      return found(row, 'Lesson')
    }),
}

export const sourceRoutes = {
  list: adminProcedure
    .route({
      method: 'GET',
      path: '/courses/{courseId}/sources',
      tags: ['sources'],
    })
    .input(z.object({ courseId: id }))
    .handler(({ input }) =>
      db
        .select()
        .from(courseSources)
        .where(eq(courseSources.courseId, input.courseId))
        .orderBy(asc(courseSources.id)),
    ),
  add: adminProcedure
    .route({ method: 'POST', path: '/sources', tags: ['sources'] })
    .input(
      z.object({
        courseId: id,
        type: z.enum(sourceTypes),
        title,
        documentId: id.nullable().default(null),
        url: z.url().nullable().default(null),
        text: z.string().nullable().default(null),
      }),
    )
    .handler(async ({ input }) => {
      const value = {
        document: input.documentId,
        url: input.url,
        text: input.text,
      }[input.type]
      if (!value) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'Пополни ја содржината на изворот',
        })
      }
      const [row] = await db.insert(courseSources).values(input).returning()
      return row
    }),
  delete: adminProcedure
    .route({ method: 'DELETE', path: '/sources/{id}', tags: ['sources'] })
    .input(byId)
    .handler(async ({ input }) => {
      const [row] = await db
        .delete(courseSources)
        .where(eq(courseSources.id, input.id))
        .returning({ id: courseSources.id })
      return found(row, 'Source')
    }),
  cite: adminProcedure
    .route({
      method: 'POST',
      path: '/lessons/{lessonId}/sources',
      tags: ['sources'],
    })
    .input(
      z.object({
        lessonId: id,
        courseSourceId: id,
        sectionId: id.nullable().default(null),
        pageStart: id.nullable().default(null),
        pageEnd: id.nullable().default(null),
      }),
    )
    .handler(async ({ input }) => {
      const lesson = await findLesson(input.lessonId)
      const [source] = await db
        .select()
        .from(courseSources)
        .where(eq(courseSources.id, input.courseSourceId))
      if (found(source, 'Source').courseId !== lesson.courseId) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'Изворот припаѓа на друг курс',
        })
      }
      const [row] = await db.insert(lessonSources).values(input).returning()
      return row
    }),
}
