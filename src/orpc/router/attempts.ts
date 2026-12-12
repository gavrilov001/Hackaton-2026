import { ORPCError } from '@orpc/server'
import { and, eq } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  answerScores,
  attemptAnswers,
  testAttempts,
  tests,
  questions,
} from '#/db/schema'
import { isAdmin, userProcedure } from '#/orpc/base'
import {
  MAX_TRIES,
  assess,
  finishAttempt,
  startGrading,
  studentText,
  turnsOf,
} from '#/server/grading'
import { llmPost } from '#/server/llm'
import { byId, found, id } from './shared'
import { courseBrief } from './courses'
import { testQuestions, visibleTest } from './tests'

const GRACE_MS = 60 * 1000 // for a slow connection when time runs out

type User = { id: string; role?: string | null }

async function findAttempt(attemptId: number, who: User) {
  const [row] = await db
    .select()
    .from(testAttempts)
    .where(eq(testAttempts.id, attemptId))
  return found(
    row && (row.userId === who.id || isAdmin(who)) ? row : undefined,
    'Attempt',
  )
}

const deadline = (startedAt: Date, minutes: number | null) =>
  minutes ? new Date(startedAt.getTime() + minutes * 60_000) : null

const text = z.string().max(5_000)

/** The user's own attempt, still open, with its test and time limit. */
async function openAttempt(attemptId: number, who: User) {
  const attempt = await findAttempt(attemptId, who)
  if (attempt.userId !== who.id) {
    throw new ORPCError('FORBIDDEN', { message: 'Овој обид не е твој' })
  }
  if (attempt.status !== 'in_progress') {
    throw new ORPCError('CONFLICT', { message: 'Веќе е предаден' })
  }
  const [test] = await db
    .select()
    .from(tests)
    .where(eq(tests.id, attempt.testId))
  const end = deadline(attempt.startedAt, test.timeLimitMinutes)
  const late = !!end && Date.now() > end.getTime() + GRACE_MS
  return { attempt, late }
}

const answersOf = (attemptId: number) =>
  db
    .select()
    .from(attemptAnswers)
    .where(eq(attemptAnswers.attemptId, attemptId))

/** The answer row of a question, created on the first message. */
async function answerFor(attemptId: number, questionId: number) {
  await db
    .insert(attemptAnswers)
    .values({ attemptId, questionId })
    .onConflictDoNothing()
  const rows = await answersOf(attemptId)
  return rows.find((a) => a.questionId === questionId)!
}

export const attemptRoutes = {
  /** Continues the open attempt, or begins a new one. */
  start: userProcedure
    .route({
      method: 'POST',
      path: '/tests/{testId}/attempts',
      tags: ['attempts'],
    })
    .input(z.object({ testId: id }))
    .handler(async ({ input, context }) => {
      const test = await visibleTest(input.testId, context.user)
      const [[open], asked] = await Promise.all([
        db
          .select()
          .from(testAttempts)
          .where(
            and(
              eq(testAttempts.testId, test.id),
              eq(testAttempts.userId, context.user.id),
              eq(testAttempts.status, 'in_progress'),
            ),
          ),
        testQuestions(test.id, false),
      ])
      if (open) return { id: open.id }
      if (!asked.length) {
        throw new ORPCError('CONFLICT', {
          message: 'Тестот нема прашања',
        })
      }
      const [row] = await db
        .insert(testAttempts)
        .values({
          testId: test.id,
          userId: context.user.id,
          maxScore: asked.reduce((sum, q) => sum + q.points, 0),
        })
        .returning({ id: testAttempts.id })
      return row
    }),
  get: userProcedure
    .route({ method: 'GET', path: '/attempts/{id}', tags: ['attempts'] })
    .input(byId)
    .handler(async ({ input, context }) => {
      const attempt = await findAttempt(input.id, context.user)
      // a restart may have interrupted grading
      if (attempt.status === 'submitted') startGrading(attempt.id)
      const [[test], asked, answers, scores] = await Promise.all([
        db.select().from(tests).where(eq(tests.id, attempt.testId)),
        testQuestions(attempt.testId, isAdmin(context.user)),
        db
          .select()
          .from(attemptAnswers)
          .where(eq(attemptAnswers.attemptId, attempt.id)),
        db
          .select({
            answerId: answerScores.answerId,
            criterionId: answerScores.criterionId,
            points: answerScores.points,
            comment: answerScores.comment,
          })
          .from(answerScores)
          .innerJoin(
            attemptAnswers,
            eq(attemptAnswers.id, answerScores.answerId),
          )
          .where(eq(attemptAnswers.attemptId, attempt.id)),
      ])
      return {
        ...attempt,
        test: {
          id: test.id,
          title: test.title,
          courseId: test.courseId,
          lessonId: test.lessonId,
        },
        course: await courseBrief(test.courseId),
        deadline: deadline(attempt.startedAt, test.timeLimitMinutes),
        questions: asked.map((question) => {
          const answer = answers.find((a) => a.questionId === question.id)
          const done = answer?.pointsAwarded != null
          return {
            ...question,
            turns: answer ? turnsOf(answer) : [],
            triesLeft: Math.max(
              0,
              MAX_TRIES -
                (answer ? turnsOf(answer) : []).filter(
                  (t) => t.role === 'student',
                ).length,
            ),
            result: done
              ? {
                  points: answer.pointsAwarded!,
                  feedback: answer.feedback,
                  criteria: scores.filter((s) => s.answerId === answer.id),
                }
              : null,
          }
        }),
      }
    }),
  /** One message of the conversation about a question. */
  reply: userProcedure
    .route({
      method: 'POST',
      path: '/attempts/{id}/reply',
      tags: ['attempts'],
    })
    .input(
      z.object({
        id,
        questionId: id,
        text: text.trim().min(1),
        spoken: z.boolean().default(false), // dictated, at least in part
      }),
    )
    .handler(async ({ input, context }) => {
      const { attempt, late } = await openAttempt(input.id, context.user)
      if (late) {
        throw new ORPCError('CONFLICT', { message: 'Времето истече' })
      }
      const [question] = await db
        .select()
        .from(questions)
        .where(
          and(
            eq(questions.id, input.questionId),
            eq(questions.testId, attempt.testId),
          ),
        )
      found(question, 'Question')
      const answer = await answerFor(attempt.id, question.id)
      if (answer.pointsAwarded !== null) {
        throw new ORPCError('CONFLICT', {
          message: 'Ова прашање е веќе оценето',
        })
      }
      // nothing is stored unless the model replies, so the text can be resent
      await assess(answer, question, [
        ...turnsOf(answer),
        { role: 'student', text: input.text, spoken: input.spoken },
      ]).catch((error) => {
        console.error(error)
        throw new ORPCError('BAD_GATEWAY', {
          message: 'Вештачката интелигенција не одговори. Испрати повторно.',
        })
      })

      const [asked, answers] = await Promise.all([
        testQuestions(attempt.testId, false),
        answersOf(attempt.id),
      ])
      const done = asked.every((q) =>
        answers.some((a) => a.questionId === q.id && a.pointsAwarded !== null),
      )
      if (done) await finishAttempt(attempt.id)
      return { done }
    }),
  /** Speech to text. The learner checks the text before sending it. */
  transcribe: userProcedure
    .route({
      method: 'POST',
      path: '/attempts/{id}/transcribe',
      tags: ['attempts'],
    })
    .input(
      z.object({
        id,
        questionId: id,
        audio: z.file().max(3 * 1024 * 1024),
      }),
    )
    .handler(async ({ input, context }) => {
      const { late } = await openAttempt(input.id, context.user)
      if (late) {
        throw new ORPCError('CONFLICT', { message: 'Времето истече' })
      }
      if (!input.audio.type.startsWith('audio/')) {
        throw new ORPCError('BAD_REQUEST', { message: 'Ова не е снимка' })
      }
      const form = new FormData()
      form.set('model', 'whisper')
      form.set('language', 'mk')
      form.set('file', input.audio, input.audio.name)
      const result = await llmPost<{ text: string }>(
        'audio/transcriptions',
        form,
      ).catch((error) => {
        console.error(error)
        throw new ORPCError('BAD_GATEWAY', {
          message: 'Говорот не можеше да се препознае. Обиди се повторно.',
        })
      })
      return { text: result.text.trim() }
    }),
  /** Ends the test now. Unsent text counts, unless the time is over. */
  submit: userProcedure
    .route({
      method: 'POST',
      path: '/attempts/{id}/submit',
      tags: ['attempts'],
    })
    .input(
      z.object({
        id,
        answers: z.array(z.object({ questionId: id, text })).default([]),
      }),
    )
    .handler(async ({ input, context }) => {
      const { attempt, late } = await openAttempt(input.id, context.user)
      const asked = await testQuestions(attempt.testId, false)
      for (const question of asked) {
        const answer = await answerFor(attempt.id, question.id)
        const unsent = input.answers
          .find((a) => a.questionId === question.id)
          ?.text.trim()
        if (late || !unsent || answer.pointsAwarded !== null) continue
        const turns = [
          ...turnsOf(answer),
          { role: 'student' as const, text: unsent },
        ]
        await db
          .update(attemptAnswers)
          .set({ turns, textAnswer: studentText(turns) })
          .where(eq(attemptAnswers.id, answer.id))
      }
      await db
        .update(testAttempts)
        .set({ status: 'submitted', submittedAt: new Date() })
        .where(
          and(
            eq(testAttempts.id, attempt.id),
            eq(testAttempts.status, 'in_progress'),
          ),
        )
      startGrading(attempt.id)
      return { id: attempt.id }
    }),
}
