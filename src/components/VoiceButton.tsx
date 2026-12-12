// Records a spoken answer and hands back its text. The recording is not kept.
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { client } from '#/orpc/client'
import { Button, ErrorBox } from './ui'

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

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }

  const start = async () => {
    setDenied(null)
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
        transcribe.mutate(new File(chunks, name, { type }))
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

  return (
    <>
      <Button
        variant={recording ? 'danger' : undefined}
        disabled={transcribe.isPending}
        onClick={() => (recording ? stop() : void start())}
      >
        {recording
          ? `■ Стоп (${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')})`
          : transcribe.isPending
            ? 'Се претвора во текст…'
            : '🎤 Одговори со глас'}
      </Button>
      <ErrorBox error={denied ?? transcribe.error} />
    </>
  )
}
