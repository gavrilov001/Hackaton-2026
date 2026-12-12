import { createFileRoute } from '@tanstack/react-router'
import { handleUpload } from '@vercel/blob/client'
import type { HandleUploadBody } from '@vercel/blob/client'
import { BLOB_PREFIX, MAX_PDF_BYTES } from '#/lib/blob'

// Gives the browser a short-lived token so it can upload straight to Blob.
// The read-write token itself never leaves the server.
export const Route = createFileRoute('/api/blob/upload')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const json = await handleUpload({
            request,
            body: (await request.json()) as HandleUploadBody,
            // TODO: require a signed-in user here before sharing the app
            onBeforeGenerateToken: async (pathname) => {
              if (!pathname.startsWith(BLOB_PREFIX)) {
                throw new Error('Invalid upload path')
              }
              return {
                allowedContentTypes: ['application/pdf'],
                maximumSizeInBytes: MAX_PDF_BYTES,
                addRandomSuffix: true,
              }
            },
          })
          return Response.json(json)
        } catch (error) {
          console.error(error)
          return Response.json(
            { error: error instanceof Error ? error.message : 'Upload failed' },
            { status: 400 },
          )
        }
      },
    },
  },
})
