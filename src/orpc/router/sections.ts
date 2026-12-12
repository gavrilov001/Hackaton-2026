import { ORPCError, os } from '@orpc/server'
import { and, asc, eq, isNull, max } from 'drizzle-orm'
import * as z from 'zod'
import { db } from '#/db/index'
import { documents, sections } from '#/db/schema'

const id = z.number().int().positive()
const byId = z.object({ id })

async function find(sectionId: number) {
  const [row] = await db
    .select()
    .from(sections)
    .where(eq(sections.id, sectionId))
  if (!row)
    throw new ORPCError('NOT_FOUND', { message: 'Насловот не е пронајден' })
  return row
}

/** All sections of a document in reading order, without the content. */
const outline = (documentId: number) =>
  db
    .select({
      id: sections.id,
      parentId: sections.parentId,
      level: sections.level,
      position: sections.position,
      title: sections.title,
      pageStart: sections.pageStart,
      pageEnd: sections.pageEnd,
    })
    .from(sections)
    .where(eq(sections.documentId, documentId))
    .orderBy(asc(sections.position), asc(sections.id))

type Outline = Awaited<ReturnType<typeof outline>>[number]
export type TreeNode = Outline & { children: TreeNode[] }

async function nextPosition(documentId: number, parentId: number | null) {
  const [row] = await db
    .select({ last: max(sections.position) })
    .from(sections)
    .where(
      and(
        eq(sections.documentId, documentId),
        parentId === null
          ? isNull(sections.parentId)
          : eq(sections.parentId, parentId),
      ),
    )
  return (row.last ?? -1) + 1
}

async function parentLevel(documentId: number, parentId: number | null) {
  if (parentId === null) return 0
  const parent = await find(parentId)
  if (parent.documentId !== documentId) {
    throw new ORPCError('BAD_REQUEST', {
      message: 'Насловот припаѓа на друг документ',
    })
  }
  return parent.level
}

export const sectionTree = os
  .route({
    method: 'GET',
    path: '/documents/{documentId}/sections',
    tags: ['sections'],
  })
  .input(z.object({ documentId: id }))
  .handler(async ({ input }) => {
    const nodes = new Map<number, TreeNode>(
      (await outline(input.documentId)).map((r) => [
        r.id,
        { ...r, children: [] },
      ]),
    )
    const roots: TreeNode[] = []
    for (const node of nodes.values()) {
      const siblings = node.parentId
        ? nodes.get(node.parentId)!.children
        : roots
      siblings.push(node)
    }
    return roots
  })

export const getSection = os
  .route({ method: 'GET', path: '/sections/{id}', tags: ['sections'] })
  .input(byId)
  .handler(({ input }) => find(input.id))

export const createSection = os
  .route({ method: 'POST', path: '/sections', tags: ['sections'] })
  .input(
    z.object({
      documentId: id,
      parentId: id.nullable().default(null),
      title: z.string().min(1),
      content: z.string().default(''),
      position: z.number().int().min(0).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const [doc] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.id, input.documentId))
    if (!doc)
      throw new ORPCError('NOT_FOUND', { message: 'Документот не е пронајден' })

    const level = (await parentLevel(input.documentId, input.parentId)) + 1
    const position =
      input.position ?? (await nextPosition(input.documentId, input.parentId))
    const [row] = await db
      .insert(sections)
      .values({ ...input, level, position })
      .returning()
    return row
  })

export const updateSection = os
  .route({ method: 'PATCH', path: '/sections/{id}', tags: ['sections'] })
  .input(
    byId.extend({
      title: z.string().min(1).optional(),
      content: z.string().optional(),
      parentId: id.nullable().optional(),
      position: z.number().int().min(0).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const { id: sectionId, ...changes } = input
    const current = await find(sectionId)
    let level = current.level
    let descendants: number[] = []

    if (
      changes.parentId !== undefined &&
      changes.parentId !== current.parentId
    ) {
      const all = await outline(current.documentId)
      const below = (parent: number): number[] =>
        all
          .filter((s) => s.parentId === parent)
          .flatMap((s) => [s.id, ...below(s.id)])
      descendants = below(sectionId)
      if (
        changes.parentId !== null &&
        [sectionId, ...descendants].includes(changes.parentId)
      ) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'Наслов не може да се премести во самиот себе',
        })
      }
      level = (await parentLevel(current.documentId, changes.parentId)) + 1
      changes.position ??= await nextPosition(
        current.documentId,
        changes.parentId,
      )
    }

    const shift = level - current.level
    await db.transaction(async (tx) => {
      await tx
        .update(sections)
        .set({ ...changes, level })
        .where(eq(sections.id, sectionId))
      if (shift) {
        for (const child of descendants) {
          const [row] = await tx
            .select({ level: sections.level })
            .from(sections)
            .where(eq(sections.id, child))
          await tx
            .update(sections)
            .set({ level: row.level + shift })
            .where(eq(sections.id, child))
        }
      }
    })
    return find(sectionId)
  })

export const deleteSection = os
  .route({ method: 'DELETE', path: '/sections/{id}', tags: ['sections'] })
  .input(byId)
  .handler(async ({ input }) => {
    await find(input.id)
    await db.delete(sections).where(eq(sections.id, input.id)) // subsections cascade
    return { id: input.id }
  })
