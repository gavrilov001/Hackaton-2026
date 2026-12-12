import { and, count, eq } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  courseLists,
  courses,
  enrollments,
  lessonProgress,
  lessons,
  listFollows,
} from '#/db/schema'
import { userProcedure } from '#/orpc/base'
import { visibleCourse } from './courses'
import { found, id } from './shared'

const byCourse = z.object({ courseId: id })

async function progress(userId: string, courseId: number) {
  const [[total], done] = await Promise.all([
    db
      .select({ n: count() })
      .from(lessons)
      .where(eq(lessons.courseId, courseId)),
    db
      .select({ lessonId: lessonProgress.lessonId })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessons.id, lessonProgress.lessonId))
      .where(
        and(eq(lessonProgress.userId, userId), eq(lessons.courseId, courseId)),
      ),
  ])
  return { total: total.n, completedLessonIds: done.map((d) => d.lessonId) }
}

const enrollment = (userId: string, courseId: number) =>
  and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))

/** Marks a lesson done or not done, and the course when all lessons are. */
async function setLesson(userId: string, lessonId: number, done: boolean) {
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, lessonId))
  const { courseId } = found(lesson, 'Lesson')
  if (done) {
    await Promise.all([
      db.insert(enrollments).values({ userId, courseId }).onConflictDoNothing(),
      db
        .insert(lessonProgress)
        .values({ userId, lessonId })
        .onConflictDoNothing(),
    ])
  } else {
    await db
      .delete(lessonProgress)
      .where(
        and(
          eq(lessonProgress.userId, userId),
          eq(lessonProgress.lessonId, lessonId),
        ),
      )
  }
  const state = await progress(userId, courseId)
  await db
    .update(enrollments)
    .set({
      completedAt:
        state.completedLessonIds.length === state.total ? new Date() : null,
    })
    .where(enrollment(userId, courseId))
  return state
}

export const meRoutes = {
  profile: userProcedure
    .route({ method: 'GET', path: '/me', tags: ['me'] })
    .handler(({ context }) => ({
      id: context.user.id,
      name: context.user.name,
      email: context.user.email,
      role: context.user.role,
      isGuest: !!context.user.isAnonymous,
    })),
  lists: userProcedure
    .route({ method: 'GET', path: '/me/lists', tags: ['me'] })
    .handler(async ({ context }) => {
      const rows = await db
        .select({ list: courseLists })
        .from(listFollows)
        .innerJoin(courseLists, eq(courseLists.id, listFollows.listId))
        .where(eq(listFollows.userId, context.user.id))
      // a list that was made private again disappears for its followers
      return rows
        .map((r) => r.list)
        .filter((l) => l.isPublic || l.ownerId === context.user.id)
    }),
  courses: userProcedure
    .route({ method: 'GET', path: '/me/courses', tags: ['me'] })
    .handler(({ context }) =>
      db
        .select({
          course: courses,
          startedAt: enrollments.startedAt,
          completedAt: enrollments.completedAt,
        })
        .from(enrollments)
        .innerJoin(courses, eq(courses.id, enrollments.courseId))
        .where(eq(enrollments.userId, context.user.id)),
    ),
  progress: userProcedure
    .route({ method: 'GET', path: '/me/courses/{courseId}', tags: ['me'] })
    .input(byCourse)
    .handler(({ input, context }) => progress(context.user.id, input.courseId)),
  enroll: userProcedure
    .route({ method: 'PUT', path: '/me/courses/{courseId}', tags: ['me'] })
    .input(byCourse)
    .handler(async ({ input, context }) => {
      await visibleCourse(input.courseId, context.user)
      await db
        .insert(enrollments)
        .values({ courseId: input.courseId, userId: context.user.id })
        .onConflictDoNothing()
      return { courseId: input.courseId, enrolled: true }
    }),
  unenroll: userProcedure
    .route({ method: 'DELETE', path: '/me/courses/{courseId}', tags: ['me'] })
    .input(byCourse)
    .handler(async ({ input, context }) => {
      await db
        .delete(enrollments)
        .where(enrollment(context.user.id, input.courseId))
      return { courseId: input.courseId, enrolled: false }
    }),
  completeLesson: userProcedure
    .route({ method: 'PUT', path: '/me/lessons/{lessonId}', tags: ['me'] })
    .input(z.object({ lessonId: id }))
    .handler(({ input, context }) =>
      setLesson(context.user.id, input.lessonId, true),
    ),
  uncompleteLesson: userProcedure
    .route({ method: 'DELETE', path: '/me/lessons/{lessonId}', tags: ['me'] })
    .input(z.object({ lessonId: id }))
    .handler(({ input, context }) =>
      setLesson(context.user.id, input.lessonId, false),
    ),
}
