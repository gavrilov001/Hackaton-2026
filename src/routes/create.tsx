// A preview of "make your own course". Nothing is uploaded or generated yet.
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { Badge, Button, Field, Page } from '#/components/ui'
import { difficulties } from '#/db/course-schema'
import { difficultyLabel } from '#/lib/labels'

export const Route = createFileRoute('/create')({ component: CreateCoursePage })

const steps = [
  'Ги читаме твоите датотеки',
  'Ги препознаваме насловите и поднасловите',
  'Од нив правиме лекции',
  'За секоја лекција подготвуваме есејски прашања',
]

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

function CreateCoursePage() {
  const [files, setFiles] = useState<File[]>([])
  const [asked, setAsked] = useState(false)

  const add = (list: FileList | null) => {
    setFiles([...files, ...Array.from(list ?? [])])
    setAsked(false)
  }

  return (
    <Page
      title="Направи свој курс"
      subtitle="Прикачи материјал и од него ќе настанат лекции."
      actions={<Badge tone="warn">Наскоро</Badge>}
    >
      <form
        className="card space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          setAsked(true)
        }}
      >
        <label
          className="block cursor-pointer rounded-xl border-2 border-dashed border-[var(--edge)] p-8 text-center hover:border-[var(--brand)]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            add(e.dataTransfer.files)
          }}
        >
          <span className="block font-semibold">
            Повлечи датотеки тука или кликни за да избереш
          </span>
          <span className="muted text-sm">
            PDF, Word или обичен текст: учебник, белешки, скрипта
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
        </label>

        {files.map((file, i) => (
          <div
            key={`${file.name}-${i}`}
            className="flex items-center gap-3 text-sm"
          >
            <span className="mr-auto">{file.name}</span>
            <span className="muted">{size(file.size)}</span>
            <Button
              small
              variant="danger"
              onClick={() => setFiles(files.filter((_, j) => j !== i))}
            >
              Отстрани
            </Button>
          </div>
        ))}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Наслов на курсот">
            <input required className="field" />
          </Field>
          <Field label="Ниво">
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
        <div className="card mt-5" role="status">
          <h2 className="font-bold">Оваа функција доаѓа наскоро</h2>
          <p className="muted mt-1 text-sm">
            Ова е прототип: твоите датотеки не се прикачуваат и курс сè уште не
            се прави. Вака ќе работи:
          </p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </Page>
  )
}
