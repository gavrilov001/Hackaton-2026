import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { user } from './auth-schema.ts'
import { documents, sections } from './document-schema.ts'

export const difficulties = ['beginner', 'intermediate', 'advanced'] as const
export const courseStatuses = ['draft', 'published', 'archived'] as const
export const sourceTypes = ['document', 'url', 'text'] as const

const createdAt = () => timestamp('created_at').notNull().defaultNow()
const updatedAt = () =>
  timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const subjects = pgTable('subjects', {
  id: serial().primaryKey(),
  name: text().notNull(),
  slug: text().notNull().unique(),
})

export const categories = pgTable('categories', {
  id: serial().primaryKey(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  parentId: integer('parent_id').references((): AnyPgColumn => categories.id, {
    onDelete: 'set null',
  }),
})

export const courses = pgTable('courses', {
  id: serial().primaryKey(),
  slug: text().notNull().unique(),
  title: text().notNull(),
  description: text().notNull().default(''),
  // a subject that still has courses cannot be deleted
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id),
  difficulty: text({ enum: difficulties }).notNull(),
  grade: integer(),
  language: text().notNull().default('mk'),
  status: text({ enum: courseStatuses }).notNull().default('draft'),
  coverUrl: text('cover_url'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

const courseId = () =>
  integer('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' })

export const courseCategories = pgTable(
  'course_categories',
  {
    courseId: courseId(),
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.categoryId] })],
)

export const modules = pgTable('modules', {
  id: serial().primaryKey(),
  courseId: courseId(),
  title: text().notNull(),
  position: integer().notNull(),
})

export const lessons = pgTable(
  'lessons',
  {
    id: serial().primaryKey(),
    courseId: courseId(),
    moduleId: integer('module_id').references(() => modules.id, {
      onDelete: 'set null',
    }),
    title: text().notNull(),
    content: text().notNull().default(''), // Markdown
    position: integer().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('lessons_course_idx').on(t.courseId, t.position)],
)

export const courseSources = pgTable('course_sources', {
  id: serial().primaryKey(),
  courseId: courseId(),
  type: text({ enum: sourceTypes }).notNull(),
  title: text().notNull(),
  documentId: integer('document_id').references(() => documents.id, {
    onDelete: 'set null',
  }),
  url: text(),
  text: text(),
})

export const lessonSources = pgTable('lesson_sources', {
  id: serial().primaryKey(),
  lessonId: integer('lesson_id')
    .notNull()
    .references(() => lessons.id, { onDelete: 'cascade' }),
  courseSourceId: integer('course_source_id')
    .notNull()
    .references(() => courseSources.id, { onDelete: 'cascade' }),
  sectionId: integer('section_id').references(() => sections.id, {
    onDelete: 'set null',
  }),
  pageStart: integer('page_start'),
  pageEnd: integer('page_end'),
})

const userId = () =>
  text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' })

export const courseLists = pgTable('course_lists', {
  id: serial().primaryKey(),
  slug: text().notNull().unique(),
  title: text().notNull(),
  description: text().notNull().default(''),
  // null for official lists, which admins manage
  ownerId: text('owner_id').references(() => user.id, { onDelete: 'cascade' }),
  isPublic: boolean('is_public').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

const listId = () =>
  integer('list_id')
    .notNull()
    .references(() => courseLists.id, { onDelete: 'cascade' })

export const courseListItems = pgTable(
  'course_list_items',
  { listId: listId(), courseId: courseId(), position: integer().notNull() },
  (t) => [primaryKey({ columns: [t.listId, t.courseId] })],
)

export const listFollows = pgTable(
  'list_follows',
  { userId: userId(), listId: listId(), followedAt: createdAt() },
  (t) => [primaryKey({ columns: [t.userId, t.listId] })],
)

export const enrollments = pgTable(
  'enrollments',
  {
    userId: userId(),
    courseId: courseId(),
    startedAt: createdAt(),
    completedAt: timestamp('completed_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.courseId] })],
)

export const lessonProgress = pgTable(
  'lesson_progress',
  {
    userId: userId(),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    completedAt: timestamp('completed_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
)
