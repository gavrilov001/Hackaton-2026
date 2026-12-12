import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  Page,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/lists')({ component: ListsPage })

type List = Awaited<ReturnType<typeof client.lists.list>>[number]

function ListsPage() {
  const { user, isAdmin } = useMe()
  const act = useAction()
  const lists = useQuery(orpc.lists.list.queryOptions())

  return (
    <Page title="Листи со курсеви" subtitle="Курсеви што одат заедно, по ред.">
      <ErrorBox error={lists.error ?? act.error} />
      {user && (
        <form
          className="card mb-5 flex flex-wrap items-center gap-3"
          onSubmit={onForm((f) =>
            act.mutate(() =>
              client.lists.create({
                title: str(f, 'title'),
                isPublic: f.has('isPublic'),
                official: f.has('official'),
              }),
            ),
          )}
        >
          <input
            name="title"
            required
            placeholder="Наслов на нова листа"
            className="field !w-64"
          />
          {!user.isGuest && (
            <label className="text-sm">
              <input type="checkbox" name="isPublic" /> Јавна
            </label>
          )}
          {isAdmin && (
            <label className="text-sm">
              <input type="checkbox" name="official" /> Официјална
            </label>
          )}
          <Button type="submit">Направи листа</Button>
        </form>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {lists.data?.map((list) => (
          <ListCard key={list.id} list={list} />
        ))}
      </div>
      {lists.data?.length === 0 && <Empty>Сè уште нема листи.</Empty>}
    </Page>
  )
}

function ListCard({ list }: { list: List }) {
  const { user, isAdmin } = useMe()
  const act = useAction()
  const detail = useQuery(
    orpc.lists.get.queryOptions({ input: { id: list.id } }),
  )
  const followed = useQuery(orpc.me.lists.queryOptions({ enabled: !!user }))
  const editable = isAdmin || (!!user && list.ownerId === user.id)
  const all = useQuery(
    orpc.courses.list.queryOptions({ input: {}, enabled: editable }),
  )

  const follows = followed.data?.some((l) => l.id === list.id)
  const courses = detail.data?.courses ?? []
  const ids = courses.map((c) => c.id)
  const save = (courseIds: number[]) =>
    act.mutate(() => client.lists.setCourses({ id: list.id, courseIds }))

  return (
    <section className="card">
      <div className="mb-3 flex items-start gap-2">
        <div className="mr-auto">
          <h2 className="font-bold">{list.title}</h2>
          <div className="mt-1 flex gap-1.5">
            {!list.ownerId && <Badge>официјална</Badge>}
            <Badge tone={list.isPublic ? 'good' : 'warn'}>
              {list.isPublic ? 'јавна' : 'приватна'}
            </Badge>
          </div>
        </div>
        {user && (
          <Button
            small
            variant={follows ? undefined : 'primary'}
            onClick={() =>
              act.mutate(() =>
                follows
                  ? client.lists.unfollow({ id: list.id })
                  : client.lists.follow({ id: list.id }),
              )
            }
          >
            {follows ? 'Ја следиш ✓' : 'Следи'}
          </Button>
        )}
      </div>
      <ErrorBox error={act.error} />
      <ol className="space-y-1 text-sm">
        {courses.map((course, i) => (
          <li key={course.id} className="flex items-center gap-2">
            <span className="muted">{i + 1}.</span>
            <Link
              to="/courses/$courseId"
              params={{ courseId: String(course.id) }}
              className="link mr-auto"
            >
              {course.title}
            </Link>
            {editable && (
              <>
                <Button
                  small
                  disabled={i === 0}
                  onClick={() => {
                    const next = [...ids]
                    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
                    save(next)
                  }}
                >
                  ↑
                </Button>
                <Button
                  small
                  variant="danger"
                  onClick={() => save(ids.filter((id) => id !== course.id))}
                >
                  ✕
                </Button>
              </>
            )}
          </li>
        ))}
      </ol>
      {detail.data && !courses.length && (
        <p className="muted text-sm">Сè уште нема курсеви.</p>
      )}
      {editable && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--edge)] pt-3">
          <select
            aria-label="Додај курс"
            className="field !w-auto"
            value=""
            onChange={(e) => save([...ids, Number(e.target.value)])}
          >
            <option value="">Додај курс…</option>
            {all.data
              ?.filter((c) => !ids.includes(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
          <Button
            small
            onClick={() => {
              const title = prompt('Нов наслов', list.title)
              if (title) {
                act.mutate(() => client.lists.update({ id: list.id, title }))
              }
            }}
          >
            Преименувај
          </Button>
          {!user?.isGuest && (
            <Button
              small
              onClick={() =>
                act.mutate(() =>
                  client.lists.update({
                    id: list.id,
                    isPublic: !list.isPublic,
                  }),
                )
              }
            >
              Направи ја {list.isPublic ? 'приватна' : 'јавна'}
            </Button>
          )}
          <Button
            small
            variant="danger"
            onClick={() => {
              if (confirm(`Да се избрише „${list.title}“?`)) {
                act.mutate(() => client.lists.delete({ id: list.id }))
              }
            }}
          >
            Избриши
          </Button>
        </div>
      )}
    </section>
  )
}
