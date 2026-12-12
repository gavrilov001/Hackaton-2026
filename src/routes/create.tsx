// A preview of "make your own course". Nothing is uploaded or generated yet.
import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { FileUp, X } from 'lucide-react'
import { useState } from 'react'
import { CourseCard } from '#/components/CourseCard'
import { Badge, Button, Field, Page } from '#/components/ui'
import { difficulties } from '#/db/course-schema'
import { difficultyLabel } from '#/lib/labels'
import { orpc } from '#/orpc/client'

export const Route = createFileRoute('/create')({ component: CreateCoursePage })

const steps = [
  'Ги читаме твоите датотеки',
  'Ги препознаваме насловите и поднасловите',
  'Од нив правиме лекции',
  'За секоја лекција подготвуваме вежби',
]

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

function CreateCoursePage() {
  const [files, setFiles] = useState<File[]>([])
  const [asked, setAsked] = useState(false)
  const courses = useQuery(orpc.courses.list.queryOptions({ input: {} }))
  const ready = courses.data?.filter((c) => c.status === 'published') ?? []

  const add = (list: FileList | null) => {
    setFiles([...files, ...Array.from(list ?? [])])
    setAsked(false)
  }

  return (
    <Page
      title="Направи свој курс"
      subtitle="Од твојот материјал ќе направиме лекции и вежби."
    >
      {ready.length > 0 && (
        <section className="mb-12">
          <h2 className="font-book text-xl font-bold">
            Почни со подготвениот материјал
          </h2>
          <p className="muted mt-1 mb-5">
            Тимот веќе подготви лекции од учебникот. Можеш веднаш да учиш.
          </p>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-4 lg:grid-cols-5">
            {ready.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </section>
      )}

      <section className="max-w-2xl border-t border-[var(--edge)] pt-8">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-book text-xl font-bold">
            Прикачи свој материјал
          </h2>
          <Badge tone="warn">Наскоро</Badge>
        </div>
        <p className="muted mt-1 mb-5">
          Во прототипот датотеките не се прикачуваат и курс не се прави.
        </p>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            setAsked(true)
          }}
        >
          <Field label="1. Датотеки">
            <span
              className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-[var(--edge-strong)] p-8 text-center hover:border-[var(--brand)]"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                add(e.dataTransfer.files)
              }}
            >
              <FileUp size={28} className="text-[var(--brand)]" aria-hidden />
              <span className="font-semibold">
                Повлечи датотеки тука или кликни за да избереш
              </span>
              <span className="muted text-sm font-normal">
                PDF, Word или текст: учебник, белешки, скрипта
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.txt,.md"
                className="sr-only"
                onChange={(e) => {
                  add(e.target.files)
                  e.target.value = ''
                }}
              />
            </span>
          </Field>
          {files.length > 0 && (
            <ul>
              {files.map((file, i) => (
                <li
                  key={`${file.name}-${i}`}
                  className="flex min-h-11 items-center gap-3 border-b border-[var(--edge)] text-sm"
                >
                  <span className="mr-auto truncate">{file.name}</span>
                  <span className="muted">{size(file.size)}</span>
                  <Button
                    small
                    variant="ghost"
                    aria-label={`Отстрани ${file.name}`}
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  >
                    <X size={16} aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="2. Наслов на курсот">
              <input required className="field" />
            </Field>
            <Field label="3. Ниво">
              <select className="field">
                {difficulties.map((d) => (
                  <option key={d} value={d}>
                    {difficultyLabel[d]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Button type="submit" variant="primary" disabled={!files.length}>
            Креирај лекции
          </Button>
        </form>

        {asked && (
          <div
            className="anim-rise mt-6 rounded-lg bg-[var(--sunk)] p-5"
            role="status"
          >
            <p className="font-semibold">Оваа функција доаѓа наскоро.</p>
            <p className="muted mt-1 text-sm">Вака ќе работи:</p>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </section>
    </Page>
  )
}
