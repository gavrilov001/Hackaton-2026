import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Badge,
  Empty,
  ErrorBox,
  Page,
  ProgressBar,
  SignInPrompt,
  useMe,
} from '#/components/ui'
import { orpc } from '#/orpc/client'

export const Route = createFileRoute('/me')({ component: MyLearningPage })

function MyLearningPage() {
  const { user, pending } = useMe()
  const enabled = !!user
  const courses = useQuery(orpc.me.courses.queryOptions({ enabled }))
  const lists = useQuery(orpc.me.lists.queryOptions({ enabled }))
  const attempts = useQuery(orpc.tests.myAttempts.queryOptions({ enabled }))

  if (!user) {
    return (
      <Page title="Мое учење">
        {!pending && <SignInPrompt to="ги видиш своите курсеви" />}
      </Page>
    )
  }

  return (
    <Page title="Мое учење">
      <ErrorBox error={courses.error ?? lists.error ?? attempts.error} />
      <h2 className="mb-3 font-bold">Мои курсеви</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {courses.data?.map(({ course, completedAt }) => (
          <Link
            key={course.id}
            to="/courses/$courseId"
            params={{ courseId: String(course.id) }}
            className="card block no-underline"
          >
            <div className="mb-3 flex gap-2">
              <h3 className="mr-auto font-bold">{course.title}</h3>
              {completedAt && <Badge tone="good">завршен</Badge>}
            </div>
            <Progress courseId={course.id} />
          </Link>
        ))}
      </div>
      {courses.data?.length === 0 && (
        <Empty>
          Не си запишан на ниту еден курс.{' '}
          <Link to="/courses" className="link">
            Разгледај курсеви
          </Link>
        </Empty>
      )}

      <h2 className="mt-8 mb-3 font-bold">Мои резултати од тестови</h2>
      {attempts.data?.length ? (
        <div className="card !py-2">
          {attempts.data.map(({ attempt, test }) => (
            <Link
              key={attempt.id}
              to="/attempts/$attemptId"
              params={{ attemptId: String(attempt.id) }}
              className="flex items-center gap-3 py-2 text-sm no-underline"
            >
              <span className="mr-auto">{test.title}</span>
              {attempt.status === 'graded' ? (
                <Badge tone={attempt.passed ? 'good' : 'bad'}>
                  {attempt.score}/{attempt.maxScore}
                </Badge>
              ) : (
                <Badge tone="warn">
                  {attempt.status === 'in_progress' ? 'во тек' : 'се оценува'}
                </Badge>
              )}
            </Link>
          ))}
        </div>
      ) : (
        <Empty>Сè уште немаш решавано тест.</Empty>
      )}

      <h2 className="mt-8 mb-3 font-bold">Листи што ги следам</h2>
      <div className="flex flex-wrap gap-2">
        {lists.data?.map((list) => (
          <Link key={list.id} to="/lists" className="btn">
            {list.title}
          </Link>
        ))}
      </div>
      {lists.data?.length === 0 && <Empty>Сè уште нема.</Empty>}
    </Page>
  )
}

function Progress({ courseId }: { courseId: number }) {
  const progress = useQuery(
    orpc.me.progress.queryOptions({ input: { courseId } }),
  )
  return (
    <ProgressBar
      done={progress.data?.completedLessonIds.length ?? 0}
      total={progress.data?.total ?? 0}
    />
  )
}
