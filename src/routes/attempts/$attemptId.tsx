import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CornerDownRight,
  Loader2,
  Mic,
  Send,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CameraWatch } from '#/components/CameraWatch'
import { Cover } from '#/components/Cover'
import { VoiceButton } from '#/components/VoiceButton'
import {
  Badge,
  Button,
  ErrorBox,
  Page,
  SignInPrompt,
  useAction,
  useMe,
} from '#/components/ui'
import { ageOf, subjectStyle } from '#/lib/subjects'
import { client, orpc } from '#/orpc/client'

export const Route = createFileRoute('/attempts/$attemptId')({
  component: AttemptPage,
})

type Attempt = Awaited<ReturnType<typeof client.attempts.get>>
type Question = Attempt['questions'][number]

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
      <Page title="Вежба">
        <SignInPrompt to="ја видиш вежбата" />
      </Page>
    )
  }
  const data = attempt.data
  if (!data) {
    return (
      <Page title="Вежба">
        <ErrorBox error={attempt.error} />
        {!attempt.error && <p className="muted">Се вчитува…</p>}
      </Page>
    )
  }

  return (
    <Page
      age={ageOf(data.course.grade)}
      style={subjectStyle(data.course.subjectName)}
      kicker={`Вежба · ${data.course.title}`}
      title={data.test.title}
      back={{ to: `/tests/${data.test.id}`, label: 'За вежбата' }}
      cover={
        <div className="w-14 sm:w-16">
          <Cover
            subject={data.course.subjectName}
            grade={data.course.grade}
            size="sm"
          />
        </div>
      }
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

/** The conversation so far: the learner's answers and follow-up questions. */
function Thread({
  question,
  pending,
}: {
  question: Question
  pending?: string
}) {
  if (!question.turns.length && !pending) return null
  return (
    <ol className="mt-6 space-y-4" aria-live="polite">
      {question.turns.map((turn, i) =>
        turn.role === 'student' ? (
          <li key={i} className="thread-answer">
            <p className="kicker mb-1 flex items-center gap-1.5">
              Твојот одговор
              {turn.spoken && <Mic size={13} aria-label="изговорен" />}
            </p>
            <p className="font-book text-lg whitespace-pre-wrap">{turn.text}</p>
          </li>
        ) : (
          <li key={i} className="thread-question">
            <p className="kicker mb-1 flex items-center gap-1.5 text-[var(--subject-ink)]">
              <CornerDownRight size={14} aria-hidden /> Дополнително прашање
            </p>
            <p className="text-lg font-semibold">{turn.text}</p>
          </li>
        ),
      )}
      {pending && (
        <>
          <li className="thread-answer opacity-70">
            <p className="kicker mb-1">Твојот одговор</p>
            <p className="font-book text-lg whitespace-pre-wrap">{pending}</p>
          </li>
          <li className="muted flex items-center gap-2">
            <Loader2 size={18} className="animate-spin" aria-hidden /> Се
            проверува одговорот…
          </li>
        </>
      )}
    </ol>
  )
}

function Grade({ question }: { question: Question }) {
  const result = question.result!
  return (
    <div className="anim-rise mt-6 rounded-lg border border-[var(--edge)] bg-[var(--sunk)] p-5">
      <p className="flex items-baseline gap-2">
        <span className="font-book text-3xl font-bold">{result.points}</span>
        <span className="muted">од {question.points} поени</span>
      </p>
      <ul className="mt-4 space-y-3">
        {question.criteria.map((c) => {
          const score = result.criteria.find((s) => s.criterionId === c.id)
          if (!score) return null
          return (
            <li key={c.id}>
              <div className="flex items-center justify-between gap-3 text-sm font-semibold">
                {c.name}
                <span>
                  {score.points}/{c.maxPoints}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--edge)]">
                <div
                  className="h-full bg-[var(--subject)]"
                  style={{
                    width: `${((score.points ?? 0) / c.maxPoints) * 100}%`,
                  }}
                />
              </div>
              {score.comment && (
                <p className="muted mt-1 text-sm">{score.comment}</p>
              )}
            </li>
          )
        })}
      </ul>
      {result.feedback && (
        <p className="mt-4 border-t border-[var(--edge)] pt-4">
          {result.feedback}
        </p>
      )}
    </div>
  )
}

/** One question: its conversation and, while open, the answer box. */
function QuestionCard({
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
  const young = ageOf(attempt.course.grade) === 'young'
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
  const followUp = question.turns.at(-1)?.role === 'ai'

  return (
    <section>
      <p className="kicker text-[var(--subject-ink)]">
        Прашање {number} од {attempt.questions.length} · {question.points} поени
      </p>
      <h2 className="font-book mt-1 text-2xl leading-snug font-bold sm:text-3xl">
        {question.prompt}
      </h2>

      <Thread
        question={question}
        pending={reply.isPending ? reply.variables : undefined}
      />
      {question.result && <Grade question={question} />}

      {open && !reply.isPending && (
        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <label
            className="mb-2 block font-semibold"
            htmlFor={`answer-${question.id}`}
          >
            {followUp
              ? 'Одговори на дополнителното прашање'
              : young
                ? 'Твојот одговор'
                : 'Напиши го одговорот или кажи го со глас'}
          </label>
          <textarea
            id={`answer-${question.id}`}
            rows={followUp ? 3 : 6}
            className="field font-book !text-lg leading-relaxed"
            placeholder={young ? 'Пишувај тука…' : 'Одговори со свои зборови…'}
            value={draft}
            onChange={(e) => change(e.target.value)}
          />
          <p className="muted mt-1 text-sm">
            {words(draft)} зборови
            {!question.turns.length && question.minWords && !young
              ? ` · препорачано ${question.minWords}–${question.maxWords ?? '…'}`
              : ''}{' '}
            ·{' '}
            {question.triesLeft === 1
              ? 'последен одговор'
              : `уште ${question.triesLeft} одговори`}
          </p>
          {spoken.current && draft && (
            <p className="mt-1 text-sm font-semibold text-[var(--warn)]">
              Провери го препознаениот текст пред да го испратиш.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <VoiceButton
              attemptId={attempt.id}
              questionId={question.id}
              onBusy={setListening}
              onText={(text) => {
                spoken.current = true
                change([current.current, text].filter(Boolean).join(' '))
              }}
            />
            <Button
              type="submit"
              variant="primary"
              large
              disabled={!draft.trim() || listening}
            >
              Испрати одговор <Send size={18} aria-hidden />
            </Button>
          </div>
        </form>
      )}
      <ErrorBox error={reply.error} />
    </section>
  )
}

function Writing({ attempt }: { attempt: Attempt }) {
  const act = useAction()
  const [now, setNow] = useState(() => Date.now())
  const unsent = useRef(new Map<number, string>())
  const questions = attempt.questions
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      questions.findIndex((q) => !q.result),
    ),
  )
  const question = questions[index]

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
    <div className="grid gap-10 lg:grid-cols-[1fr_17rem]">
      <div className="min-w-0 max-w-3xl">
        {questions.length > 1 && (
          <nav aria-label="Прашања" className="mb-6 flex flex-wrap gap-2">
            {questions.map((q, i) => (
              <button
                key={q.id}
                type="button"
                className="chip"
                aria-pressed={i === index}
                aria-label={`Прашање ${i + 1}${q.result ? ', оценето' : ''}`}
                onClick={() => setIndex(i)}
              >
                {q.result ? <Check size={16} aria-hidden /> : i + 1}
              </button>
            ))}
          </nav>
        )}
        <QuestionCard
          key={question.id}
          attempt={attempt}
          question={question}
          number={index + 1}
          onDraft={(text) => unsent.current.set(question.id, text)}
        />
        <div className="mt-6 flex flex-wrap gap-3">
          {index > 0 && (
            <Button onClick={() => setIndex(index - 1)}>
              <ArrowLeft size={18} aria-hidden /> Претходно
            </Button>
          )}
          {index < questions.length - 1 && (
            <Button onClick={() => setIndex(index + 1)}>
              Следно прашање <ArrowRight size={18} aria-hidden />
            </Button>
          )}
        </div>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        {left !== null && (
          <p
            className={`font-book text-2xl font-bold tabular-nums ${left < 60 ? 'text-[var(--bad)]' : ''}`}
            aria-label={`Преостанато време: ${Math.floor(left / 60)} минути`}
          >
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            <span className="muted ml-2 font-sans text-sm font-normal">
              преостанато
            </span>
          </p>
        )}
        <CameraWatch />
        <ErrorBox error={act.error} />
        <Button
          className="w-full"
          disabled={act.isPending}
          onClick={() => {
            if (confirm('Да заврши вежбата сега и да се оцени?')) submit()
          }}
        >
          Заврши ја вежбата
        </Button>
      </aside>
    </div>
  )
}

function Result({ attempt }: { attempt: Attempt }) {
  const graded = attempt.status === 'graded'
  return (
    <div className="max-w-3xl">
      <section
        className="mb-10 border-b border-[var(--edge)] pb-8"
        aria-live="polite"
      >
        {graded ? (
          <>
            <p className="flex items-baseline gap-3">
              <span className="font-book text-6xl font-bold">
                {attempt.score}
              </span>
              <span className="muted text-xl">од {attempt.maxScore} поени</span>
            </p>
            <p className="mt-3">
              <Badge tone={attempt.passed ? 'good' : 'bad'}>
                {attempt.passed ? 'Положена вежба' : 'Не е положена'}
              </Badge>
            </p>
          </>
        ) : (
          <p className="flex items-center gap-2 text-lg font-semibold">
            <Loader2 size={20} className="animate-spin" aria-hidden />
            Одговорите се оценуваат…
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/courses/$courseId"
            params={{ courseId: String(attempt.test.courseId) }}
            search={
              attempt.test.lessonId ? { lesson: attempt.test.lessonId } : {}
            }
            className="btn btn-primary"
          >
            Назад кон лекцијата <ArrowRight size={18} aria-hidden />
          </Link>
          <Link
            to="/tests/$testId"
            params={{ testId: String(attempt.test.id) }}
            className="btn"
          >
            Обиди се повторно
          </Link>
        </div>
      </section>
      <div className="space-y-12">
        {attempt.questions.map((q, i) => (
          <QuestionCard
            key={q.id}
            attempt={attempt}
            question={q}
            number={i + 1}
          />
        ))}
      </div>
    </div>
  )
}
