// Building blocks shared by the app's pages.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useRouterState } from '@tanstack/react-router'
import { ArrowLeft, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ComponentProps, FormEvent, ReactNode } from 'react'
import { authClient } from '#/lib/auth-client'
import { orpc } from '#/orpc/client'

export function Button({
  variant,
  small,
  large,
  className = '',
  ...props
}: ComponentProps<'button'> & {
  variant?: 'primary' | 'danger' | 'ghost'
  small?: boolean
  large?: boolean
}) {
  return (
    <button
      type="button"
      {...props}
      className={`btn ${variant ? `btn-${variant}` : ''} ${small ? 'btn-sm' : ''} ${large ? 'btn-lg' : ''} ${className}`}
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
  return (
    <div className="rounded-lg border border-dashed border-[var(--edge-strong)] p-6 text-center text-[var(--muted-text)]">
      {children}
    </div>
  )
}

/** Progress in the subject's colour; only shown with saved data. */
export function ProgressBar({
  done,
  total,
  className = '',
}: {
  done: number
  total: number
  className?: string
}) {
  const percent = total ? Math.round((done / total) * 100) : 0
  return (
    <div className={className}>
      <div
        className="h-2 overflow-hidden rounded-full bg-[var(--sunk)]"
        role="progressbar"
        aria-valuenow={done}
        aria-valuemax={total}
        aria-label="Завршени лекции"
      >
        <div
          className="h-full rounded-full bg-[var(--subject)] transition-[width] duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="muted mt-1.5 text-sm">
        {done === total && total
          ? `Сите ${total} лекции се завршени`
          : `${done} од ${total} лекции`}
      </div>
    </div>
  )
}

/** Shows lesson text, turning `##` lines into subheadings. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="lesson-text">
      {text.split(/\n(?=#{2,6} )|\n\n/).map((block, i) => {
        const heading = block.match(/^#{2,6} (.+)\n?([\s\S]*)$/)
        return heading ? (
          <div key={i}>
            <h3 className="mt-8 mb-2 uppercase">{heading[1]}</h3>
            <p className="whitespace-pre-line">{heading[2].trim()}</p>
          </div>
        ) : (
          <p key={i} className="mb-4 whitespace-pre-line">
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
  const ours = /[Ѐ-ӿ]/.test(message ?? '')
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
  // A signed-out visitor gets 401; store that as `null` so the query keeps data
  // and does not drop back to `pending` (which unmounted and refetched in a loop).
  const base = orpc.me.profile.queryOptions({ retry: false })
  const me = useQuery({
    ...base,
    queryFn: async (ctx) => {
      try {
        return await base.queryFn!(ctx)
      } catch (e) {
        if ((e as { status?: number }).status === 401) return null
        throw e
      }
    },
  })
  const user = me.isError ? null : (me.data ?? null)
  const isAdmin = user?.role === 'admin'
  return {
    user,
    pending: me.isPending,
    isAdmin,
    isGuest: !!user?.isGuest,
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

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="muted inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold no-underline hover:text-[var(--text)]"
    >
      <ArrowLeft size={16} aria-hidden /> {label}
    </Link>
  )
}

export function Page({
  title,
  kicker,
  subtitle,
  actions,
  back,
  cover,
  age,
  style,
  children,
}: {
  title: ReactNode
  kicker?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  back?: { to: string; label: string }
  cover?: ReactNode
  age?: 'young' | 'older'
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <main
      data-age={age}
      style={style}
      className="mx-auto w-full max-w-6xl px-4 pt-4 pb-16 sm:px-6"
    >
      {back && <BackLink {...back} />}
      <header className="mt-2 mb-8 flex flex-wrap items-end gap-x-5 gap-y-3">
        {cover}
        <div className="mr-auto min-w-0">
          {kicker && <p className="kicker mb-1">{kicker}</p>}
          <h1 className="font-book text-3xl font-bold tracking-tight sm:text-4xl">
            {title}
          </h1>
          {subtitle && (
            <div className="muted mt-2 max-w-2xl text-base">{subtitle}</div>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </main>
  )
}

/** Signs a visitor in without any typing. */
export function GuestButton({
  className = 'btn btn-primary',
  label = 'Продолжи како гостин',
  onDone,
}: {
  className?: string
  label?: string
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
        {label}
      </button>
      <ErrorBox error={guest.error} />
    </>
  )
}

export function SignInPrompt({ to }: { to: string }) {
  return (
    <div className="card text-center">
      <p className="mb-4 font-semibold">Најави се за да {to}.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <GuestButton />
        <Link to="/login" className="btn">
          Најави се
        </Link>
      </div>
    </div>
  )
}

/** A button that opens a small list of actions. */
export function Menu({
  label,
  icon,
  children,
}: {
  label: ReactNode
  icon?: ReactNode
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const path = useRouterState({ select: (s) => s.location.pathname })
  useEffect(() => setOpen(false), [path])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
      >
        {icon}
        {label}
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && <div className="menu">{children(() => setOpen(false))}</div>}
    </div>
  )
}
