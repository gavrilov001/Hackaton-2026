import { ORPCError } from '@orpc/server'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  courseListItems,
  courseLists,
  courses,
  listFollows,
  subjects,
} from '#/db/schema'
import { isAdmin, publicProcedure, userProcedure } from '#/orpc/base'
import { byId, found, id, uniqueSlug } from './shared'

type User = { id: string; role?: string | null } | null

// official lists (no owner) belong to admins
const canEdit = (list: { ownerId: string | null }, user: User) =>
  isAdmin(user) || (!!user && list.ownerId === user.id)

async function findList(listId: number, user: User) {
  const [list] = await db
    .select()
    .from(courseLists)
    .where(eq(courseLists.id, listId))
  return found(
    list && (list.isPublic || canEdit(list, user)) ? list : undefined,
    'List',
  )
}

async function editableList(listId: number, user: User) {
  const list = await findList(listId, user)
  if (!canEdit(list, user)) {
    throw new ORPCError('FORBIDDEN', { message: 'Оваа листа не е твоја' })
  }
  return list
}

function checkPublic(
  isPublic: boolean | undefined,
  user: { isAnonymous?: boolean | null },
) {
  if (isPublic && user.isAnonymous) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Гостите не можат да објавуваат јавни листи',
    })
  }
}

export const listRoutes = {
  list: publicProcedure
    .route({ method: 'GET', path: '/lists', tags: ['lists'] })
    .handler(({ context }) =>
      db
        .select()
        .from(courseLists)
        .where(
          isAdmin(context.user)
            ? undefined
            : or(
                eq(courseLists.isPublic, true),
                context.user
                  ? eq(courseLists.ownerId, context.user.id)
                  : isNull(courseLists.id),
              ),
        )
        .orderBy(asc(courseLists.title)),
    ),
  get: publicProcedure
    .route({ method: 'GET', path: '/lists/{id}', tags: ['lists'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      const list = await findList(input.id, context.user)
      const items = await db
        .select({ course: courses, subjectName: subjects.name })
        .from(courseListItems)
        .innerJoin(courses, eq(courses.id, courseListItems.courseId))
        .innerJoin(subjects, eq(subjects.id, courses.subjectId))
        .where(
          and(
            eq(courseListItems.listId, list.id),
            isAdmin(context.user) ? undefined : eq(courses.status, 'published'),
          ),
        )
        .orderBy(asc(courseListItems.position))
      return {
        ...list,
        courses: items.map((i) => ({
          ...i.course,
          subjectName: i.subjectName,
        })),
      }
    }),
  create: userProcedure
    .route({ method: 'POST', path: '/lists', tags: ['lists'] })
    .input(
      z.object({
        title: z.string().min(1),
        description: z.string().default(''),
        isPublic: z.boolean().default(false),
        official: z.boolean().default(false),
      }),
    )
    .handler(async ({ input: { official, ...input }, context }) => {
      if (official && !isAdmin(context.user)) {
        throw new ORPCError('FORBIDDEN', { message: 'Само за администратори' })
      }
      checkPublic(input.isPublic, context.user)
      const [row] = await db
        .insert(courseLists)
        .values({
          ...input,
          slug: uniqueSlug(input.title),
          ownerId: official ? null : context.user.id,
        })
        .returning()
      return row
    }),
  update: userProcedure
    .route({ method: 'PATCH', path: '/lists/{id}', tags: ['lists'] })
    .input(
      byId.extend({
        title: z.string().min(1).optional(),
        description: z.string().optional(),
        isPublic: z.boolean().optional(),
      }),
    )
    .handler(async ({ input: { id: listId, ...changes }, context }) => {
      await editableList(listId, context.user)
      checkPublic(changes.isPublic, context.user)
      const [row] = await db
        .update(courseLists)
        .set(changes)
        .where(eq(courseLists.id, listId))
        .returning()
      return row
    }),
  /** Replaces the courses of a list; the array order is the list order. */
  setCourses: userProcedure
    .route({ method: 'PUT', path: '/lists/{id}/courses', tags: ['lists'] })
    .input(byId.extend({ courseIds: z.array(id) }))
    .handler(async ({ input, context }) => {
      await editableList(input.id, context.user)
      await db.transaction(async (tx) => {
        await tx
          .delete(courseListItems)
          .where(eq(courseListItems.listId, input.id))
        if (input.courseIds.length) {
          await tx.insert(courseListItems).values(
            input.courseIds.map((courseId, position) => ({
              listId: input.id,
              courseId,
              position,
            })),
          )
        }
      })
      return { id: input.id, courses: input.courseIds.length }
    }),
  delete: userProcedure
    .route({ method: 'DELETE', path: '/lists/{id}', tags: ['lists'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      await editableList(input.id, context.user)
      await db.delete(courseLists).where(eq(courseLists.id, input.id))
      return { id: input.id }
    }),
  follow: userProcedure
    .route({ method: 'PUT', path: '/lists/{id}/follow', tags: ['lists'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      await findList(input.id, context.user)
      await db
        .insert(listFollows)
        .values({ listId: input.id, userId: context.user.id })
        .onConflictDoNothing()
      return { id: input.id, following: true }
    }),
  unfollow: userProcedure
    .route({ method: 'DELETE', path: '/lists/{id}/follow', tags: ['lists'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      await db
        .delete(listFollows)
        .where(
          and(
            eq(listFollows.listId, input.id),
            eq(listFollows.userId, context.user.id),
          ),
        )
      return { id: input.id, following: false }
    }),
}
