import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight, Check, PenLine } from 'lucide-react'
import type { ReactNode } from 'react'
import { CourseCard } from '#/components/CourseCard'
import type { CourseSummary } from '#/components/CourseCard'
import { Cover } from '#/components/Cover'
import { ProgressBar, useMe } from '#/components/ui'
import { gradeLabel } from '#/lib/labels'
import { subjectStyle } from '#/lib/subjects'
import { orpc } from '#/orpc/client'

export const Route = createFileRoute('/')({ component: HomePage })

/** The one place to start: the unfinished lesson, or the course to open. */
function HomePage() {
  const { user, pending } = useMe()
  const courses = useQuery(orpc.courses.list.queryOptions({ input: {} }))
  const overview = useQuery(orpc.me.overview.queryOptions({ enabled: !!user }))

  const published = courses.data?.filter((c) => c.status === 'published') ?? []
  const featured =
    published.find((c) => c.title === 'Македонски јазик IV') ?? published.at(0)
  const resume = overview.data?.courses.find((c) => c.nextLesson && c.done)
  const practice = overview.data?.openAttempts.at(0)
  const loading = pending || courses.isPending || (!!user && overview.isPending)

  let hero: ReactNode = null
  let heroCourse: CourseSummary | undefined
  if (loading) {
    hero = <div className="h-80 animate-pulse rounded-lg bg-[var(--sunk)]" />
  } else if (resume?.nextLesson) {
    heroCourse = resume.course
    hero = (
      <Hero
        course={resume.course}
        kicker="Продолжи каде што застана"
        title={resume.nextLesson.title}
        meta={`${resume.course.title} · лекција ${resume.nextLesson.number} од ${resume.total}`}
        progress={{ done: resume.done, total: resume.total }}
        action={
          <Link
            to="/courses/$courseId"
            params={{ courseId: String(resume.course.id) }}
            search={{ lesson: resume.nextLesson.id }}
            className="btn btn-primary btn-lg"
          >
            Продолжи со лекцијата <ArrowRight size={20} aria-hidden />
          </Link>
        }
      />
    )
  } else if (practice) {
    heroCourse = practice.course
    hero = (
      <Hero
        course={practice.course}
        kicker="Започната вежба"
        title={practice.testTitle}
        meta={practice.course.title}
        action={
          <Link
            to="/attempts/$attemptId"
            params={{ attemptId: String(practice.id) }}
            className="btn btn-primary btn-lg"
          >
            Продолжи со вежбата <ArrowRight size={20} aria-hidden />
          </Link>
        }
      />
    )
  } else if (featured) {
    heroCourse = featured
    hero = (
      <Hero
        course={featured}
        kicker={[gradeLabel(featured.grade), featured.subjectName]
          .filter(Boolean)
          .join(' · ')}
        title={featured.title}
        meta={featured.description}
        action={
          <Link
            to="/courses/$courseId"
            params={{ courseId: String(featured.id) }}
            className="btn btn-primary btn-lg"
          >
            Отвори го предметот <ArrowRight size={20} aria-hidden />
          </Link>
        }
      />
    )
  } else {
    hero = (
      <p className="muted py-20 text-center">Сè уште нема објавени предмети.</p>
    )
  }

  const others = published.filter((c) => c.id !== heroCourse?.id)
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
      {hero}
      {heroCourse && <Contents course={heroCourse} />}
      {others.length > 0 && (
        <section className="mt-16">
          <h2 className="font-book mb-5 text-2xl font-bold">Други предмети</h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
            {others.slice(0, 5).map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </section>
      )}
    </main>
  )
}

function Hero(props: {
  course: CourseSummary
  kicker: string
  title: string
  meta: string
  progress?: { done: number; total: number }
  action: ReactNode
}) {
  return (
    <section
      style={subjectStyle(props.course.subjectName)}
      className="grid items-center gap-8 sm:grid-cols-[minmax(0,15rem)_1fr] sm:gap-12"
    >
      <div className="mx-auto w-44 sm:w-full">
        <Cover
          size="lg"
          subject={props.course.subjectName}
          title={props.course.title}
          grade={props.course.grade}
          bookmark={props.progress?.done ? 'still' : undefined}
        />
      </div>
      <div className="max-w-xl">
        <p className="kicker mb-2 text-[var(--subject-ink)]">{props.kicker}</p>
        <h1 className="font-book text-4xl font-bold tracking-tight sm:text-5xl">
          {props.title}
        </h1>
        {props.meta && <p className="muted mt-3 text-lg">{props.meta}</p>}
        {props.progress && (
          <ProgressBar {...props.progress} className="mt-5 max-w-sm" />
        )}
        <div className="mt-7">{props.action}</div>
      </div>
    </section>
  )
}

/** The table of contents of the featured book, so one course reads as a whole. */
function Contents({ course }: { course: CourseSummary }) {
  const { user } = useMe()
  const detail = useQuery(
    orpc.courses.get.queryOptions({ input: { id: course.id } }),
  )
  const tests = useQuery(
    orpc.tests.list.queryOptions({ input: { courseId: course.id } }),
  )
  const progress = useQuery(
    orpc.me.progress.queryOptions({
      input: { courseId: course.id },
      enabled: !!user,
    }),
  )
  const done = new Set(progress.data?.completedLessonIds)
  if (!detail.data?.lessons.length) return null

  return (
    <section
      className="mt-14 border-t border-[var(--edge)] pt-8"
      style={subjectStyle(course.subjectName)}
    >
      <h2 className="kicker mb-4">Во овој предмет</h2>
      <ol className="grid gap-x-10 sm:grid-cols-2">
        {detail.data.lessons.map((lesson, i) => {
          const test = tests.data?.find((t) => t.lessonId === lesson.id)
          return (
            <li key={lesson.id}>
              <Link
                to="/courses/$courseId"
                params={{ courseId: String(course.id) }}
                search={{ lesson: lesson.id }}
                className="flex min-h-14 items-center gap-4 border-b border-[var(--edge)] text-[var(--text)] no-underline hover:text-[var(--subject-ink)]"
              >
                <span className="font-book w-6 shrink-0 text-lg text-[var(--muted-text)]">
                  {done.has(lesson.id) ? (
                    <Check
                      size={20}
                      className="text-[var(--good)]"
                      aria-label="Завршена"
                    />
                  ) : (
                    i + 1
                  )}
                </span>
                <span className="mr-auto font-semibold">{lesson.title}</span>
                {test && (
                  <span className="muted flex items-center gap-1 text-sm">
                    <PenLine size={15} aria-hidden /> вежба
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
