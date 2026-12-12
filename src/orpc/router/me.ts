import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
} from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  courseLists,
  courses,
  enrollments,
  lessonProgress,
  lessons,
  listFollows,
  subjects,
  testAttempts,
  tests,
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

/** Everything the learner started, newest first, with the next step in each. */
async function overview(userId: string) {
  const [enrolled, completed, attempts] = await Promise.all([
    db
      .select({ courseId: enrollments.courseId, at: enrollments.startedAt })
      .from(enrollments)
      .where(eq(enrollments.userId, userId)),
    db
      .select({
        lessonId: lessonProgress.lessonId,
        courseId: lessons.courseId,
        at: lessonProgress.completedAt,
      })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessons.id, lessonProgress.lessonId))
      .where(eq(lessonProgress.userId, userId)),
    db
      .select({
        id: testAttempts.id,
        status: testAttempts.status,
        score: testAttempts.score,
        maxScore: testAttempts.maxScore,
        passed: testAttempts.passed,
        at: testAttempts.startedAt,
        testId: tests.id,
        testTitle: tests.title,
        lessonId: tests.lessonId,
        courseId: tests.courseId,
      })
      .from(testAttempts)
      .innerJoin(tests, eq(tests.id, testAttempts.testId))
      .where(eq(testAttempts.userId, userId))
      .orderBy(desc(testAttempts.startedAt)),
  ])
  const ids = [
    ...new Set([...enrolled, ...completed, ...attempts].map((r) => r.courseId)),
  ]
  if (!ids.length) return { courses: [], openAttempts: [], results: [] }

  const [courseRows, lessonRows] = await Promise.all([
    db
      .select({ ...getTableColumns(courses), subjectName: subjects.name })
      .from(courses)
      .innerJoin(subjects, eq(subjects.id, courses.subjectId))
      .where(inArray(courses.id, ids)),
    db
      .select({
        id: lessons.id,
        courseId: lessons.courseId,
        title: lessons.title,
      })
      .from(lessons)
      .where(inArray(lessons.courseId, ids))
      .orderBy(asc(lessons.position), asc(lessons.id)),
  ])
  const done = new Set(completed.map((c) => c.lessonId))
  const last = (courseId: number) =>
    Math.max(
      0,
      ...[...enrolled, ...completed, ...attempts]
        .filter((r) => r.courseId === courseId)
        .map((r) => r.at.getTime()),
    )
  const byCourse = new Map(courseRows.map((c) => [c.id, c]))
  const withCourse = <T extends { courseId: number }>(rows: T[]) =>
    rows
      .filter((r) => byCourse.has(r.courseId))
      .map((r) => ({ ...r, course: byCourse.get(r.courseId)! }))

  return {
    courses: courseRows
      .map((course) => {
        const own = lessonRows.filter((l) => l.courseId === course.id)
        const next = own.find((l) => !done.has(l.id))
        return {
          course,
          total: own.length,
          done: own.filter((l) => done.has(l.id)).length,
          nextLesson: next
            ? {
                id: next.id,
                title: next.title,
                number: own.indexOf(next) + 1,
              }
            : null,
          lastActivity: last(course.id),
        }
      })
      .sort((a, b) => b.lastActivity - a.lastActivity),
    openAttempts: withCourse(
      attempts.filter((a) => a.status === 'in_progress'),
    ),
    results: withCourse(attempts.filter((a) => a.status !== 'in_progress')),
  }
}

export const meRoutes = {
  overview: userProcedure
    .route({ method: 'GET', path: '/me/overview', tags: ['me'] })
    .handler(({ context }) => overview(context.user.id)),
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
