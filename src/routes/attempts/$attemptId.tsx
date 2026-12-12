import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Badge,
  Button,
  ErrorBox,
  Page,
  SignInPrompt,
  useAction,
  useMe,
} from '#/components/ui'
import { CameraWatch } from '#/components/CameraWatch'
import { VoiceButton } from '#/components/VoiceButton'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/attempts/$attemptId')({
  component: AttemptPage,
})

type Attempt = Awaited<ReturnType<typeof client.attempts.get>>

function AttemptPage() {
  const attemptId = Number(Route.useParams().attemptId)
  const { user, pending } = useMe()
  const attempt = useQuery(
    orpc.attempts.get.queryOptions({
      input: { id: attemptId },
      enabled: !!user,
      // wait for the AI to finish
      refetchInterval: (query) =>
        query.state.data?.status === 'submitted' ? 2000 : false,
    }),
  )

  if (!pending && !user) {
    return (
      <Page title="Тест">
        <SignInPrompt to="го видиш обидот" />
      </Page>
    )
  }
  const data = attempt.data
  if (!data) {
    return (
      <Page title="Тест">
        <ErrorBox error={attempt.error} />
        {!attempt.error && <p className="muted">Се вчитува…</p>}
      </Page>
    )
  }

  return (
    <Page
      title={data.test.title}
      back={{ to: `/tests/${data.test.id}`, label: 'Назад кон тестот' }}
    >
      {data.status === 'in_progress' ? (
        <Writing key={data.id} attempt={data} />
      ) : (
        <Result attempt={data} />
      )}
    </Page>
  )
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length

type Question = Attempt['questions'][number]

/** Text typed but not sent yet survives a reload. */
function useDraft(attemptId: number, questionId: number) {
  const key = `draft-${attemptId}-${questionId}`
  const [draft, setDraft] = useState(() => sessionStorage.getItem(key) ?? '')
  return [
    draft,
    (text: string) => {
      sessionStorage.setItem(key, text)
      setDraft(text)
    },
  ] as const
}

function Bubble({
  role,
  children,
}: {
  role: 'student' | 'ai'
  children: ReactNode
}) {
  return (
    <div className={role === 'student' ? 'flex justify-end' : 'flex'}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap ${role === 'student' ? 'bg-[var(--brand-soft)]' : 'border border-[var(--edge)] bg-[var(--bg)]'}`}
      >
        {children}
      </div>
    </div>
  )
}

function Grade({ question }: { question: Question }) {
  const result = question.result!
  return (
    <div className="mt-4 border-t border-[var(--edge)] pt-3 text-sm">
      <p className="mb-2 font-bold">
        Оценка: {result.points}/{question.points}
      </p>
      {question.criteria.map((c) => {
        const score = result.criteria.find((s) => s.criterionId === c.id)
        return (
          score && (
            <p key={c.id} className="mb-1">
              <strong>
                {c.name}: {score.points}/{c.maxPoints}
              </strong>{' '}
              <span className="muted">{score.comment}</span>
            </p>
          )
        )
      })}
      <p className="mt-2">{result.feedback}</p>
    </div>
  )
}

/** The conversation about one question; `onDraft` is set while it is open. */
function Chat({
  attempt,
  question,
  number,
  onDraft,
}: {
  attempt: Attempt
  question: Question
  number: number
  onDraft?: (text: string) => void
}) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useDraft(attempt.id, question.id)
  const change = (text: string) => {
    setDraft(text)
    onDraft?.(text)
  }
  useEffect(() => {
    onDraft?.(draft) // text restored after a reload
  }, [])
  // dictation finishes later: add to what is in the box by then
  const current = useRef(draft)
  current.current = draft
  const spoken = useRef(false)
  const [listening, setListening] = useState(false)

  const reply = useMutation({
    mutationFn: (text: string) =>
      client.attempts.reply({
        id: attempt.id,
        questionId: question.id,
        text,
        spoken: spoken.current,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries()
      spoken.current = false
      change('')
    },
    // the reply may have failed because the attempt changed meanwhile
    onError: () => queryClient.invalidateQueries(),
  })
  const open = !!onDraft && !question.result
  const send = () => {
    if (draft.trim() && !reply.isPending && !listening) {
      reply.mutate(draft.trim())
    }
  }

  return (
    <div className="card">
      <h2 className="font-bold">
        {number}. {question.prompt}
      </h2>
      <p className="muted mt-1 text-xs">
        {question.points} поени ·{' '}
        {question.criteria.map((c) => `${c.name} ${c.maxPoints}`).join(', ')}
      </p>

      <div className="mt-4 space-y-2" aria-live="polite">
        {question.turns.map((turn, i) => (
          <Bubble key={i} role={turn.role}>
            {turn.text}
          </Bubble>
        ))}
        {reply.isPending && (
          <>
            <Bubble role="student">{reply.variables}</Bubble>
            <Bubble role="ai">
              <span className="animate-pulse">Размислувам…</span>
            </Bubble>
          </>
        )}
      </div>

      {question.result && <Grade question={question} />}
      {open && !reply.isPending && (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <textarea
            aria-label={question.prompt}
            rows={question.turns.length ? 3 : 6}
            className="field"
            placeholder={
              question.turns.length
                ? 'Одговори на прашањето…'
                : 'Напиши го твојот одговор…'
            }
            value={draft}
            onChange={(e) => change(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              disabled={!draft.trim() || listening}
            >
              Испрати
            </Button>
            <VoiceButton
              attemptId={attempt.id}
              questionId={question.id}
              onBusy={setListening}
              onText={(text) => {
                spoken.current = true
                change([current.current, text].filter(Boolean).join(' '))
              }}
            />
            <span className="muted text-xs">
              Зборови: {words(draft)}
              {!question.turns.length && question.minWords
                ? ` · препорачано ${question.minWords}–${question.maxWords ?? '…'}`
                : ''}{' '}
              · уште {question.triesLeft}{' '}
              {question.triesLeft === 1 ? 'одговор' : 'одговори'}
            </span>
          </div>
          {spoken.current && draft && (
            <p className="muted mt-2 text-xs">
              Провери го препознаениот текст пред да го испратиш.
            </p>
          )}
        </form>
      )}
      <ErrorBox error={reply.error} />
    </div>
  )
}

function Writing({ attempt }: { attempt: Attempt }) {
  const act = useAction()
  const [now, setNow] = useState(() => Date.now())
  const unsent = useRef(new Map<number, string>())

  const submit = () =>
    act.mutate(() =>
      client.attempts.submit({
        id: attempt.id,
        answers: [...unsent.current].map(([questionId, text]) => ({
          questionId,
          text,
        })),
      }),
    )

  const end = attempt.deadline ? new Date(attempt.deadline).getTime() : null
  useEffect(() => {
    if (!end) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [end])
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : null
  useEffect(() => {
    if (left === 0 && act.isIdle) submit()
  }, [left])

  return (
    <div className="space-y-4">
      <p className="muted text-sm">
        Одговори со свои зборови. Ако нешто недостасува, ќе добиеш дополнително
        прашање, а потоа и оценка.
      </p>
      <CameraWatch />
      {left !== null && (
        <div className="sticky top-16 z-10 rounded-lg bg-[var(--bg)] py-2">
          <Badge tone={left < 60 ? 'bad' : 'warn'}>
            Уште {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </Badge>
        </div>
      )}
      {attempt.questions.map((q, i) => (
        <Chat
          key={q.id}
          attempt={attempt}
          question={q}
          number={i + 1}
          onDraft={(text) => unsent.current.set(q.id, text)}
        />
      ))}
      <ErrorBox error={act.error} />
      <Button
        disabled={act.isPending}
        onClick={() => {
          if (confirm('Да заврши тестот сега и да се оцени?')) submit()
        }}
      >
        Заврши го тестот
      </Button>
    </div>
  )
}

function Result({ attempt }: { attempt: Attempt }) {
  return (
    <div className="space-y-4">
      <div className="card text-center">
        {attempt.status === 'graded' ? (
          <>
            <div className="text-4xl font-extrabold">
              {attempt.score}
              <span className="muted text-xl">/{attempt.maxScore}</span>
            </div>
            <div className="mt-2">
              <Badge tone={attempt.passed ? 'good' : 'bad'}>
                {attempt.passed ? 'Положен' : 'Неположен'}
              </Badge>
            </div>
          </>
        ) : (
          <>
            <p className="animate-pulse font-semibold">
              Одговорите се оценуваат…
            </p>
            <p className="muted mt-2 text-sm">
              Обично трае кратко. Ако оценувањето не успее, ќе се повтори само.
            </p>
          </>
        )}
      </div>

      {attempt.questions.map((q, i) => (
        <Chat key={q.id} attempt={attempt} question={q} number={i + 1} />
      ))}
      <Link
        to="/courses/$courseId"
        params={{ courseId: String(attempt.test.courseId) }}
        className="btn"
      >
        Назад кон курсот
      </Link>
    </div>
  )
}
