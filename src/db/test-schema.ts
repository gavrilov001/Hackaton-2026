import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { user } from './auth-schema.ts'
import {
  courses,
  difficulties,
  lessonSources,
  lessons,
} from './course-schema.ts'

export const testStatuses = ['draft', 'published', 'archived'] as const
// needs_review = at least one answer is waiting for a teacher
export const attemptStatuses = [
  'in_progress',
  'submitted',
  'needs_review',
  'graded',
] as const
// who decided the final points of an answer
export const graders = ['ai', 'teacher'] as const
export const questionOrigins = ['manual', 'generated'] as const

const createdAt = () => timestamp('created_at').notNull().defaultNow()
const updatedAt = () =>
  timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const tests = pgTable(
  'tests',
  {
    id: serial().primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    // null for a test on the whole course
    lessonId: integer('lesson_id').references(() => lessons.id, {
      onDelete: 'cascade',
    }),
    title: text().notNull(),
    description: text().notNull().default(''),
    status: text({ enum: testStatuses }).notNull().default('draft'),
    passingScore: integer('passing_score').notNull().default(60), // percent
    // an AI grade below this confidence (0 to 1) goes to a teacher
    reviewThreshold: real('review_threshold').notNull().default(0.8),
    timeLimitMinutes: integer('time_limit_minutes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('tests_course_idx').on(t.courseId, t.lessonId),
    check('tests_passing_score', sql`${t.passingScore} between 0 and 100`),
    check('tests_review_threshold', sql`${t.reviewThreshold} between 0 and 1`),
  ],
)

export const questions = pgTable(
  'questions',
  {
    id: serial().primaryKey(),
    testId: integer('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    prompt: text().notNull(),
    explanation: text().notNull().default(''), // shown after answering
    // essays: what a good answer contains. Never sent to the learner before grading
    modelAnswer: text('model_answer'),
    gradingGuide: text('grading_guide'),
    minWords: integer('min_words'),
    maxWords: integer('max_words'),
    difficulty: text({ enum: difficulties }),
    points: integer().notNull().default(1),
    position: integer().notNull(),
    origin: text({ enum: questionOrigins }).notNull().default('manual'),
    model: text(), // which model generated it
    // the material the question was made from
    lessonSourceId: integer('lesson_source_id').references(
      () => lessonSources.id,
      { onDelete: 'set null' },
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('questions_test_idx').on(t.testId, t.position),
    check('questions_points', sql`${t.points} > 0`),
  ],
)

/** The rubric of an essay question, e.g. content, structure, language. */
export const questionCriteria = pgTable(
  'question_criteria',
  {
    id: serial().primaryKey(),
    questionId: integer('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text().notNull().default(''),
    maxPoints: integer('max_points').notNull(),
    position: integer().notNull(),
  },
  (t) => [
    index('question_criteria_question_idx').on(t.questionId),
    check('question_criteria_points', sql`${t.maxPoints} > 0`),
  ],
)

/** One message of the conversation about a question. */
export type Turn = {
  role: 'student' | 'ai'
  text: string
  spoken?: boolean // came from speech recognition
}

export const testAttempts = pgTable(
  'test_attempts',
  {
    id: serial().primaryKey(),
    testId: integer('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // submitted = waiting for essays to be graded
    status: text({ enum: attemptStatuses }).notNull().default('in_progress'),
    startedAt: timestamp('started_at').notNull().defaultNow(),
    submittedAt: timestamp('submitted_at'), // null while in progress
    score: integer(), // points earned
    maxScore: integer('max_score'),
    passed: boolean(),
  },
  (t) => [index('test_attempts_user_idx').on(t.userId, t.testId)],
)

export const attemptAnswers = pgTable(
  'attempt_answers',
  {
    id: serial().primaryKey(),
    attemptId: integer('attempt_id')
      .notNull()
      .references(() => testAttempts.id, { onDelete: 'cascade' }),
    questionId: integer('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    textAnswer: text('text_answer'), // everything the student wrote
    // the student's answers and the AI's follow-up questions, in order
    turns: jsonb().$type<Turn[]>().notNull().default([]),
    // what the model proposes; a teacher may change it
    suggestedPoints: integer('suggested_points'),
    suggestedFeedback: text('suggested_feedback'),
    model: text(),
    aiConfidence: real('ai_confidence'), // 0 to 1
    needsReview: boolean('needs_review').notNull().default(false),
    reviewReason: text('review_reason'),
    // the final result the learner sees; null until graded
    pointsAwarded: integer('points_awarded'),
    feedback: text(),
    gradedBy: text('graded_by', { enum: graders }),
    gradedByUserId: text('graded_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    gradedAt: timestamp('graded_at'),
  },
  (t) => [
    uniqueIndex('attempt_answers_once').on(t.attemptId, t.questionId),
    index('attempt_answers_review_idx').on(t.needsReview),
    check('attempt_answers_confidence', sql`${t.aiConfidence} between 0 and 1`),
  ],
)

/** Points per rubric criterion of an essay answer. */
export const answerScores = pgTable(
  'answer_scores',
  {
    id: serial().primaryKey(),
    answerId: integer('answer_id')
      .notNull()
      .references(() => attemptAnswers.id, { onDelete: 'cascade' }),
    criterionId: integer('criterion_id')
      .notNull()
      .references(() => questionCriteria.id, { onDelete: 'cascade' }),
    suggestedPoints: integer('suggested_points'),
    points: integer(),
    comment: text(),
  },
  (t) => [uniqueIndex('answer_scores_once').on(t.answerId, t.criterionId)],
)
