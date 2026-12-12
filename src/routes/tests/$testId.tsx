import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowRight, Clock, MessagesSquare, Target } from 'lucide-react'
import { Cover } from '#/components/Cover'
import {
  Badge,
  Button,
  ErrorBox,
  Field,
  Page,
  SignInPrompt,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { testStatuses } from '#/db/test-schema'
import { dateTime, gradeLabel, statusLabel } from '#/lib/labels'
import { ageOf, subjectStyle } from '#/lib/subjects'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/tests/$testId')({ component: TestPage })

type Test = Awaited<ReturnType<typeof client.tests.get>>

function TestPage() {
  const testId = Number(Route.useParams().testId)
  const { user, isAdmin } = useMe()
  const act = useAction()
  const navigate = useNavigate()
  const test = useQuery(orpc.tests.get.queryOptions({ input: { id: testId } }))
  const data = test.data

  if (!data) {
    return (
      <Page title="Вежба" back={{ to: '/courses', label: 'Предмети' }}>
        <ErrorBox error={test.error} />
        {!test.error && <p className="muted">Се вчитува…</p>}
      </Page>
    )
  }
  const open = data.attempts.find((a) => a.status === 'in_progress')
  const young = ageOf(data.course.grade) === 'young'

  return (
    <Page
      age={ageOf(data.course.grade)}
      style={subjectStyle(data.course.subjectName)}
      kicker={`Вежба · ${data.course.title}`}
      title={data.title}
      subtitle={data.description || undefined}
      back={{
        to: `/courses/${data.courseId}${data.lessonId ? `?lesson=${data.lessonId}` : ''}`,
        label: 'Назад кон лекцијата',
      }}
      cover={
        <div className="w-16 sm:w-20">
          <Cover
            subject={data.course.subjectName}
            title={data.course.title}
            grade={data.course.grade}
            size="sm"
          />
        </div>
      }
    >
      <section className="max-w-2xl">
        <ul className="mb-6 space-y-3">
          <li className="flex items-start gap-3">
            <MessagesSquare
              size={22}
              className="mt-0.5 shrink-0 text-[var(--subject-ink)]"
              aria-hidden
            />
            {young
              ? 'Одговори со свои зборови. Може и со глас.'
              : 'Одговараш со свои зборови, со пишување или со глас. Ако нешто недостасува, добиваш дополнително прашање, а потоа оценка.'}
          </li>
          <li className="flex items-start gap-3">
            <Target
              size={22}
              className="mt-0.5 shrink-0 text-[var(--subject-ink)]"
              aria-hidden
            />
            {data.questionCount}{' '}
            {data.questionCount === 1 ? 'прашање' : 'прашања'} · {data.maxScore}{' '}
            поени · положуваш со {data.passingScore}%
          </li>
          {data.timeLimitMinutes && (
            <li className="flex items-start gap-3">
              <Clock
                size={22}
                className="mt-0.5 shrink-0 text-[var(--subject-ink)]"
                aria-hidden
              />
              {data.timeLimitMinutes} минути
            </li>
          )}
        </ul>
        <ErrorBox error={act.error} />
        {user ? (
          <Button
            variant="primary"
            large
            disabled={!data.questionCount || act.isPending}
            onClick={() =>
              act.mutate(async () => {
                const { id } = await client.attempts.start({ testId })
                await navigate({
                  to: '/attempts/$attemptId',
                  params: { attemptId: String(id) },
                })
              })
            }
          >
            {open
              ? 'Продолжи со вежбата'
              : data.attempts.length
                ? 'Обиди се повторно'
                : 'Започни со вежбата'}
            <ArrowRight size={20} aria-hidden />
          </Button>
        ) : (
          <SignInPrompt to="вежбаш" />
        )}
      </section>

      {data.attempts.length > 0 && (
        <section className="mt-12 max-w-2xl">
          <h2 className="kicker mb-2">Претходни обиди</h2>
          <ul>
            {data.attempts.map((a) => (
              <li key={a.id}>
                <Link
                  to="/attempts/$attemptId"
                  params={{ attemptId: String(a.id) }}
                  className="flex min-h-12 items-center gap-3 border-b border-[var(--edge)] text-[var(--text)] no-underline hover:text-[var(--subject-ink)]"
                >
                  <span className="mr-auto">{dateTime(a.startedAt)}</span>
                  <AttemptBadge attempt={a} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isAdmin && (
        <div className="mt-12">
          <h2 className="kicker mb-3">
            Уредување · {gradeLabel(data.course.grade)}
          </h2>
          <Editor test={data} />
        </div>
      )}
    </Page>
  )
}

function AttemptBadge({ attempt }: { attempt: Test['attempts'][number] }) {
  if (attempt.status === 'graded') {
    return (
      <Badge tone={attempt.passed ? 'good' : 'bad'}>
        {attempt.score}/{attempt.maxScore} ·{' '}
        {attempt.passed ? 'положен' : 'неположен'}
      </Badge>
    )
  }
  return (
    <Badge tone="warn">
      {attempt.status === 'in_progress' ? 'во тек' : 'се оценува'}
    </Badge>
  )
}

function Editor({ test }: { test: Test }) {
  const act = useAction()
  const navigate = useNavigate()

  return (
    <div className="space-y-4">
      <form
        className="card grid gap-3 sm:grid-cols-2"
        onSubmit={onForm((f) =>
          act.mutate(() =>
            client.tests.update({
              id: test.id,
              title: str(f, 'title'),
              description: str(f, 'description'),
              status: str(f, 'status') as Test['status'],
              passingScore: Number(str(f, 'passingScore')),
              timeLimitMinutes: Number(str(f, 'timeLimitMinutes')) || null,
            }),
          ),
        )}
      >
        <h2 className="font-bold sm:col-span-2">Поставки за тестот</h2>
        <Field label="Наслов">
          <input
            name="title"
            required
            defaultValue={test.title}
            className="field"
          />
        </Field>
        <Field label="Статус">
          <select name="status" defaultValue={test.status} className="field">
            {testStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Праг за положување (%)">
          <input
            name="passingScore"
            type="number"
            min={0}
            max={100}
            defaultValue={test.passingScore}
            className="field"
          />
        </Field>
        <Field label="Временско ограничување (минути)">
          <input
            name="timeLimitMinutes"
            type="number"
            min={1}
            defaultValue={test.timeLimitMinutes ?? ''}
            className="field"
          />
        </Field>
        <Field label="Опис">
          <input
            name="description"
            defaultValue={test.description}
            className="field"
          />
        </Field>
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" variant="primary">
            Зачувај тест
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (confirm(`Да се избрише „${test.title}“ со сите обиди?`)) {
                act.mutate(async () => {
                  await client.tests.delete({ id: test.id })
                  await navigate({
                    to: '/courses/$courseId',
                    params: { courseId: String(test.courseId) },
                  })
                })
              }
            }}
          >
            Избриши тест
          </Button>
        </div>
      </form>
      <ErrorBox error={act.error} />

      {test.questions.map((q, i) => (
        <div key={q.id} className="card">
          <div className="flex gap-2">
            <h3 className="mr-auto font-bold">
              {i + 1}. {q.prompt}
            </h3>
            <Button
              small
              variant="danger"
              onClick={() =>
                act.mutate(() => client.tests.deleteQuestion({ id: q.id }))
              }
            >
              Избриши
            </Button>
          </div>
          <p className="muted mt-2 text-sm">Добар одговор: {q.modelAnswer}</p>
          <p className="muted text-sm">
            Критериуми:{' '}
            {q.criteria.map((c) => `${c.name} (${c.maxPoints})`).join(', ')}
          </p>
        </div>
      ))}

      <form
        className="card space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          const form = event.currentTarget
          const f = new FormData(form)
          act.mutate(async () => {
            await client.tests.addQuestion({
              testId: test.id,
              prompt: str(f, 'prompt'),
              modelAnswer: str(f, 'modelAnswer') || null,
              gradingGuide: str(f, 'gradingGuide') || null,
              minWords: Number(str(f, 'minWords')) || null,
              maxWords: Number(str(f, 'maxWords')) || null,
              criteria: [1, 2, 3]
                .map((n) => ({
                  name: str(f, `name${n}`),
                  maxPoints: Number(str(f, `points${n}`)),
                }))
                .filter((c) => c.name && c.maxPoints),
            })
            form.reset()
          })
        }}
      >
        <h2 className="font-bold">Додај есејско прашање</h2>
        <textarea
          name="prompt"
          required
          placeholder="Прашање"
          className="field"
        />
        <textarea
          name="modelAnswer"
          placeholder="Што содржи добар одговор (учениците не го гледаат)"
          className="field"
        />
        <input
          name="gradingGuide"
          placeholder="Насоки за оценување"
          className="field"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            name="minWords"
            type="number"
            placeholder="Најмалку зборови"
            className="field"
          />
          <input
            name="maxWords"
            type="number"
            placeholder="Најмногу зборови"
            className="field"
          />
        </div>
        <p className="text-sm font-semibold">
          Критериуми за оценување (до три)
        </p>
        {[
          ['Содржина', 7],
          ['Јазик', 3],
          ['', ''],
        ].map(([name, points], i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem] gap-2">
            <input
              name={`name${i + 1}`}
              defaultValue={name}
              placeholder="Критериум"
              className="field"
            />
            <input
              name={`points${i + 1}`}
              type="number"
              min={1}
              defaultValue={points}
              placeholder="Поени"
              className="field"
            />
          </div>
        ))}
        <Button type="submit" variant="primary">
          Додај прашање
        </Button>
      </form>
    </div>
  )
}
