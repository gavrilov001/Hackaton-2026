import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { CourseCard } from '#/components/CourseCard'
import {
  Button,
  ErrorBox,
  Field,
  Page,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { difficulties } from '#/db/course-schema'
import { difficultyLabel, gradeLabel, gradeRoman, grades } from '#/lib/labels'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/courses/')({ component: CoursesPage })

type Difficulty = (typeof difficulties)[number]
type Filter = {
  subjectId?: number
  categoryId?: number
  difficulty?: Difficulty
  grade?: number
}

function CoursesPage() {
  const { isAdmin } = useMe()
  const [adding, setAdding] = useState(false)
  const [more, setMore] = useState(false)
  const [filter, setFilter] = useState<Filter>({})
  const subjects = useQuery(orpc.subjects.list.queryOptions())
  const categories = useQuery(orpc.categories.list.queryOptions())
  const courses = useQuery(orpc.courses.list.queryOptions({ input: filter }))
  const change = (patch: Filter) => setFilter({ ...filter, ...patch })
  const extra = [filter.categoryId, filter.difficulty].filter(Boolean).length
  const subjectName = subjects.data?.find(
    (s) => s.id === filter.subjectId,
  )?.name

  return (
    <Page
      title="Предмети"
      subtitle="Избери одделение и предмет, па отвори ја книгата."
      actions={
        isAdmin && (
          <Button onClick={() => setAdding(!adding)}>
            {adding ? 'Затвори' : 'Нов курс'}
          </Button>
        )
      }
    >
      {isAdmin && adding && <NewCourse />}

      <div className="space-y-4 border-b border-[var(--edge)] pb-6">
        <fieldset>
          <legend className="kicker mb-2">Одделение</legend>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="chip"
              aria-pressed={!filter.grade}
              onClick={() => change({ grade: undefined })}
            >
              Сите
            </button>
            {grades.map((g) => (
              <button
                key={g}
                type="button"
                className="chip"
                aria-pressed={filter.grade === g}
                aria-label={gradeLabel(g)}
                onClick={() => change({ grade: g })}
              >
                {gradeRoman(g)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="kicker mb-2">Предмет</legend>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="chip"
              aria-pressed={!filter.subjectId}
              onClick={() => change({ subjectId: undefined })}
            >
              Сите предмети
            </button>
            {subjects.data?.map((s) => (
              <button
                key={s.id}
                type="button"
                className="chip"
                aria-pressed={filter.subjectId === s.id}
                onClick={() => change({ subjectId: s.id })}
              >
                {s.name}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-ghost btn-sm ml-auto"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              <SlidersHorizontal size={16} aria-hidden /> Повеќе филтри
              {extra > 0 && ` (${extra})`}
            </button>
          </div>
        </fieldset>
        {more && (
          <div className="grid max-w-xl gap-3 sm:grid-cols-2">
            <Field label="Категорија">
              <select
                className="field"
                value={filter.categoryId ?? ''}
                onChange={(e) =>
                  change({ categoryId: Number(e.target.value) || undefined })
                }
              >
                <option value="">Сите категории</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Ниво">
              <select
                className="field"
                value={filter.difficulty ?? ''}
                onChange={(e) =>
                  change({
                    difficulty: (e.target.value || undefined) as
                      Difficulty | undefined,
                  })
                }
              >
                <option value="">Сите нивоа</option>
                {difficulties.map((d) => (
                  <option key={d} value={d}>
                    {difficultyLabel[d]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </div>

      <ErrorBox error={courses.error} />
      {courses.isPending && <p className="muted mt-8">Се вчитува…</p>}
      {courses.data && courses.data.length > 0 && (
        <>
          <p className="muted mt-6 mb-5 text-sm" aria-live="polite">
            {courses.data.length === 1
              ? '1 предмет'
              : `${courses.data.length} предмети`}
          </p>
          <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {courses.data.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </>
      )}
      {courses.data?.length === 0 && (
        <div className="mt-10 text-center" aria-live="polite">
          <p className="font-book text-xl font-bold">
            {[
              'Нема предмети',
              filter.grade && `за ${gradeLabel(filter.grade)}`,
              subjectName && `по ${subjectName}`,
            ]
              .filter(Boolean)
              .join(' ')}{' '}
            засега.
          </p>
          <Button className="mt-4" onClick={() => setFilter({})}>
            Исчисти ги филтрите
          </Button>
        </div>
      )}
    </Page>
  )
}

function NewCourse() {
  const act = useAction()
  const [fromDocument, setFromDocument] = useState(false)
  const subjects = useQuery(orpc.subjects.list.queryOptions())
  const documents = useQuery(orpc.documents.list.queryOptions())

  return (
    <form
      className="card mb-8 grid gap-3 sm:grid-cols-2"
      onSubmit={onForm((f) => {
        const common = {
          subjectId: Number(str(f, 'subjectId')),
          difficulty: str(f, 'difficulty') as Difficulty,
          grade: Number(str(f, 'grade')) || null,
        }
        act.mutate(() =>
          fromDocument
            ? client.courses.createFromDocument({
                ...common,
                documentId: Number(str(f, 'documentId')),
                title: str(f, 'title') || undefined,
              })
            : client.courses.create({
                ...common,
                title: str(f, 'title'),
                description: str(f, 'description'),
              }),
        )
      })}
    >
      <label className="text-sm sm:col-span-2">
        <input
          type="checkbox"
          checked={fromDocument}
          onChange={(e) => setFromDocument(e.target.checked)}
        />{' '}
        Направи нацрт од прикачен документ
      </label>
      {fromDocument && (
        <Field label="Документ">
          <select name="documentId" required className="field">
            {documents.data
              ?.filter((d) => d.status === 'ready')
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
          </select>
        </Field>
      )}
      <Field label={fromDocument ? 'Наслов (по желба)' : 'Наслов'}>
        <input name="title" required={!fromDocument} className="field" />
      </Field>
      <Field label="Предмет">
        <select name="subjectId" required className="field">
          <option value="">
            {subjects.data?.length
              ? 'Избери предмет…'
              : 'Нема предмети: додај во Каталог'}
          </option>
          {subjects.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Ниво">
        <select name="difficulty" className="field">
          {difficulties.map((d) => (
            <option key={d} value={d}>
              {difficultyLabel[d]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Одделение (по желба)">
        <input name="grade" type="number" min={1} max={9} className="field" />
      </Field>
      {!fromDocument && (
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-semibold">Опис</span>
          <textarea name="description" rows={2} className="field" />
        </label>
      )}
      <div className="sm:col-span-2">
        <ErrorBox error={act.error} />
        <Button type="submit" variant="primary" disabled={act.isPending}>
          Направи нацрт
        </Button>
        {act.isSuccess && (
          <span className="muted ml-3 text-sm">
            Направен е. Го гледаш на полицата подолу.
          </span>
        )}
      </div>
    </form>
  )
}
