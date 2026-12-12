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
    await navigate({ to: '/courses' })
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <div className="card">
        <h1 className="mb-4 text-xl font-extrabold">
          {signUp ? 'Нова сметка' : 'Најава'}
        </h1>
        <form
          className="space-y-3"
          onSubmit={onForm((form) => void submit(form))}
        >
          {signUp && (
            <Field label="Име">
              <input name="name" required className="field" />
            </Field>
          )}
          <Field label="Е-пошта">
            <input name="email" type="email" required className="field" />
          </Field>
          <Field label="Лозинка">
            <input
              name="password"
              type="password"
              required
              minLength={8}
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
            {signUp ? 'Регистрирај се' : 'Најави се'}
          </Button>
        </form>
        <div className="my-4 border-t border-[var(--edge)] pt-4">
          <GuestButton
            className="btn w-full"
            onDone={() => navigate({ to: '/courses' })}
          />
        </div>
        <button
          type="button"
          className="link mt-4 cursor-pointer text-sm"
          onClick={() => setSignUp(!signUp)}
        >
          {signUp ? 'Веќе имам сметка' : 'Направи нова сметка'}
        </button>
      </div>
    </main>
  )
}
