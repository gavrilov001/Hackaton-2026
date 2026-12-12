import { waitUntil } from '@vercel/functions'
import { eq } from 'drizzle-orm'
import { db } from '#/db/index'
import { documents, sections } from '#/db/schema'
import { cleanLines, extractLines } from './pdf/extract'
import { detectHeadings } from './pdf/headings'
import { buildTree } from './pdf/tree'
import type { SectionNode } from './pdf/tree'
import { readFile } from './storage'

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

// jobs live in this process: one at a time, lost if the server restarts
const state = ((globalThis as any).__ingest ??= {
  active: new Set<number>(),
  queue: Promise.resolve(),
}) as { active: Set<number>; queue: Promise<unknown> }

export const isProcessing = (documentId: number) => state.active.has(documentId)

export function startIngest(documentId: number) {
  state.active.add(documentId)
  state.queue = state.queue.then(() => ingest(documentId))
  // on Vercel, keeps the function running after the response is sent
  waitUntil(state.queue)
}

const update = (id: number, values: Partial<typeof documents.$inferInsert>) =>
  db.update(documents).set(values).where(eq(documents.id, id))

async function insertNodes(
  tx: Transaction,
  documentId: number,
  nodes: SectionNode[],
  parentId: number | null,
) {
  for (const [position, { children, ...node }] of nodes.entries()) {
    const [row] = await tx
      .insert(sections)
      .values({ ...node, documentId, parentId, position })
      .returning({ id: sections.id })
    await insertNodes(tx, documentId, children, row.id)
  }
}

async function ingest(documentId: number) {
  try {
    const [doc] = await db
      .select({ blobPathname: documents.blobPathname })
      .from(documents)
      .where(eq(documents.id, documentId))
    await update(documentId, { progress: 'Се чита PDF' })
    const { lines, pageCount } = await extractLines(
      await readFile(doc.blobPathname),
    )
    await update(documentId, { pageCount })

    const blocks = await detectHeadings(
      cleanLines(lines, pageCount),
      (progress) => update(documentId, { progress }),
    )

    await db.transaction(async (tx) => {
      await tx.delete(sections).where(eq(sections.documentId, documentId))
      await insertNodes(tx, documentId, buildTree(blocks), null)
      await tx
        .update(documents)
        .set({ status: 'ready', progress: null, error: null })
        .where(eq(documents.id, documentId))
    })
  } catch (error) {
    console.error(error)
    await update(documentId, {
      status: 'failed',
      progress: null,
      error: 'Обработката не успеа. Обиди се повторно.',
    }).catch(console.error)
  } finally {
    state.active.delete(documentId)
  }
}
