import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Cover } from '#/components/Cover'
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
import { gradeLabel } from '#/lib/labels'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/lists')({ component: ListsPage })

type List = Awaited<ReturnType<typeof client.lists.list>>[number]

function ListsPage() {
  const { user, isAdmin, isGuest } = useMe()
  const act = useAction()
  const [creating, setCreating] = useState(false)
  const lists = useQuery(orpc.lists.list.queryOptions())

  return (
    <Page
      title="Листи"
      subtitle="Збирки предмети што одат заедно. Следи ја збирката за твоето одделение."
      actions={
        user && (
          <Button
            onClick={() => setCreating(!creating)}
            aria-expanded={creating}
          >
            <Plus size={18} aria-hidden /> Нова листа
          </Button>
        )
      }
    >
      <ErrorBox error={lists.error ?? act.error} />
      {user && creating && (
        <form
          className="card mb-8 flex max-w-2xl flex-wrap items-end gap-3"
          onSubmit={onForm((f) =>
            act.mutate(async () => {
              await client.lists.create({
                title: str(f, 'title'),
                isPublic: f.has('isPublic'),
                official: f.has('official'),
              })
              setCreating(false)
            }),
          )}
        >
          <label className="min-w-56 flex-1 text-sm">
            <span className="mb-1 block font-semibold">Наслов</span>
            <input name="title" required autoFocus className="field" />
          </label>
          {!isGuest && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="isPublic" /> Јавна
            </label>
          )}
          {isAdmin && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="official" /> Официјална
            </label>
          )}
          <Button type="submit" variant="primary">
            Направи листа
          </Button>
        </form>
      )}
      <div className="space-y-6">
        {lists.data?.map((list) => (
          <Collection key={list.id} list={list} />
        ))}
      </div>
      {lists.data?.length === 0 && <Empty>Сè уште нема листи.</Empty>}
    </Page>
  )
}

function Collection({ list }: { list: List }) {
  const { user, isAdmin, isGuest } = useMe()
  const act = useAction()
  const [editing, setEditing] = useState(false)
  const detail = useQuery(
    orpc.lists.get.queryOptions({ input: { id: list.id } }),
  )
  const followed = useQuery(orpc.me.lists.queryOptions({ enabled: !!user }))
  const editable = isAdmin || (!!user && list.ownerId === user.id)
  const all = useQuery(
    orpc.courses.list.queryOptions({ input: {}, enabled: editing }),
  )

  const follows = followed.data?.some((l) => l.id === list.id)
  const courses = detail.data?.courses ?? []
  const ids = courses.map((c) => c.id)
  const save = (courseIds: number[]) =>
    act.mutate(() => client.lists.setCourses({ id: list.id, courseIds }))

  return (
    <section className="grid gap-6 border-b border-[var(--edge)] pb-6 sm:grid-cols-[9rem_1fr]">
      <div className="relative h-36 w-32">
        {courses.length === 0 && (
          <Cover subject="" size="sm" className="!w-24" />
        )}
        {courses.slice(0, 3).map((c, i) => (
          <div
            key={c.id}
            className="absolute top-0 w-24"
            style={{
              left: `${i * 14}px`,
              transform: `rotate(${(i - 1) * 3}deg)`,
              zIndex: 3 - i,
            }}
          >
            <Cover subject={c.subjectName} size="sm" className="!w-24" />
          </div>
        ))}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-start gap-3">
          <div className="mr-auto">
            <h2 className="font-book text-2xl font-bold">{list.title}</h2>
            <p className="muted mt-1 flex flex-wrap items-center gap-2 text-sm">
              {courses.length === 1
                ? '1 предмет'
                : `${courses.length} предмети`}
              {!list.ownerId && <Badge>официјална збирка</Badge>}
              {list.ownerId && !list.isPublic && <Badge>само за тебе</Badge>}
            </p>
          </div>
          {user && !editable && (
            <Button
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
          {editable && (
            <Button small variant="ghost" onClick={() => setEditing(!editing)}>
              {editing ? 'Готово' : 'Уреди'}
            </Button>
          )}
        </div>
        <ErrorBox error={act.error} />
        <ol className="mt-4">
          {courses.map((course, i) => (
            <li
              key={course.id}
              className="flex min-h-12 items-center gap-3 border-t border-[var(--edge)]"
            >
              <span className="font-book muted w-5">{i + 1}</span>
              <Link
                to="/courses/$courseId"
                params={{ courseId: String(course.id) }}
                className="mr-auto font-semibold text-[var(--text)] no-underline hover:underline"
              >
                {course.title}
                <span className="muted ml-2 text-sm font-normal">
                  {gradeLabel(course.grade)}
                </span>
              </Link>
              {editing && (
                <>
                  <Button
                    small
                    disabled={i === 0}
                    aria-label="Помести нагоре"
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
                    aria-label="Отстрани од листата"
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
          <p className="muted text-sm">Сè уште нема предмети.</p>
        )}
        {editing && (
          <div className="mt-4 flex flex-wrap gap-2">
            <select
              aria-label="Додај предмет"
              className="field !w-auto"
              value=""
              onChange={(e) => save([...ids, Number(e.target.value)])}
            >
              <option value="">Додај предмет…</option>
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
            {!isGuest && (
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
      </div>
    </section>
  )
}
