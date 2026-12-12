import { ORPCError } from '@orpc/server'
import { and, asc, desc, eq, exists, getTableColumns } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import {
  categories,
  courseCategories,
  courseSources,
  courseStatuses,
  courses,
  difficulties,
  documents,
  lessonSources,
  lessons,
  modules,
  sections,
  subjects,
} from '#/db/schema'
import { adminProcedure, isAdmin, publicProcedure } from '#/orpc/base'
import { byId, found, id, uniqueSlug } from './shared'

type User = { role?: string | null } | null

/** Drafts and archived courses are only visible to admins. */
export async function visibleCourse(courseId: number, user: User) {
  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.id, courseId))
  return found(
    course && (course.status === 'published' || isAdmin(user))
      ? course
      : undefined,
    'Course',
  )
}

/** What practice screens need to show the course they belong to. */
export async function courseBrief(courseId: number) {
  const [row] = await db
    .select({
      id: courses.id,
      title: courses.title,
      grade: courses.grade,
      subjectName: subjects.name,
    })
    .from(courses)
    .innerJoin(subjects, eq(subjects.id, courses.subjectId))
    .where(eq(courses.id, courseId))
  return row
}

const fields = {
  title: z.string().min(1),
  description: z.string(),
  subjectId: id,
  difficulty: z.enum(difficulties),
  grade: z.number().int().min(1).max(13).nullable(),
  language: z.string().min(2),
  coverUrl: z.url().nullable(),
}

const list = publicProcedure
  .route({ method: 'GET', path: '/courses', tags: ['courses'] })
  .input(
    z
      .object({
        subjectId: id.optional(),
        categoryId: id.optional(),
        difficulty: z.enum(difficulties).optional(),
        grade: z.number().int().optional(),
      })
      .default({}),
  )
  .handler(({ input, context }) =>
    db
      .select({ ...getTableColumns(courses), subjectName: subjects.name })
      .from(courses)
      .innerJoin(subjects, eq(subjects.id, courses.subjectId))
      .where(
        and(
          isAdmin(context.user) ? undefined : eq(courses.status, 'published'),
          input.subjectId ? eq(courses.subjectId, input.subjectId) : undefined,
          input.difficulty
            ? eq(courses.difficulty, input.difficulty)
            : undefined,
          input.grade ? eq(courses.grade, input.grade) : undefined,
          input.categoryId
            ? exists(
                db
                  .select()
                  .from(courseCategories)
                  .where(
                    and(
                      eq(courseCategories.courseId, courses.id),
                      eq(courseCategories.categoryId, input.categoryId),
                    ),
                  ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(courses.createdAt)),
  )

/** The course with its categories, modules and lesson titles. */
const get = publicProcedure
  .route({ method: 'GET', path: '/courses/{id}', tags: ['courses'] })
  .input(byId)
  .handler(async ({ input, context }) => {
    const [course, inCategories, courseModules, courseLessons, [subject]] =
      await Promise.all([
        visibleCourse(input.id, context.user),
        db
          .select({ id: categories.id, name: categories.name })
          .from(courseCategories)
          .innerJoin(categories, eq(categories.id, courseCategories.categoryId))
          .where(eq(courseCategories.courseId, input.id)),
        db
          .select()
          .from(modules)
          .where(eq(modules.courseId, input.id))
          .orderBy(asc(modules.position), asc(modules.id)),
        db
          .select({
            id: lessons.id,
            moduleId: lessons.moduleId,
            title: lessons.title,
            position: lessons.position,
          })
          .from(lessons)
          .where(eq(lessons.courseId, input.id))
          .orderBy(asc(lessons.position), asc(lessons.id)),
        db
          .select({ name: subjects.name })
          .from(subjects)
          .innerJoin(courses, eq(courses.subjectId, subjects.id))
          .where(eq(courses.id, input.id)),
      ])
    return {
      ...course,
      subjectName: subject.name,
      categories: inCategories,
      modules: courseModules,
      lessons: courseLessons,
    }
  })

const create = adminProcedure
  .route({ method: 'POST', path: '/courses', tags: ['courses'] })
  .input(
    z.object({
      ...fields,
      description: fields.description.default(''),
      grade: fields.grade.default(null),
      language: fields.language.default('mk'),
      coverUrl: fields.coverUrl.default(null),
      categoryIds: z.array(id).default([]),
    }),
  )
  .handler(async ({ input }) => {
    const { categoryIds, ...values } = input
    return db.transaction(async (tx) => {
      const [course] = await tx
        .insert(courses)
        .values({ ...values, slug: uniqueSlug(values.title) })
        .returning()
      if (categoryIds.length) {
        await tx.insert(courseCategories).values(
          categoryIds.map((categoryId) => ({
            courseId: course.id,
            categoryId,
          })),
        )
      }
      return course
    })
  })

const update = adminProcedure
  .route({ method: 'PATCH', path: '/courses/{id}', tags: ['courses'] })
  .input(
    byId.extend({
      ...z.object(fields).partial().shape,
      status: z.enum(courseStatuses).optional(),
      categoryIds: z.array(id).optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const { id: courseId, categoryIds, ...changes } = input
    await visibleCourse(courseId, context.user)
    await db.transaction(async (tx) => {
      if (Object.values(changes).some((v) => v !== undefined)) {
        await tx.update(courses).set(changes).where(eq(courses.id, courseId))
      }
      if (categoryIds) {
        await tx
          .delete(courseCategories)
          .where(eq(courseCategories.courseId, courseId))
        if (categoryIds.length) {
          await tx
            .insert(courseCategories)
            .values(categoryIds.map((categoryId) => ({ courseId, categoryId })))
        }
      }
    })
    return visibleCourse(courseId, context.user)
  })

const remove = adminProcedure
  .route({ method: 'DELETE', path: '/courses/{id}', tags: ['courses'] })
  .input(byId)
  .handler(async ({ input }) => {
    const [row] = await db
      .delete(courses)
      .where(eq(courses.id, input.id))
      .returning({ id: courses.id })
    return found(row, 'Course')
  })

type Section = typeof sections.$inferSelect

/** A section's text followed by its subsections, as Markdown. */
function toMarkdown(
  section: Section,
  children: Map<number, Section[]>,
  depth = 1,
): string {
  return [
    section.content,
    ...(children.get(section.id) ?? []).map(
      (child) =>
        `${'#'.repeat(Math.min(depth + 1, 6))} ${child.title}\n\n` +
        toMarkdown(child, children, depth + 1),
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** A draft course with one lesson for each top-level title of a document. */
const createFromDocument = adminProcedure
  .route({ method: 'POST', path: '/courses/from-document', tags: ['courses'] })
  .input(
    z.object({
      documentId: id,
      subjectId: id,
      difficulty: z.enum(difficulties),
      grade: fields.grade.default(null),
      title: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const [doc] = await db
      .select()
      .from(documents)
      .where(eq(documents.id, input.documentId))
    if (found(doc, 'Document').status !== 'ready') {
      throw new ORPCError('CONFLICT', { message: 'Документот не е подготвен' })
    }

    const rows = await db
      .select()
      .from(sections)
      .where(eq(sections.documentId, doc.id))
      .orderBy(asc(sections.position), asc(sections.id))
    const children = new Map<number, Section[]>()
    for (const row of rows) {
      if (row.parentId) {
        children.set(row.parentId, [...(children.get(row.parentId) ?? []), row])
      }
    }
    const drafts = rows
      .filter((row) => !row.parentId)
      .map((section) => ({ section, content: toMarkdown(section, children) }))
      .filter((draft) => draft.content)
    if (!drafts.length) {
      throw new ORPCError('CONFLICT', { message: 'Документот нема текст' })
    }

    return db.transaction(async (tx) => {
      const title = input.title ?? doc.title
      const [course] = await tx
        .insert(courses)
        .values({
          title,
          slug: uniqueSlug(title),
          subjectId: input.subjectId,
          difficulty: input.difficulty,
          grade: input.grade,
        })
        .returning()
      const [source] = await tx
        .insert(courseSources)
        .values({
          courseId: course.id,
          type: 'document',
          title: doc.title,
          documentId: doc.id,
        })
        .returning()
      const created = await tx
        .insert(lessons)
        .values(
          drafts.map(({ section, content }, position) => ({
            courseId: course.id,
            title: section.title,
            content,
            position,
          })),
        )
        .returning({ id: lessons.id, position: lessons.position })
      await tx.insert(lessonSources).values(
        created.map((lesson) => {
          const { section } = drafts[lesson.position]
          return {
            lessonId: lesson.id,
            courseSourceId: source.id,
            sectionId: section.id,
            pageStart: section.pageStart,
            pageEnd: section.pageEnd,
          }
        }),
      )
      return { id: course.id, lessons: created.length }
    })
  })

export const courseRoutes = {
  list,
  get,
  create,
  createFromDocument,
  update,
  delete: remove,
}
