import { useMutation, useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { getDownloadUrl } from '@vercel/blob'
import { upload as uploadToBlob } from '@vercel/blob/client'
import { useState } from 'react'
import {
  Button,
  ErrorBox,
  onForm,
  str,
  useAction,
  Badge,
  Empty,
  Page,
} from '#/components/ui'
import { BLOB_ACCESS, BLOB_PREFIX } from '#/lib/blob'
import { documentStatusLabel } from '#/lib/labels'
import { client, orpc } from '#/orpc/client'
import type { TreeNode } from '#/orpc/router/sections'

export const Route = createFileRoute('/documents')({
  component: DocumentsPage,
})

function DocumentsPage() {
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [percent, setPercent] = useState(0)
  const [openId, setOpenId] = useState<number | null>(null)

  const documents = useQuery(
    orpc.documents.list.queryOptions({
      // poll while something is being processed
      refetchInterval: (query) =>
        query.state.data?.some((d) => d.status === 'processing') ? 2000 : false,
    }),
  )
  const refresh = () => documents.refetch()

  const upload = useMutation({
    // the file goes straight from the browser to Blob, then gets registered
    mutationFn: async (input: { file: File; title?: string }) => {
      setPercent(0)
      const blob = await uploadToBlob(
        `${BLOB_PREFIX}${crypto.randomUUID()}.pdf`,
        input.file,
        {
          access: BLOB_ACCESS,
          handleUploadUrl: '/api/blob/upload',
          contentType: 'application/pdf',
          multipart: true,
          onUploadProgress: (e) => setPercent(Math.round(e.percentage)),
        },
      )
      return client.documents.create({
        pathname: blob.pathname,
        fileName: input.file.name,
        title: input.title,
      })
    },
    onSuccess: refresh,
  })
  const remove = useMutation(
    orpc.documents.delete.mutationOptions({ onSuccess: refresh }),
  )
  const rename = useMutation(
    orpc.documents.update.mutationOptions({ onSuccess: refresh }),
  )
  const retry = useMutation(
    orpc.documents.retry.mutationOptions({ onSuccess: refresh }),
  )

  return (
    <Page
      title="Документи"
      subtitle="Материјал за курсевите. Прикачи PDF, па провери ги насловите и текстот."
    >
      <form
        className="card mb-5 flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (file) upload.mutate({ file, title: title.trim() || undefined })
        }}
      >
        {/* the browser's own file button cannot be translated */}
        <label className="btn max-w-64 truncate">
          {file?.name ?? 'Избери PDF'}
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
        </label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Наслов (по желба)"
          className="field !w-64"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!file || upload.isPending}
        >
          {upload.isPending ? `Се прикачува… ${percent}%` : 'Прикачи'}
        </Button>
      </form>

      <ErrorBox error={upload.error} />
      <ErrorBox error={documents.error} />
      <ErrorBox error={remove.error} />
      <ErrorBox error={retry.error} />
      <ErrorBox error={rename.error} />

      <ul className="space-y-3">
        {documents.data?.map((doc) => (
          <li key={doc.id} className="card">
            <div className="flex flex-wrap items-center gap-3">
              <strong>{doc.title}</strong>
              <Badge
                tone={
                  doc.status === 'ready'
                    ? 'good'
                    : doc.status === 'failed'
                      ? 'bad'
                      : 'warn'
                }
              >
                {doc.progress ?? documentStatusLabel[doc.status]}
              </Badge>
              {doc.pageCount && (
                <span className="muted text-sm">{doc.pageCount} страници</span>
              )}
              <span className="ml-auto flex flex-wrap gap-2">
                {doc.status === 'ready' && (
                  <Button
                    small
                    variant="primary"
                    onClick={() => setOpenId(openId === doc.id ? null : doc.id)}
                  >
                    {openId === doc.id ? 'Затвори' : 'Наслови'}
                  </Button>
                )}
                <a href={getDownloadUrl(doc.blobUrl)} className="btn btn-sm">
                  Преземи
                </a>
                <Button
                  small
                  onClick={() => {
                    const title = prompt('Нов наслов', doc.title)
                    if (title) rename.mutate({ id: doc.id, title })
                  }}
                >
                  Преименувај
                </Button>
                {doc.status === 'failed' && (
                  <Button small onClick={() => retry.mutate({ id: doc.id })}>
                    Обиди се повторно
                  </Button>
                )}
                <Button
                  small
                  variant="danger"
                  onClick={() => {
                    if (confirm(`Да се избрише „${doc.title}“ со насловите?`)) {
                      remove.mutate({ id: doc.id })
                    }
                  }}
                >
                  Избриши
                </Button>
              </span>
            </div>
            {doc.error && <ErrorBox error={{ message: doc.error }} />}
            {openId === doc.id && <Sections documentId={doc.id} />}
          </li>
        ))}
      </ul>
      {documents.data?.length === 0 && <Empty>Сè уште нема документи.</Empty>}
    </Page>
  )
}

function Sections({ documentId }: { documentId: number }) {
  const [sectionId, setSectionId] = useState<number | null>(null)
  const act = useAction()
  const tree = useQuery(
    orpc.sections.tree.queryOptions({ input: { documentId } }),
  )
  const section = useQuery(
    orpc.sections.get.queryOptions({
      input: { id: sectionId ?? 0 },
      enabled: sectionId !== null,
    }),
  )
  const add = (parentId: number | null) => {
    const title = prompt('Наслов')
    if (title) {
      act.mutate(() => client.sections.create({ documentId, parentId, title }))
    }
  }

  const render = (nodes: TreeNode[]) => (
    <ul className="pl-4">
      {nodes.map((node) => (
        <li key={node.id}>
          <button
            onClick={() => setSectionId(node.id)}
            className={node.id === sectionId ? 'font-bold' : ''}
          >
            {node.title} <small>стр. {node.pageStart}</small>
          </button>
          {node.children.length > 0 && render(node.children)}
        </li>
      ))}
    </ul>
  )

  return (
    <div className="mt-3">
      <ErrorBox error={tree.error ?? act.error} />
      <Button onClick={() => add(null)}>Додај наслов</Button>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <div className="max-h-96 overflow-auto text-left">
          {tree.data ? render(tree.data) : 'Се вчитува…'}
        </div>
        <div className="max-h-96 overflow-auto">
          <ErrorBox error={section.error} />
          {sectionId === null || !section.data ? (
            'Кликни на наслов за да го видиш и уредиш.'
          ) : (
            <form
              key={section.data.id}
              className="flex flex-col gap-2"
              onSubmit={onForm((f) =>
                act.mutate(() =>
                  client.sections.update({
                    id: section.data.id,
                    title: str(f, 'title'),
                    content: str(f, 'content'),
                  }),
                ),
              )}
            >
              <input
                name="title"
                required
                defaultValue={section.data.title}
                className="field"
              />
              <textarea
                name="content"
                rows={10}
                defaultValue={section.data.content}
                className="field"
              />
              <div className="flex gap-2">
                <Button type="submit">Зачувај</Button>
                <Button onClick={() => add(section.data.id)}>
                  Додај поднаслов
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    if (confirm('Да се избрише насловот со поднасловите?')) {
                      act.mutate(async () => {
                        await client.sections.delete({ id: section.data.id })
                        setSectionId(null)
                      })
                    }
                  }}
                >
                  Избриши
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
