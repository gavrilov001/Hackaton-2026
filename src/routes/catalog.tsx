import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import {
  Button,
  ErrorBox,
  Page,
  onForm,
  str,
  useAction,
  useMe,
} from '#/components/ui'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/catalog')({ component: CatalogPage })

function CatalogPage() {
  const subjects = useQuery(orpc.subjects.list.queryOptions())
  const categories = useQuery(orpc.categories.list.queryOptions())

  return (
    <Page title="Каталог" subtitle="Како се организирани курсевите.">
      <div className="grid gap-4 md:grid-cols-2">
        <Names
          title="Предмети"
          rows={subjects.data}
          error={subjects.error}
          create={(name) => client.subjects.create({ name })}
          rename={(id, name) => client.subjects.update({ id, name })}
          remove={(id) => client.subjects.delete({ id })}
        />
        <Names
          title="Категории"
          rows={categories.data}
          error={categories.error}
          create={(name) => client.categories.create({ name })}
          rename={(id, name) => client.categories.update({ id, name })}
          remove={(id) => client.categories.delete({ id })}
        />
      </div>
    </Page>
  )
}

function Names(props: {
  title: string
  rows?: { id: number; name: string }[]
  error: unknown
  create: (name: string) => Promise<unknown>
  rename: (id: number, name: string) => Promise<unknown>
  remove: (id: number) => Promise<unknown>
}) {
  const { isAdmin } = useMe()
  const act = useAction()
  return (
    <section className="card">
      <h2 className="mb-3 font-bold">{props.title}</h2>
      <ErrorBox error={props.error ?? act.error} />
      {isAdmin && (
        <form
          className="mb-3 flex gap-2"
          onSubmit={onForm((f) =>
            act.mutate(() => props.create(str(f, 'name'))),
          )}
        >
          <input name="name" required placeholder="Име" className="field" />
          <Button type="submit">Додај</Button>
        </form>
      )}
      {props.rows?.map((row) => (
        <div
          key={row.id}
          className="flex items-center gap-2 border-t border-[var(--edge)] py-2 text-sm"
        >
          <span className="mr-auto">{row.name}</span>
          {isAdmin && (
            <>
              <Button
                small
                onClick={() => {
                  const name = prompt('Ново име', row.name)
                  if (name) act.mutate(() => props.rename(row.id, name))
                }}
              >
                Преименувај
              </Button>
              <Button
                small
                variant="danger"
                onClick={() => {
                  if (confirm(`Да се избрише „${row.name}“?`)) {
                    act.mutate(() => props.remove(row.id))
                  }
                }}
              >
                Избриши
              </Button>
            </>
          )}
        </div>
      ))}
      {props.rows?.length === 0 && <p className="muted">Сè уште нема ништо.</p>}
    </section>
  )
}
