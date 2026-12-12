import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import {
  Button,
  ErrorBox,
  Field,
  GuestButton,
  onForm,
  str,
} from '#/components/ui'
import { authClient } from '#/lib/auth-client'

export const Route = createFileRoute('/login')({ component: LoginPage })

const authErrors: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Погрешна е-пошта или лозинка.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Веќе постои сметка со оваа е-пошта.',
  PASSWORD_TOO_SHORT: 'Лозинката е прекратка.',
}

function LoginPage() {
  const [signUp, setSignUp] = useState(false)
  const [error, setError] = useState<{ message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const submit = async (form: FormData) => {
    setBusy(true)
    setError(null)
    const credentials = {
      email: str(form, 'email'),
      password: str(form, 'password'),
    }
    const result = signUp
      ? await authClient.signUp.email({
          ...credentials,
          name: str(form, 'name'),
        })
      : await authClient.signIn.email(credentials)
    setBusy(false)
    if (result.error) {
      setError({
        message:
          authErrors[result.error.code ?? ''] ??
          'Најавувањето не успеа. Обиди се повторно.',
      })
      return
    }
    await queryClient.resetQueries()
    await navigate({ to: '/' })
  }

  const tab = (value: boolean, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={signUp === value}
      onClick={() => {
        setSignUp(value)
        setError(null)
      }}
      className={`min-h-11 flex-1 cursor-pointer border-b-[3px] font-semibold ${signUp === value ? 'border-[var(--brand)]' : 'muted border-transparent'}`}
    >
      {label}
    </button>
  )

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <h1 className="font-book mb-6 text-3xl font-bold">Добредојде</h1>
      <div className="card">
        <div role="tablist" className="mb-5 flex border-b border-[var(--edge)]">
          {tab(false, 'Најава')}
          {tab(true, 'Нова сметка')}
        </div>
        <form
          className="space-y-4"
          onSubmit={onForm((form) => void submit(form))}
        >
          {signUp && (
            <Field label="Име">
              <input
                name="name"
                required
                autoComplete="name"
                className="field"
              />
            </Field>
          )}
          <Field label="Е-пошта">
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              className="field"
            />
          </Field>
          <Field label="Лозинка">
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={signUp ? 'new-password' : 'current-password'}
              className="field"
            />
          </Field>
          <ErrorBox error={error} />
          <Button
            type="submit"
            variant="primary"
            disabled={busy}
            className="w-full"
          >
            {signUp ? 'Направи сметка' : 'Најави се'}
          </Button>
        </form>
      </div>

      <section className="mt-8 text-center">
        <p className="muted mb-3 text-sm">
          Само сакаш да погледнеш? Пробај без сметка.
        </p>
        <GuestButton
          className="btn w-full"
          onDone={() => navigate({ to: '/' })}
        />
      </section>
    </main>
  )
}
