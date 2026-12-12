// Records a spoken answer and hands back its text. The recording is sent once
// for speech recognition and is not kept; the learner can listen to it here.
import { useMutation } from '@tanstack/react-query'
import { Loader2, Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { client } from '#/orpc/client'
import { ErrorBox } from './ui'

const MAX_SECONDS = 120

export function VoiceButton({
  attemptId,
  questionId,
  onText,
  onBusy,
}: {
  attemptId: number
  questionId: number
  onText: (text: string) => void
  onBusy: (busy: boolean) => void
}) {
  const recorder = useRef<MediaRecorder | null>(null)
  const [seconds, setSeconds] = useState<number | null>(null)
  const [clip, setClip] = useState<string | null>(null)
  const [denied, setDenied] = useState<{ message: string } | null>(null)
  const recording = seconds !== null

  const transcribe = useMutation({
    mutationFn: (audio: File) =>
      client.attempts.transcribe({ id: attemptId, questionId, audio }),
    onSuccess: ({ text }) => onText(text),
  })
  useEffect(
    () => onBusy(recording || transcribe.isPending),
    [recording, transcribe.isPending],
  )
  useEffect(() => () => void (clip && URL.revokeObjectURL(clip)), [clip])

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }

  const start = async () => {
    setDenied(null)
    setClip(null)
    transcribe.reset()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const media = new MediaRecorder(stream)
      const chunks: Blob[] = []
      media.ondataavailable = (e) => chunks.push(e.data)
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        setSeconds(null)
        const type = media.mimeType
        const name = `answer.${type.includes('mp4') ? 'mp4' : 'webm'}`
        const file = new File(chunks, name, { type })
        setClip(URL.createObjectURL(file))
        transcribe.mutate(file)
      }
      media.start()
      recorder.current = media
      setSeconds(0)
    } catch {
      setDenied({
        message: 'Микрофонот не е достапен. Провери дали е дозволен.',
      })
    }
  }

  useEffect(() => {
    if (seconds === null) return
    if (seconds >= MAX_SECONDS) return stop()
    const timer = setTimeout(() => setSeconds(seconds + 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])
  // leaving the page releases the microphone
  useEffect(
    () => () => {
      const media = recorder.current
      if (media) {
        media.onstop = null
        media.stream.getTracks().forEach((track) => track.stop())
      }
    },
    [],
  )

  const time =
    seconds === null
      ? ''
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <div className="flex flex-wrap items-center gap-3">
      {recording ? (
        <button
          type="button"
          onClick={stop}
          className="btn border-[var(--bad)] text-[var(--bad)]"
        >
          <span
            className="anim-record h-2.5 w-2.5 rounded-full bg-[var(--bad)]"
            aria-hidden
          />
          Се снима {time}
          <Square size={16} fill="currentColor" aria-hidden />
          <span className="sr-only">Запри</span>
        </button>
      ) : transcribe.isPending ? (
        <span className="btn" aria-live="polite">
          <Loader2 size={18} className="animate-spin" aria-hidden />
          Се препознава говорот…
        </span>
      ) : (
        <button type="button" className="btn" onClick={() => void start()}>
          <Mic size={18} aria-hidden />
          {clip ? 'Сними пак' : 'Кажи го одговорот'}
        </button>
      )}
      {clip && !recording && (
        <audio
          controls
          src={clip}
          className="h-10 max-w-full"
          aria-label="Преслушај ја снимката"
        />
      )}
      <div className="w-full">
        <ErrorBox error={denied ?? transcribe.error} />
      </div>
    </div>
  )
}
