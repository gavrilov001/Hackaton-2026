import { ORPCError } from '@orpc/server'
import { and, asc, count, desc, eq, getTableColumns } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  attemptAnswers,
  courses,
  lessons,
  questionCriteria,
  questions,
  testAttempts,
  testStatuses,
  tests,
} from '#/db/schema'
import {
  adminProcedure,
  isAdmin,
  publicProcedure,
  userProcedure,
} from '#/orpc/base'
import { courseBrief, visibleCourse } from './courses'
import { byId, found, id } from './shared'

type User = { id: string; role?: string | null } | null

/** A test the user may see: published ones, or any for admins. */
export async function visibleTest(testId: number, user: User) {
  const [row] = await db
    .select({ test: tests, courseStatus: courses.status })
    .from(tests)
    .innerJoin(courses, eq(courses.id, tests.courseId))
    .where(eq(tests.id, testId))
  const visible =
    row &&
    (isAdmin(user) ||
      (row.test.status === 'published' && row.courseStatus === 'published'))
  return found(visible ? row.test : undefined, 'Test')
}

/** Questions of a test. Model answers and guidance are only for admins. */
export async function testQuestions(testId: number, staff: boolean) {
  const [rows, criteria] = await Promise.all([
    db
      .select()
      .from(questions)
      .where(eq(questions.testId, testId))
      .orderBy(asc(questions.position), asc(questions.id)),
    db
      .select(getTableColumns(questionCriteria))
      .from(questionCriteria)
      .innerJoin(questions, eq(questions.id, questionCriteria.questionId))
      .where(eq(questions.testId, testId))
      .orderBy(asc(questionCriteria.position)),
  ])
  return rows.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    minWords: q.minWords,
    maxWords: q.maxWords,
    points: q.points,
    modelAnswer: staff ? q.modelAnswer : null,
    gradingGuide: staff ? q.gradingGuide : null,
    criteria: criteria.filter((c) => c.questionId === q.id),
  }))
}

const fields = {
  title: z.string().min(1),
  description: z.string(),
  passingScore: z.number().int().min(0).max(100),
  timeLimitMinutes: z.number().int().min(1).nullable(),
}

const questionInput = z.object({
  prompt: z.string().min(1),
  modelAnswer: z.string().nullable().default(null),
  gradingGuide: z.string().nullable().default(null),
  minWords: z.number().int().min(1).nullable().default(null),
  maxWords: z.number().int().min(1).nullable().default(null),
  // the question is worth the sum of its criteria
  criteria: z
    .array(
      z.object({
        name: z.string().min(1),
        description: z.string().default(''),
        maxPoints: z.number().int().min(1),
      }),
    )
    .min(1),
})

/** Changing a question would change the meaning of answers already given. */
async function checkUnanswered(questionId: number) {
  const [row] = await db
    .select({ n: count() })
    .from(attemptAnswers)
    .where(eq(attemptAnswers.questionId, questionId))
  if (row.n) {
    throw new ORPCError('CONFLICT', {
      message: 'Прашањето веќе е одговорено и не може да се менува',
    })
  }
}

export const testRoutes = {
  list: publicProcedure
    .route({
      method: 'GET',
      path: '/courses/{courseId}/tests',
      tags: ['tests'],
    })
    .input(z.object({ courseId: id }))
    .handler(async ({ input, context }) => {
      const [, rows] = await Promise.all([
        visibleCourse(input.courseId, context.user),
        db
          .select()
          .from(tests)
          .where(
            and(
              eq(tests.courseId, input.courseId),
              isAdmin(context.user) ? undefined : eq(tests.status, 'published'),
            ),
          )
          .orderBy(asc(tests.id)),
      ])
      return rows
    }),
  get: publicProcedure
    .route({ method: 'GET', path: '/tests/{id}', tags: ['tests'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      const test = await visibleTest(input.id, context.user)
      const [asked, attempts, course] = await Promise.all([
        testQuestions(test.id, isAdmin(context.user)),
        context.user
          ? db
              .select()
              .from(testAttempts)
              .where(
                and(
                  eq(testAttempts.testId, test.id),
                  eq(testAttempts.userId, context.user.id),
                ),
              )
              .orderBy(desc(testAttempts.startedAt))
          : [],
        courseBrief(test.courseId),
      ])
      return {
        ...test,
        course,
        questionCount: asked.length,
        maxScore: asked.reduce((sum, q) => sum + q.points, 0),
        // learners see the questions only once they start
        questions: isAdmin(context.user) ? asked : [],
        attempts,
      }
    }),
  create: adminProcedure
    .route({ method: 'POST', path: '/tests', tags: ['tests'] })
    .input(
      z.object({
        courseId: id,
        lessonId: id.nullable().default(null),
        title: fields.title,
        description: fields.description.default(''),
        passingScore: fields.passingScore.default(60),
        timeLimitMinutes: fields.timeLimitMinutes.default(null),
      }),
    )
    .handler(async ({ input }) => {
      if (input.lessonId) {
        const [lesson] = await db
          .select()
          .from(lessons)
          .where(eq(lessons.id, input.lessonId))
        if (found(lesson, 'Lesson').courseId !== input.courseId) {
          throw new ORPCError('BAD_REQUEST', {
            message: 'Лекцијата припаѓа на друг курс',
          })
        }
      }
      const [row] = await db.insert(tests).values(input).returning()
      return row
    }),
  update: adminProcedure
    .route({ method: 'PATCH', path: '/tests/{id}', tags: ['tests'] })
    .input(
      byId.extend({
        ...z.object(fields).partial().shape,
        status: z.enum(testStatuses).optional(),
      }),
    )
    .handler(async ({ input: { id: testId, ...changes } }) => {
      if (changes.status === 'published') {
        if (!(await testQuestions(testId, true)).length) {
          throw new ORPCError('CONFLICT', {
            message: 'Додај прашање пред да го објавиш',
          })
        }
      }
      const [row] = await db
        .update(tests)
        .set(changes)
        .where(eq(tests.id, testId))
        .returning()
      return found(row, 'Test')
    }),
  delete: adminProcedure
    .route({ method: 'DELETE', path: '/tests/{id}', tags: ['tests'] })
    .input(byId)
    .handler(async ({ input }) => {
      const [row] = await db
        .delete(tests)
        .where(eq(tests.id, input.id))
        .returning({ id: tests.id })
      return found(row, 'Test')
    }),
  addQuestion: adminProcedure
    .route({
      method: 'POST',
      path: '/tests/{testId}/questions',
      tags: ['tests'],
    })
    .input(questionInput.extend({ testId: id }))
    .handler(async ({ input: { criteria, ...input }, context }) => {
      await visibleTest(input.testId, context.user)
      const existing = await testQuestions(input.testId, true)
      return db.transaction(async (tx) => {
        const [question] = await tx
          .insert(questions)
          .values({
            ...input,
            points: criteria.reduce((sum, c) => sum + c.maxPoints, 0),
            position: existing.length,
          })
          .returning()
        await tx.insert(questionCriteria).values(
          criteria.map((c, position) => ({
            ...c,
            questionId: question.id,
            position,
          })),
        )
        return { id: question.id }
      })
    }),
  deleteQuestion: adminProcedure
    .route({ method: 'DELETE', path: '/questions/{id}', tags: ['tests'] })
    .input(byId)
    .handler(async ({ input }) => {
      await checkUnanswered(input.id)
      const [row] = await db
        .delete(questions)
        .where(eq(questions.id, input.id))
        .returning({ id: questions.id })
      return found(row, 'Question')
    }),
  /** The user's own attempts, newest first. */
  myAttempts: userProcedure
    .route({ method: 'GET', path: '/me/attempts', tags: ['me'] })
    .handler(({ context }) =>
      db
        .select({ attempt: testAttempts, test: tests })
        .from(testAttempts)
        .innerJoin(tests, eq(tests.id, testAttempts.testId))
        .where(eq(testAttempts.userId, context.user.id))
        .orderBy(desc(testAttempts.startedAt)),
    ),
}
