import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  PenLine,
  RotateCcw,
} from 'lucide-react'
import { useState } from 'react'
import { Cover } from '#/components/Cover'
import {
  BackLink,
  Badge,
  Button,
  Empty,
  ErrorBox,
  Field,
  GuestButton,
  ProgressBar,
  Prose,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { courseStatuses, difficulties, sourceTypes } from '#/db/course-schema'
import {
  difficultyLabel,
  gradeLabel,
  sourceTypeLabel,
  statusLabel,
} from '#/lib/labels'
import { ageOf, subjectStyle } from '#/lib/subjects'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/courses/$courseId')({
  // ?lesson= opens a lesson directly, e.g. "continue" on the home page
  validateSearch: (search: Record<string, unknown>): { lesson?: number } => ({
    lesson: Number(search.lesson) || undefined,
  }),
  component: CoursePage,
})

type Act = ReturnType<typeof useAction>
type Course = Awaited<ReturnType<typeof client.courses.get>>
type Test = Awaited<ReturnType<typeof client.tests.list>>[number]
type Finished = { lessonId: number; title: string; key: number }

function CoursePage() {
  const courseId = Number(Route.useParams().courseId)
  const { lesson: picked } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { user, isAdmin } = useMe()
  const act = useAction()
  const queryClient = useQueryClient()
  const [managing, setManaging] = useState(false)
  // set only after the server confirmed a completion
  const [finished, setFinished] = useState<Finished | null>(null)

  const course = useQuery(
    orpc.courses.get.queryOptions({ input: { id: courseId } }),
  )
  const mine = useQuery(orpc.me.courses.queryOptions({ enabled: !!user }))
  const progress = useQuery(
    orpc.me.progress.queryOptions({ input: { courseId }, enabled: !!user }),
  )
  const tests = useQuery(orpc.tests.list.queryOptions({ input: { courseId } }))
  const complete = useCompletion(courseId, (lessonId) => {
    const title = course.data?.lessons.find((l) => l.id === lessonId)?.title
    setFinished({ lessonId, title: title ?? '', key: Date.now() })
  })

  const data = course.data
  if (!data) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <BackLink to="/courses" label="Сите предмети" />
        <ErrorBox error={course.error} />
        {!course.error && <p className="muted mt-6">Се вчитува…</p>}
      </main>
    )
  }

  const enrolled = mine.data?.some((m) => m.course.id === courseId)
  const done = new Set(progress.data?.completedLessonIds)
  const lessonId = data.lessons.some((l) => l.id === picked)
    ? picked!
    : // stay on a lesson just finished so its completion moment is seen
      (finished?.lessonId ??
      data.lessons.find((l) => !done.has(l.id))?.id ??
      data.lessons.at(0)?.id ??
      null)
  const open = (id: number) =>
    void navigate({ search: { lesson: id }, replace: true, resetScroll: false })
  const age = ageOf(data.grade)

  const contents = (
    <Contents
      course={data}
      tests={tests.data ?? []}
      done={done}
      current={lessonId}
      justFinished={finished?.lessonId}
      onOpen={(id) => {
        open(id)
        void queryClient.prefetchQuery(
          orpc.lessons.get.queryOptions({ input: { id } }),
        )
      }}
    />
  )

  return (
    <main
      data-age={age}
      style={subjectStyle(data.subjectName)}
      className="mx-auto w-full max-w-6xl px-4 pt-4 pb-16 sm:px-6"
    >
      <BackLink to="/courses" label="Сите предмети" />
      <header className="mt-3 flex flex-wrap items-start gap-6 border-b border-[var(--edge)] pb-8">
        <div className="w-28 sm:w-36">
          <Cover
            key={finished?.key}
            subject={data.subjectName}
            title={data.title}
            grade={data.grade}
            bookmark={finished ? 'settle' : done.size > 0 ? 'still' : undefined}
          />
        </div>
        <div className="min-w-0 flex-1 basis-72">
          <p className="kicker mb-1 text-[var(--subject-ink)]">
            {[gradeLabel(data.grade), data.subjectName]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <h1 className="font-book text-3xl font-bold tracking-tight sm:text-4xl">
            {data.title}
          </h1>
          {data.description && (
            <p className="muted mt-2 max-w-2xl">{data.description}</p>
          )}
          {(data.status !== 'published' || isAdmin) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {data.status !== 'published' && (
                <Badge tone="warn">{statusLabel[data.status]}</Badge>
              )}
              <Badge>{difficultyLabel[data.difficulty]}</Badge>
              {data.categories.map((c) => (
                <Badge key={c.id}>{c.name}</Badge>
              ))}
            </div>
          )}
          {user && progress.data && done.size > 0 && (
            <ProgressBar
              done={done.size}
              total={data.lessons.length}
              className="mt-5 max-w-sm"
            />
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {user && !enrolled && done.size === 0 && (
              <Button
                small
                onClick={() => act.mutate(() => client.me.enroll({ courseId }))}
              >
                Додај во „Мое учење“
              </Button>
            )}
            {user && enrolled && (
              <Button
                small
                variant="ghost"
                className="-ml-3 text-[var(--muted-text)]"
                onClick={() => {
                  if (confirm('Да се отстрани предметот од „Мое учење“?')) {
                    act.mutate(() => client.me.unenroll({ courseId }))
                  }
                }}
              >
                Отстрани од „Мое учење“
              </Button>
            )}
            {isAdmin && (
              <Button small onClick={() => setManaging(!managing)}>
                {managing ? 'Готово' : 'Уреди'}
              </Button>
            )}
          </div>
        </div>
      </header>
      <ErrorBox error={act.error} />
      {managing && <Manage course={data} lessonId={lessonId} act={act} />}

      <div
        className={`mt-8 grid gap-8 md:gap-12 ${age === 'young' ? 'md:grid-cols-[18rem_1fr]' : 'md:grid-cols-[15rem_1fr]'}`}
      >
        <details className="group card !p-0 md:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-semibold">
            Содржина · {done.size} од {data.lessons.length}
            <ChevronDown
              size={18}
              className="transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="px-2 pb-3">{contents}</div>
        </details>
        <aside className="sticky top-20 hidden self-start md:block">
          {contents}
        </aside>

        {lessonId ? (
          <Lesson
            key={lessonId}
            lessonId={lessonId}
            course={data}
            done={done.has(lessonId)}
            finished={finished?.lessonId === lessonId ? finished : null}
            test={tests.data?.find((t) => t.lessonId === lessonId)}
            managing={managing}
            act={act}
            complete={complete}
            onOpen={open}
          />
        ) : (
          <Empty>Предметот сè уште нема лекции.</Empty>
        )}
      </div>
    </main>
  )
}

function Contents(props: {
  course: Course
  tests: Test[]
  done: Set<number>
  current: number | null
  justFinished?: number
  onOpen: (lessonId: number) => void
}) {
  const { course } = props
  const groups = [
    ...course.modules.map((m) => ({
      id: m.id as number | null,
      title: m.title,
    })),
    { id: null, title: course.modules.length ? 'Други лекции' : 'Лекции' },
  ].filter((g) => course.lessons.some((l) => l.moduleId === g.id))

  return (
    <nav aria-label="Содржина на предметот">
      {groups.map((group) => (
        <div key={group.id ?? 'none'} className="mb-5">
          <h2 className="kicker mb-1 px-3">{group.title}</h2>
          <ol>
            {course.lessons
              .filter((l) => l.moduleId === group.id)
              .map((l) => {
                const current = l.id === props.current
                const isDone = props.done.has(l.id)
                return (
                  <li key={l.id}>
                    <button
                      type="button"
                      aria-current={current ? 'page' : undefined}
                      onClick={() => props.onOpen(l.id)}
                      className={`flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-r-md border-l-[3px] px-3 py-2 text-left ${current ? 'border-[var(--subject)] bg-[var(--subject-soft)] font-bold' : 'border-transparent hover:bg-[var(--sunk)]'}`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${isDone ? 'border-[var(--good)] bg-[var(--good)] text-white' : 'border-[var(--edge-strong)] text-[var(--muted-text)]'} ${props.justFinished === l.id ? 'anim-pop' : ''}`}
                      >
                        {isDone ? (
                          <Check
                            size={13}
                            strokeWidth={3}
                            aria-label="Завршена"
                          />
                        ) : (
                          course.lessons.indexOf(l) + 1
                        )}
                      </span>
                      {l.title}
                    </button>
                  </li>
                )
              })}
          </ol>
        </div>
      ))}
      {props.tests.length > 0 && (
        <div>
          <h2 className="kicker mb-1 px-3">Вежби</h2>
          {props.tests.map((test) => (
            <Link
              key={test.id}
              to="/tests/$testId"
              params={{ testId: String(test.id) }}
              className="flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-[var(--text)] no-underline hover:bg-[var(--sunk)]"
            >
              <PenLine
                size={16}
                className="shrink-0 text-[var(--subject-ink)]"
                aria-hidden
              />
              <span className="mr-auto">{test.title}</span>
              {test.status !== 'published' && (
                <Badge tone="warn">{statusLabel[test.status]}</Badge>
              )}
            </Link>
          ))}
        </div>
      )}
      {!course.lessons.length && <p className="muted px-3">Нема лекции.</p>}
    </nav>
  )
}

function useCompletion(courseId: number, onDone: (lessonId: number) => void) {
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
    onSuccess: (_result, { lessonId, done }) => {
      if (done) onDone(lessonId)
    },
    onError: (_error, _input, context) =>
      queryClient.setQueryData(key, context?.before),
    onSettled: () => {
      // wait for the last click, or older data would flash back
      if (queryClient.isMutating({ mutationKey }) > 1) return
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: orpc.me.courses.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.me.overview.key() }),
      ])
    },
  })
}

function Lesson(props: {
  lessonId: number
  course: Course
  done: boolean
  finished: Finished | null
  test?: Test
  managing: boolean
  act: Act
  complete: ReturnType<typeof useCompletion>
  onOpen: (lessonId: number) => void
}) {
  const { user } = useMe()
  const lesson = useQuery(
    orpc.lessons.get.queryOptions({ input: { id: props.lessonId } }),
  )
  const data = lesson.data
  const lessons = props.course.lessons
  const index = lessons.findIndex((l) => l.id === props.lessonId)
  const next = lessons.at(index + 1)
  if (!data) {
    return (
      <div>
        <ErrorBox error={lesson.error} />
        {!lesson.error && (
          <div className="h-96 animate-pulse rounded-lg bg-[var(--sunk)]" />
        )}
      </div>
    )
  }

  return (
    <article className="min-w-0">
      <p className="kicker text-[var(--subject-ink)]">
        Лекција {index + 1} од {lessons.length}
      </p>
      <h2 className="font-book mt-1 text-3xl font-bold tracking-tight">
        {data.title}
      </h2>
      {data.sources.length > 0 && (
        <p className="muted mt-2 text-sm">
          {data.sources
            .map(
              (s) =>
                s.title +
                (s.pageStart ? `, стр. ${s.pageStart}–${s.pageEnd}` : ''),
            )
            .join(' · ')}
        </p>
      )}
      <div className="mt-8">
        <Prose text={data.content} />
      </div>

      <footer
        className="mt-10 max-w-[38rem] border-t border-[var(--edge)] pt-6"
        aria-live="polite"
      >
        {props.finished && (
          <p className="anim-rise mb-5 flex items-center gap-2 font-semibold text-[var(--good)]">
            <CircleCheck size={22} aria-hidden />
            Ја заврши лекцијата „{props.finished.title}“.
          </p>
        )}
        {!user ? (
          <div>
            <p className="mb-3 font-semibold">За да го зачуваш напредокот:</p>
            <div className="flex flex-wrap gap-2">
              <GuestButton />
              <Link to="/login" className="btn">
                Најави се
              </Link>
            </div>
          </div>
        ) : !props.done ? (
          <Button
            variant="primary"
            large
            disabled={props.complete.isPending}
            onClick={() =>
              props.complete.mutate({ lessonId: data.id, done: true })
            }
          >
            <Check size={20} aria-hidden /> Ја прочитав, означи како завршена
          </Button>
        ) : (
          <>
            <p className="kicker mb-3">Следно</p>
            <div className="flex flex-wrap gap-3">
              {props.test && (
                <Link
                  to="/tests/$testId"
                  params={{ testId: String(props.test.id) }}
                  className="btn btn-primary btn-lg"
                >
                  <PenLine size={20} aria-hidden /> Вежбај: „{props.test.title}“
                </Link>
              )}
              {next && (
                <Button
                  large
                  variant={props.test ? undefined : 'primary'}
                  onClick={() => props.onOpen(next.id)}
                >
                  Следна лекција: {next.title}{' '}
                  <ArrowRight size={20} aria-hidden />
                </Button>
              )}
            </div>
            {!next && !props.test && (
              <p className="font-semibold">
                Ги заврши сите лекции во овој предмет.
              </p>
            )}
            <button
              type="button"
              className="muted mt-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm hover:text-[var(--text)]"
              onClick={() =>
                props.complete.mutate({ lessonId: data.id, done: false })
              }
            >
              <RotateCcw size={14} aria-hidden /> Означи како незавршена
            </button>
          </>
        )}
        <ErrorBox error={props.complete.error} />
      </footer>

      {props.managing && (
        <form
          className="card mt-10 space-y-3"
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
