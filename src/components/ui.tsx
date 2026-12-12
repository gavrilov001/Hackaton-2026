// Building blocks shared by the app's pages.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ComponentProps, FormEvent, ReactNode } from 'react'
import { authClient } from '#/lib/auth-client'
import { orpc } from '#/orpc/client'

export function Button({
  variant,
  small,
  className = '',
  ...props
}: ComponentProps<'button'> & {
  variant?: 'primary' | 'danger'
  small?: boolean
}) {
  return (
    <button
      type="button"
      {...props}
      className={`btn ${variant ? `btn-${variant}` : ''} ${small ? 'btn-sm' : ''} ${className}`}
    />
  )
}

export function Badge({
  tone,
  children,
}: {
  tone?: 'good' | 'warn' | 'bad'
  children: ReactNode
}) {
  return (
    <span className={`badge ${tone ? `badge-${tone}` : ''}`}>{children}</span>
  )
}

export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
    </label>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card muted text-center">{children}</div>
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const percent = total ? Math.round((done / total) * 100) : 0
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--edge)]">
        <div
          className="h-full rounded-full bg-[var(--brand)]"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="muted mt-1 text-xs">
        {done} од {total} лекции · {percent}%
      </div>
    </div>
  )
}

/** Shows lesson text, turning `##` lines into subheadings. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="leading-relaxed">
      {text.split(/\n(?=#{2,6} )|\n\n/).map((block, i) => {
        const heading = block.match(/^#{2,6} (.+)\n?([\s\S]*)$/)
        return heading ? (
          <div key={i}>
            <h3 className="mt-5 mb-2 font-bold">{heading[1]}</h3>
            <p className="whitespace-pre-line">{heading[2].trim()}</p>
          </div>
        ) : (
          <p key={i} className="mb-3 whitespace-pre-line">
            {block}
          </p>
        )
      })}
    </div>
  )
}

/** The message, plus the field errors when input validation fails. */
export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null
  const { message, data } = error as {
    message?: string
    data?: { issues?: { message: string; path?: string[] }[] }
  }
  // messages that are not ours (network, library) are in English: replace them
  const ours = /[\u0400-\u04ff]/.test(message ?? '')
  const text = ours
    ? message
    : data?.issues
      ? 'Провери ги внесените податоци.'
      : 'Нешто тргна наопаку. Обиди се повторно.'
  return (
    <div
      role="alert"
      className="my-3 rounded-lg border border-[var(--bad)] p-3 text-sm text-[var(--bad)]"
    >
      {text}
      {data?.issues?.map((issue) => (
        <div key={`${issue.path?.join('.')} ${issue.message}`}>
          {issue.message}
        </div>
      ))}
    </div>
  )
}

/** Runs any API call, then reloads what is on screen. */
export function useAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (call: () => Promise<unknown>) => call(),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export function useMe() {
  const me = useQuery(orpc.me.profile.queryOptions({ retry: false }))
  const user = me.isError ? null : (me.data ?? null)
  const isAdmin = user?.role === 'admin'
  return {
    user,
    pending: me.isPending,
    isAdmin,
  }
}

/** Submit handler that hands over the form's values. */
export const onForm =
  (handle: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    handle(new FormData(event.currentTarget))
  }

export const str = (form: FormData, name: string) =>
  String(form.get(name) ?? '').trim()

export function Page({
  title,
  subtitle,
  actions,
  back,
  children,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  back?: { to: string; label: string }
  children: ReactNode
}) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      {back && (
        <Link to={back.to} className="link text-sm">
          ← {back.label}
        </Link>
      )}
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <div className="muted mt-1 text-sm">{subtitle}</div>}
        </div>
        {actions}
      </div>
      {children}
    </main>
  )
}

/** Signs a visitor in without any typing. */
export function GuestButton({
  className = 'btn btn-primary',
  onDone,
}: {
  className?: string
  onDone?: () => unknown
}) {
  const queryClient = useQueryClient()
  const guest = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signIn.anonymous()
      if (error) throw new Error('Не успеа. Обиди се повторно.')
      await queryClient.resetQueries()
      await onDone?.()
    },
  })
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={guest.isPending}
        onClick={() => guest.mutate()}
      >
        Продолжи како гостин
      </button>
      <ErrorBox error={guest.error} />
    </>
  )
}

export function SignInPrompt({ to }: { to: string }) {
  return (
    <Empty>
      <p className="mb-3">Најави се за да {to}.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <GuestButton />
        <Link to="/login" className="btn">
          Најави се
        </Link>
      </div>
    </Empty>
  )
}
