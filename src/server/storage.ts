// Uploaded PDFs live in Vercel Blob.
import { del, get, head, put } from '@vercel/blob'
import { BLOB_ACCESS } from '#/lib/blob'

function assertConfigured() {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    throw new Error(
      'Vercel Blob is not configured: add BLOB_READ_WRITE_TOKEN to .env.local',
    )
  }
}

/** Returns where the file was stored, to keep in the database. */
export async function saveFile(name: string, data: Buffer) {
  assertConfigured()
  const blob = await put(`documents/${name}`, data, {
    access: BLOB_ACCESS,
    addRandomSuffix: true,
    contentType: 'application/pdf',
  })
  return { blobUrl: blob.url, blobPathname: blob.pathname }
}

export async function readFile(pathname: string) {
  assertConfigured()
  const result = await get(pathname, { access: BLOB_ACCESS })
  if (result?.statusCode !== 200) throw new Error('File not found in Blob')
  return Buffer.from(await new Response(result.stream).arrayBuffer())
}

/** Details of a file that the browser uploaded itself. */
export async function findFile(pathname: string) {
  assertConfigured()
  return head(pathname)
}

export async function removeFile(pathname: string) {
  assertConfigured()
  await del(pathname)
}
