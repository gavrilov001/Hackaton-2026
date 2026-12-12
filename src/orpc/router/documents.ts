import { createHash } from 'node:crypto'
import { ORPCError, os } from '@orpc/server'
import { desc, eq } from 'drizzle-orm'
import * as z from 'zod'
import { BLOB_PREFIX, MAX_PDF_BYTES } from '#/lib/blob'
import { db } from '#/db/index'
import { documents } from '#/db/schema'
import { isProcessing, startIngest } from '#/server/ingest'
import { findFile, readFile, removeFile, saveFile } from '#/server/storage'

const byId = z.object({ id: z.number().int().positive() })

// A job that died with the server is reported as failed, so it can be retried.
// Another server instance may be running it, so also wait for progress to stop.
const STALE_MS = 10 * 60 * 1000

const withStatus = (doc: typeof documents.$inferSelect) =>
  doc.status === 'processing' &&
  !isProcessing(doc.id) &&
  Date.now() - doc.updatedAt.getTime() > STALE_MS
    ? {
        ...doc,
        status: 'failed' as const,
        error: 'Прекинато, обиди се повторно',
      }
    : doc

async function find(id: number) {
  const [doc] = await db.select().from(documents).where(eq(documents.id, id))
  if (!doc)
    throw new ORPCError('NOT_FOUND', { message: 'Документот не е пронајден' })
  return withStatus(doc)
}

export const uploadDocument = os
  .route({ method: 'POST', path: '/documents', tags: ['documents'] })
  .input(
    z.object({
      file: z.file().max(MAX_PDF_BYTES).mime('application/pdf'),
      title: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const data = Buffer.from(await input.file.arrayBuffer())
    const hash = createHash('sha256').update(data).digest('hex')

    const conflict = () =>
      new ORPCError('CONFLICT', { message: 'Оваа датотека е веќе прикачена' })
    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.hash, hash))
    if (existing) throw conflict()

    const stored = await saveFile(`${hash}.pdf`, data).catch((error) => {
      console.error(error)
      throw new ORPCError('BAD_GATEWAY', {
        message: 'Датотеката не може да се зачува',
      })
    })

    const [doc] = await db
      .insert(documents)
      .values({
        title: input.title ?? input.file.name.replace(/\.pdf$/i, ''),
        fileName: input.file.name,
        hash,
        ...stored,
      })
      .onConflictDoNothing({ target: documents.hash })
      .returning({ id: documents.id })
    if (!doc) {
      // the same file was uploaded at the same moment
      await removeFile(stored.blobPathname).catch(console.error)
      throw conflict()
    }
    const id = doc.id

    startIngest(id)
    return { id, status: 'processing' as const }
  })

/** Registers a PDF that the browser uploaded straight to Blob. */
export const createDocument = os
  .route({ method: 'POST', path: '/documents/from-blob', tags: ['documents'] })
  .input(
    z.object({
      pathname: z.string().startsWith(BLOB_PREFIX),
      fileName: z.string().min(1),
      title: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const [used] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.blobPathname, input.pathname))
    if (used) {
      throw new ORPCError('CONFLICT', {
        message: 'Оваа датотека е веќе додадена',
      })
    }

    const blob = await findFile(input.pathname).catch(() => {
      throw new ORPCError('NOT_FOUND', {
        message: 'Датотеката не е пронајдена',
      })
    })
    // from here on, a rejected file is removed so it does not stay in the store
    const reject = async (
      code: 'BAD_REQUEST' | 'CONFLICT',
      message: string,
    ) => {
      await removeFile(blob.pathname).catch(console.error)
      return new ORPCError(code, { message })
    }
    if (blob.size > MAX_PDF_BYTES) {
      throw await reject('BAD_REQUEST', 'Датотеката е преголема')
    }
    const data = await readFile(blob.pathname)
    if (data.subarray(0, 5).toString() !== '%PDF-') {
      throw await reject('BAD_REQUEST', 'Датотеката не е PDF')
    }

    const [doc] = await db
      .insert(documents)
      .values({
        title: input.title ?? input.fileName.replace(/\.pdf$/i, ''),
        fileName: input.fileName,
        hash: createHash('sha256').update(data).digest('hex'),
        blobUrl: blob.url,
        blobPathname: blob.pathname,
      })
      .onConflictDoNothing({ target: documents.hash })
      .returning({ id: documents.id })
    if (!doc) throw await reject('CONFLICT', 'Оваа датотека е веќе прикачена')

    startIngest(doc.id)
    return { id: doc.id, status: 'processing' as const }
  })

export const downloadDocument = os
  .route({
    method: 'GET',
    path: '/documents/{id}/download',
    tags: ['documents'],
  })
  .input(byId)
  .handler(async ({ input }) => {
    const doc = await find(input.id)
    const data = await readFile(doc.blobPathname).catch((error) => {
      console.error(error)
      throw new ORPCError('NOT_FOUND', {
        message: 'Датотеката не е пронајдена',
      })
    })
    return new File([new Uint8Array(data)], doc.fileName, {
      type: 'application/pdf',
    })
  })

export const listDocuments = os
  .route({ method: 'GET', path: '/documents', tags: ['documents'] })
  .handler(async () => {
    const rows = await db
      .select()
      .from(documents)
      .orderBy(desc(documents.createdAt))
    return rows.map(withStatus)
  })

export const getDocument = os
  .route({ method: 'GET', path: '/documents/{id}', tags: ['documents'] })
  .input(byId)
  .handler(({ input }) => find(input.id))

export const updateDocument = os
  .route({ method: 'PATCH', path: '/documents/{id}', tags: ['documents'] })
  .input(byId.extend({ title: z.string().min(1) }))
  .handler(async ({ input }) => {
    await find(input.id)
    await db
      .update(documents)
      .set({ title: input.title })
      .where(eq(documents.id, input.id))
    return find(input.id)
  })

export const deleteDocument = os
  .route({ method: 'DELETE', path: '/documents/{id}', tags: ['documents'] })
  .input(byId)
  .handler(async ({ input }) => {
    const { blobPathname } = await find(input.id)
    await db.delete(documents).where(eq(documents.id, input.id))
    // a leftover blob must not make the delete fail
    await removeFile(blobPathname).catch(console.error)
    return { id: input.id }
  })

export const retryDocument = os
  .route({ method: 'POST', path: '/documents/{id}/retry', tags: ['documents'] })
  .input(byId)
  .handler(async ({ input }) => {
    const doc = await find(input.id)
    if (doc.status !== 'failed') {
      throw new ORPCError('CONFLICT', {
        message: 'Повторно може само неуспешен документ',
      })
    }
    await db
      .update(documents)
      .set({ status: 'processing', error: null })
      .where(eq(documents.id, input.id))
    startIngest(input.id)
    return { id: input.id, status: 'processing' as const }
  })
