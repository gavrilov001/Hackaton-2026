import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { CourseCard } from '#/components/CourseCard'
import {
  Button,
  Empty,
  ErrorBox,
  Field,
  Page,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { difficulties } from '#/db/course-schema'
import { difficultyLabel } from '#/lib/labels'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/courses/')({ component: CoursesPage })

type Difficulty = (typeof difficulties)[number]

function CoursesPage() {
  const { isAdmin } = useMe()
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState<{
    subjectId?: number
    categoryId?: number
    difficulty?: Difficulty
    grade?: number
  }>({})
  const subjects = useQuery(orpc.subjects.list.queryOptions())
  const categories = useQuery(orpc.categories.list.queryOptions())
  const courses = useQuery(orpc.courses.list.queryOptions({ input: filter }))
  const change = (patch: typeof filter) => setFilter({ ...filter, ...patch })

  return (
    <Page
      title="Курсеви"
      subtitle="Избери курс и следи го лекција по лекција."
      actions={
        isAdmin && (
          <Button variant="primary" onClick={() => setAdding(!adding)}>
            {adding ? 'Затвори' : 'Нов курс'}
          </Button>
        )
      }
    >
      {isAdmin && adding && <NewCourse />}

      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select
          aria-label="Предмет"
          className="field"
          onChange={(e) =>
            change({ subjectId: Number(e.target.value) || undefined })
          }
        >
          <option value="">Сите предмети</option>
          {subjects.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Категорија"
          className="field"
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
        <select
          aria-label="Ниво"
          className="field"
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
        <input
          aria-label="Одделение"
          type="number"
          placeholder="Одделение"
          className="field"
          onChange={(e) =>
            change({ grade: Number(e.target.value) || undefined })
          }
        />
      </div>

      <ErrorBox error={courses.error} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courses.data?.map((course) => (
          <CourseCard key={course.id} course={course} />
        ))}
      </div>
      {courses.data?.length === 0 && <Empty>Нема такви курсеви.</Empty>}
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
      className="card mb-6 grid gap-3 sm:grid-cols-2"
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
        <input name="grade" type="number" className="field" />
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
        </Button>{' '}
        {act.isSuccess && (
          <Link to="/courses" className="muted text-sm">
            Направен е. Го гледаш во листата подолу.
          </Link>
        )}
      </div>
    </form>
  )
}
