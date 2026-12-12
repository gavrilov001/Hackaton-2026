import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight, BookOpen, PenLine } from 'lucide-react'
import { Cover } from '#/components/Cover'
import {
  Badge,
  ErrorBox,
  Page,
  ProgressBar,
  SignInPrompt,
  useMe,
} from '#/components/ui'
import { dateTime, gradeLabel } from '#/lib/labels'
import { subjectStyle } from '#/lib/subjects'
import { orpc } from '#/orpc/client'

export const Route = createFileRoute('/me')({ component: MyLearningPage })

function MyLearningPage() {
  const { user, pending } = useMe()
  const overview = useQuery(orpc.me.overview.queryOptions({ enabled: !!user }))
  const lists = useQuery(orpc.me.lists.queryOptions({ enabled: !!user }))

  if (!user) {
    return (
      <Page title="Мое учење">
        {!pending && <SignInPrompt to="го следиш своето учење" />}
      </Page>
    )
  }
  const data = overview.data
  if (!data) {
    return (
      <Page title="Мое учење">
        <ErrorBox error={overview.error} />
        <div className="h-40 animate-pulse rounded-lg bg-[var(--sunk)]" />
      </Page>
    )
  }

  const unfinished = data.courses.filter((c) => c.nextLesson)
  const empty =
    !data.courses.length && !data.openAttempts.length && !data.results.length

  if (empty) {
    return (
      <Page title="Мое учење">
        <section className="mx-auto max-w-md py-10 text-center">
          <div className="mx-auto mb-6 flex w-40 justify-center">
            <Cover subject="" size="md" />
          </div>
          <p className="font-book text-2xl font-bold">
            Твојата полица е празна.
          </p>
          <p className="muted mt-2">
            Избери предмет и прочитај ја првата лекција. Тука ќе го најдеш
            напредокот.
          </p>
          <Link to="/courses" className="btn btn-primary btn-lg mt-6">
            Избери предмет <ArrowRight size={20} aria-hidden />
          </Link>
        </section>
      </Page>
    )
  }

  return (
    <Page title="Мое учење">
      <ErrorBox error={overview.error ?? lists.error} />
      {(data.openAttempts.length > 0 || unfinished.length > 0) && (
        <section className="mb-12">
          <h2 className="kicker mb-4">Продолжи</h2>
          <ul className="space-y-4">
            {data.openAttempts.map((a, i) => (
              <Next
                key={`a${a.id}`}
                subject={a.course.subjectName}
                kicker={`Започната вежба · ${a.course.title}`}
                title={a.testTitle}
                primary={i === 0}
                link={
                  <Link
                    to="/attempts/$attemptId"
                    params={{ attemptId: String(a.id) }}
                    className={`btn ${i === 0 ? 'btn-primary' : ''}`}
                  >
                    <PenLine size={18} aria-hidden /> Продолжи со вежбата
                  </Link>
                }
              />
            ))}
            {unfinished.map((c, i) => (
              <Next
                key={`c${c.course.id}`}
                subject={c.course.subjectName}
                kicker={`${c.course.title} · лекција ${c.nextLesson!.number} од ${c.total}`}
                title={c.nextLesson!.title}
                primary={!data.openAttempts.length && i === 0}
                link={
                  <Link
                    to="/courses/$courseId"
                    params={{ courseId: String(c.course.id) }}
                    search={{ lesson: c.nextLesson!.id }}
                    className={`btn ${!data.openAttempts.length && i === 0 ? 'btn-primary' : ''}`}
                  >
                    <BookOpen size={18} aria-hidden />
                    {c.done ? 'Продолжи со лекцијата' : 'Започни со лекцијата'}
                  </Link>
                }
              />
            ))}
          </ul>
        </section>
      )}

      {data.courses.length > 0 && (
        <section className="mb-12">
          <h2 className="kicker mb-4">Мои предмети</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {data.courses.map((c) => (
              <Link
                key={c.course.id}
                to="/courses/$courseId"
                params={{ courseId: String(c.course.id) }}
                style={subjectStyle(c.course.subjectName)}
                className="flex gap-4 text-[var(--text)] no-underline"
              >
                <div className="w-20">
                  <Cover
                    subject={c.course.subjectName}
                    grade={c.course.grade}
                    size="sm"
                    bookmark={c.done ? 'still' : undefined}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-book text-lg font-bold hover:underline">
                    {c.course.title}
                  </p>
                  <p className="muted text-sm">{gradeLabel(c.course.grade)}</p>
                  {c.total > 0 && (
                    <ProgressBar
                      done={c.done}
                      total={c.total}
                      className="mt-3"
                    />
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data.results.length > 0 && (
        <section className="mb-12">
          <h2 className="kicker mb-2">Завршени вежби</h2>
          <ul className="max-w-3xl">
            {data.results.map((r) => (
              <li key={r.id}>
                <Link
                  to="/attempts/$attemptId"
                  params={{ attemptId: String(r.id) }}
                  className="flex min-h-14 flex-wrap items-center gap-x-4 border-b border-[var(--edge)] py-2 text-[var(--text)] no-underline hover:text-[var(--brand)]"
                >
                  <span className="mr-auto font-semibold">{r.testTitle}</span>
                  <span className="muted text-sm">{dateTime(r.at)}</span>
                  {r.status === 'graded' ? (
                    <Badge tone={r.passed ? 'good' : 'bad'}>
                      {r.score}/{r.maxScore}
                    </Badge>
                  ) : (
                    <Badge tone="warn">се оценува</Badge>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lists.data && lists.data.length > 0 && (
        <section>
          <h2 className="kicker mb-3">Листи што ги следиш</h2>
          <div className="flex flex-wrap gap-2">
            {lists.data.map((list) => (
              <Link key={list.id} to="/lists" className="btn btn-sm">
                {list.title}
              </Link>
            ))}
          </div>
        </section>
      )}
    </Page>
  )
}

function Next(props: {
  subject: string
  kicker: string
  title: string
  primary: boolean
  link: React.ReactNode
}) {
  return (
    <li
      style={subjectStyle(props.subject)}
      className={`flex flex-wrap items-center gap-4 rounded-lg border p-4 ${props.primary ? 'border-[var(--subject)] bg-[var(--subject-soft)]' : 'border-[var(--edge)]'}`}
    >
      <div className="w-12">
        <Cover subject={props.subject} size="sm" className="!w-12" />
      </div>
      <div className="min-w-0 flex-1 basis-48">
        <p className="kicker">{props.kicker}</p>
        <p className="font-book text-xl font-bold">{props.title}</p>
      </div>
      {props.link}
    </li>
  )
}
