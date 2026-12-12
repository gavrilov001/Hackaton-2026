import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  Field,
  Page,
  ProgressBar,
  Prose,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { courseStatuses, difficulties, sourceTypes } from '#/db/course-schema'
import { difficultyLabel, sourceTypeLabel, statusLabel } from '#/lib/labels'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/courses/$courseId')({
  component: CoursePage,
})

type Act = ReturnType<typeof useAction>
type Course = Awaited<ReturnType<typeof client.courses.get>>

function CoursePage() {
  const courseId = Number(Route.useParams().courseId)
  const { user, isAdmin } = useMe()
  const act = useAction()
  const queryClient = useQueryClient()
  const [picked, setPicked] = useState<number | null>(null)
  const [managing, setManaging] = useState(false)

  const course = useQuery(
    orpc.courses.get.queryOptions({ input: { id: courseId } }),
  )
  const mine = useQuery(orpc.me.courses.queryOptions({ enabled: !!user }))
  const progress = useQuery(
    orpc.me.progress.queryOptions({ input: { courseId }, enabled: !!user }),
  )
  const tests = useQuery(orpc.tests.list.queryOptions({ input: { courseId } }))

  const data = course.data
  if (!data) {
    return (
      <Page title="Курс" back={{ to: '/courses', label: 'Сите курсеви' }}>
        <ErrorBox error={course.error} />
        {!course.error && <p className="muted">Се вчитува…</p>}
      </Page>
    )
  }

  const enrolled = mine.data?.some((m) => m.course.id === courseId)
  const done = new Set(progress.data?.completedLessonIds)
  const lessonId = data.lessons.some((l) => l.id === picked)
    ? picked
    : (data.lessons.at(0)?.id ?? null)
  const groups = [
    ...data.modules.map((m) => ({ id: m.id as number | null, title: m.title })),
    { id: null, title: data.modules.length ? 'Други лекции' : 'Лекции' },
  ].filter((g) => data.lessons.some((l) => l.moduleId === g.id))

  return (
    <Page
      title={data.title}
      back={{ to: '/courses', label: 'Сите курсеви' }}
      subtitle={
        <span className="flex flex-wrap items-center gap-1.5">
          <Badge>{difficultyLabel[data.difficulty]}</Badge>
          {data.grade && <Badge>{data.grade}. одделение</Badge>}
          {data.status !== 'published' && (
            <Badge tone="warn">{statusLabel[data.status]}</Badge>
          )}
          {data.categories.map((c) => (
            <Badge key={c.id}>{c.name}</Badge>
          ))}
        </span>
      }
      actions={
        <>
          {user && (
            <Button
              variant={enrolled ? undefined : 'primary'}
              onClick={() =>
                act.mutate(() =>
                  enrolled
                    ? client.me.unenroll({ courseId })
                    : client.me.enroll({ courseId }),
                )
              }
            >
              {enrolled ? 'Напушти го курсот' : 'Запиши се'}
            </Button>
          )}
          {isAdmin && (
            <Button onClick={() => setManaging(!managing)}>
              {managing ? 'Готово' : 'Уреди'}
            </Button>
          )}
        </>
      }
    >
      <p className="muted mb-4">{data.description}</p>
      {user && (
        <div className="mb-5">
          <ProgressBar done={done.size} total={data.lessons.length} />
        </div>
      )}
      <ErrorBox error={act.error} />
      {managing && <Manage course={data} lessonId={lessonId} act={act} />}

      <div className="grid gap-5 md:grid-cols-[18rem_1fr]">
        <aside className="space-y-5">
          <div className="card !p-3">
            {groups.map((group) => (
              <div key={group.id ?? 'none'} className="mb-2">
                <h2 className="muted px-2 py-1 text-xs font-bold uppercase">
                  {group.title}
                </h2>
                {data.lessons
                  .filter((l) => l.moduleId === group.id)
                  .map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setPicked(l.id)}
                      onPointerEnter={() =>
                        void queryClient.prefetchQuery(
                          orpc.lessons.get.queryOptions({
                            input: { id: l.id },
                          }),
                        )
                      }
                      className={`flex w-full cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${l.id === lessonId ? 'bg-[var(--brand-soft)] font-bold' : ''}`}
                    >
                      <span
                        className={
                          done.has(l.id) ? 'text-[var(--good)]' : 'muted'
                        }
                      >
                        {done.has(l.id) ? '✓' : '○'}
                      </span>
                      {l.title}
                    </button>
                  ))}
              </div>
            ))}
            {!data.lessons.length && <p className="muted p-2">Нема лекции.</p>}
          </div>

          <div className="card !p-3">
            <h2 className="muted px-2 py-1 text-xs font-bold uppercase">
              Тестови
            </h2>
            {tests.data?.map((test) => (
              <Link
                key={test.id}
                to="/tests/$testId"
                params={{ testId: String(test.id) }}
                className="link flex items-center justify-between gap-2 px-2 py-1.5 text-sm"
              >
                {test.title}
                {test.status !== 'published' && (
                  <Badge tone="warn">{statusLabel[test.status]}</Badge>
                )}
              </Link>
            ))}
            {tests.data?.length === 0 && (
              <p className="muted px-2 text-sm">Сè уште нема тестови.</p>
            )}
          </div>
        </aside>

        {lessonId ? (
          <Lesson
            key={lessonId}
            lessonId={lessonId}
            course={data}
            done={done.has(lessonId)}
            managing={managing}
            act={act}
          />
        ) : (
          <Empty>Курсот сè уште нема лекции.</Empty>
        )}
      </div>
    </Page>
  )
}

function useCompletion(courseId: number) {
  const queryClient = useQueryClient()
  const key = orpc.me.progress.queryKey({ input: { courseId } })
  const mutationKey = ['completion', courseId]
  return useMutation({
    mutationKey,
    // quick clicks must reach the server in the order they were made
    scope: { id: `completion-${courseId}` },
    mutationFn: ({ lessonId, done }: { lessonId: number; done: boolean }) =>
      done
        ? client.me.completeLesson({ lessonId })
        : client.me.uncompleteLesson({ lessonId }),
    onMutate: async ({ lessonId, done }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const before = queryClient.getQueryData(key)
      if (before) {
        const others = before.completedLessonIds.filter((x) => x !== lessonId)
        queryClient.setQueryData(key, {
          ...before,
          completedLessonIds: done ? [...others, lessonId] : others,
        })
      }
      return { before }
    },
    onError: (_error, _input, context) =>
      queryClient.setQueryData(key, context?.before),
    // only what depends on progress is reloaded
    onSettled: () => {
      // wait for the last click, or older data would flash back
      if (queryClient.isMutating({ mutationKey }) > 1) return
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: orpc.me.courses.key() }),
      ])
    },
  })
}

function Lesson(props: {
  lessonId: number
  course: Course
  done: boolean
  managing: boolean
  act: Act
}) {
  const { user } = useMe()
  const lesson = useQuery(
    orpc.lessons.get.queryOptions({ input: { id: props.lessonId } }),
  )
  const complete = useCompletion(props.course.id)
  const data = lesson.data
  if (!data) return <ErrorBox error={lesson.error} />

  return (
    <article className="card self-start">
      <h2 className="mb-1 text-xl font-extrabold">{data.title}</h2>
      <div className="muted mb-4 text-xs">
        {data.sources.map((s) => (
          <span key={s.id} className="mr-3">
            {s.title}
            {s.pageStart ? `, стр. ${s.pageStart}–${s.pageEnd}` : ''}
          </span>
        ))}
      </div>
      <Prose text={data.content} />
      {user && (
        <div className="mt-6 border-t border-[var(--edge)] pt-4">
          <Button
            variant={props.done ? undefined : 'primary'}
            onClick={() =>
              complete.mutate({ lessonId: data.id, done: !props.done })
            }
          >
            {props.done ? '✓ Завршена (врати)' : 'Означи како завршена'}
          </Button>
          <ErrorBox error={complete.error} />
        </div>
      )}
      {props.managing && (
        <form
          className="mt-6 space-y-3 border-t border-[var(--edge)] pt-4"
          onSubmit={onForm((f) =>
            props.act.mutate(() =>
              client.lessons.update({
                id: data.id,
                title: str(f, 'title'),
                content: str(f, 'content'),
                moduleId: Number(str(f, 'moduleId')) || null,
                position: Number(str(f, 'position')),
              }),
            ),
          )}
        >
          <Field label="Наслов на лекцијата">
            <input
              name="title"
              required
              defaultValue={data.title}
              className="field"
            />
          </Field>
          <Field label="Содржина">
            <textarea
              name="content"
              rows={12}
              defaultValue={data.content}
              className="field"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Модул">
              <select
                name="moduleId"
                defaultValue={data.moduleId ?? ''}
                className="field"
              >
                <option value="">Без модул</option>
                {props.course.modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Редослед">
              <input
                name="position"
                type="number"
                min={0}
                defaultValue={data.position}
                className="field"
              />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="primary">
              Зачувај лекција
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm(`Да се избрише „${data.title}“?`)) {
                  props.act.mutate(() => client.lessons.delete({ id: data.id }))
                }
              }}
            >
              Избриши лекција
            </Button>
          </div>
        </form>
      )}
    </article>
  )
}

function Manage({
  course,
  lessonId,
  act,
}: {
  course: Course
  lessonId: number | null
  act: Act
}) {
  const navigate = useNavigate()
  const subjects = useQuery(orpc.subjects.list.queryOptions())
  const categories = useQuery(orpc.categories.list.queryOptions())
  const sources = useQuery(
    orpc.sources.list.queryOptions({ input: { courseId: course.id } }),
  )
  const documents = useQuery(orpc.documents.list.queryOptions())
  const [type, setType] = useState<(typeof sourceTypes)[number]>('url')
  if (!subjects.data || !categories.data) return null

  /** A small "name it and add" form. */
  const add = (label: string, create: (title: string) => Promise<unknown>) => (
    <form
      className="flex gap-2"
      onSubmit={onForm((f) => act.mutate(() => create(str(f, 'title'))))}
    >
      <input name="title" required placeholder={label} className="field" />
      <Button type="submit">Додај</Button>
    </form>
  )

  return (
    <div className="mb-6 grid gap-4 lg:grid-cols-2">
      <form
        className="card space-y-3"
        onSubmit={onForm((f) =>
          act.mutate(() =>
            client.courses.update({
              id: course.id,
              title: str(f, 'title'),
              description: str(f, 'description'),
              subjectId: Number(str(f, 'subjectId')),
              difficulty: str(f, 'difficulty') as Course['difficulty'],
              grade: Number(str(f, 'grade')) || null,
              status: str(f, 'status') as Course['status'],
              categoryIds: f.getAll('categoryIds').map(Number),
            }),
          ),
        )}
      >
        <h2 className="font-bold">Поставки за курсот</h2>
        <input
          name="title"
          required
          defaultValue={course.title}
          className="field"
        />
        <textarea
          name="description"
          defaultValue={course.description}
          className="field"
        />
        <div className="grid grid-cols-2 gap-2">
          <select
            name="subjectId"
            defaultValue={course.subjectId}
            className="field"
          >
            {subjects.data.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            name="difficulty"
            defaultValue={course.difficulty}
            className="field"
          >
            {difficulties.map((d) => (
              <option key={d} value={d}>
                {difficultyLabel[d]}
              </option>
            ))}
          </select>
          <input
            name="grade"
            type="number"
            defaultValue={course.grade ?? ''}
            placeholder="Одделение"
            className="field"
          />
          <select name="status" defaultValue={course.status} className="field">
            {courseStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="flex flex-wrap gap-3 text-sm">
          {categories.data.map((c) => (
            <label key={c.id}>
              <input
                type="checkbox"
                name="categoryIds"
                value={c.id}
                defaultChecked={course.categories.some((x) => x.id === c.id)}
              />{' '}
              {c.name}
            </label>
          ))}
        </fieldset>
        <div className="flex gap-2">
          <Button type="submit" variant="primary">
            Зачувај курс
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (confirm(`Да се избрише „${course.title}“ со сите лекции?`)) {
                act.mutate(async () => {
                  await client.courses.delete({ id: course.id })
                  await navigate({ to: '/courses' })
                })
              }
            }}
          >
            Избриши курс
          </Button>
        </div>
      </form>

      <div className="card space-y-4">
        <h2 className="font-bold">Додај содржина</h2>
        {add('Наслов на нова лекција', (title) =>
          client.lessons.create({ courseId: course.id, title }),
        )}
        {add('Наслов на нов модул', (title) =>
          client.modules.create({
            courseId: course.id,
            title,
            position: course.modules.length,
          }),
        )}
        {add('Наслов на нов тест', (title) =>
          client.tests.create({ courseId: course.id, lessonId, title }),
        )}
        {course.modules.map((m) => (
          <div key={m.id} className="flex items-center gap-2 text-sm">
            <span className="mr-auto">Модул: {m.title}</span>
            <Button
              small
              onClick={() => {
                const title = prompt('Наслов на модулот', m.title)
                if (title) {
                  act.mutate(() => client.modules.update({ id: m.id, title }))
                }
              }}
            >
              Преименувај
            </Button>
            <Button
              small
              variant="danger"
              onClick={() =>
                act.mutate(() => client.modules.delete({ id: m.id }))
              }
            >
              Избриши
            </Button>
          </div>
        ))}

        <h2 className="pt-2 font-bold">Извори</h2>
        {sources.data?.map((s) => (
          <div key={s.id} className="flex items-center gap-2 text-sm">
            <span className="mr-auto">
              {sourceTypeLabel[s.type]}: {s.title}
            </span>
            {lessonId && (
              <Button
                small
                onClick={() =>
                  act.mutate(() =>
                    client.sources.cite({ lessonId, courseSourceId: s.id }),
                  )
                }
              >
                Наведи во лекцијата
              </Button>
            )}
            <Button
              small
              variant="danger"
              onClick={() =>
                act.mutate(() => client.sources.delete({ id: s.id }))
              }
            >
              Избриши
            </Button>
          </div>
        ))}
        <form
          className="grid grid-cols-2 gap-2"
          onSubmit={onForm((f) =>
            act.mutate(() =>
              client.sources.add({
                courseId: course.id,
                type,
                title: str(f, 'title'),
                documentId:
                  type === 'document' ? Number(str(f, 'value')) : null,
                url: type === 'url' ? str(f, 'value') : null,
                text: type === 'text' ? str(f, 'value') : null,
              }),
            ),
          )}
        >
          <select
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
            className="field"
          >
            {sourceTypes.map((t) => (
              <option key={t} value={t}>
                {sourceTypeLabel[t]}
              </option>
            ))}
          </select>
          <input name="title" required placeholder="Наслов" className="field" />
          {type === 'document' ? (
            <select name="value" className="field">
              {documents.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          ) : (
            <input
              name="value"
              required
              placeholder={type === 'url' ? 'https://…' : 'Текст'}
              className="field"
            />
          )}
          <Button type="submit">Додај извор</Button>
        </form>
      </div>
    </div>
  )
}
