import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { CourseCard } from '#/components/CourseCard'
import { GuestButton, useMe } from '#/components/ui'
import { orpc } from '#/orpc/client'

export const Route = createFileRoute('/')({ component: HomePage })

function HomePage() {
  const { user, pending } = useMe()
  const navigate = useNavigate()
  const courses = useQuery(orpc.courses.list.queryOptions({ input: {} }))
  const published = courses.data?.filter((c) => c.status === 'published')

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <section className="card mb-10 !p-8 sm:!p-12">
        <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">
          Учи од своите учебници и провери што знаеш.
        </h1>
        <p className="muted mt-3 max-w-xl">
          Следи курсеви лекција по лекција, пишувај есејски одговори и добивај
          повратни информации за нив.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {!user && !pending && (
            <GuestButton onDone={() => navigate({ to: '/courses' })} />
          )}
          <Link to="/courses" className={user ? 'btn btn-primary' : 'btn'}>
            Разгледај курсеви
          </Link>
          <Link to="/create" className="btn">
            Направи свој курс
          </Link>
          <Link to="/lists" className="btn">
            Листи со курсеви
          </Link>
        </div>
      </section>
      <h2 className="mb-3 text-lg font-bold">Курсеви</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {published?.slice(0, 6).map((course) => (
          <CourseCard key={course.id} course={course} />
        ))}
      </div>
    </main>
  )
}
