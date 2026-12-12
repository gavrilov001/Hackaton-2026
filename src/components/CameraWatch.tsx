// Warns the learner who leaves the camera's view or turns away. The picture is
// analysed in the browser: nothing is recorded, sent or saved.
import type { FaceDetector } from '@mediapipe/tasks-vision'
import { useEffect, useRef, useState } from 'react'
import { Button } from './ui'

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
const MODEL = '/mediapipe/blaze_face_short_range.tflite'
const PATIENCE_MS = 3000 // a short glance away is fine

const warnings = {
  gone: 'Не те гледам. Врати се пред камерата.',
  many: 'Пред камерата треба да си само ти.',
  turned: 'Гледај кон екранот.',
}
type Problem = keyof typeof warnings

type Point = { x: number; y: number }

/** Judges the head position from the eyes, nose, mouth and ears. */
function problemWith(faces: { keypoints: Point[] }[]): Problem | null {
  if (!faces.length) return 'gone'
  if (faces.length > 1) return 'many'
  const [right, left, nose, mouth, rightEar, leftEar] = faces[0].keypoints
  // facing forward, the nose is halfway between the ears
  const sideways =
    Math.abs(nose.x - (rightEar.x + leftEar.x) / 2) /
    Math.abs(leftEar.x - rightEar.x)
  const eyesY = (right.y + left.y) / 2
  const down = (nose.y - eyesY) / (mouth.y - eyesY)
  return sideways > 0.22 || down > 0.9 || down < 0.2 ? 'turned' : null
}

export function CameraWatch() {
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'off' | 'starting' | 'on' | 'failed'>(
    'off',
  )
  const [warning, setWarning] = useState<Problem | null>(null)
  const wanted = state === 'starting' || state === 'on'

  useEffect(() => {
    if (!wanted) return
    let stopped = false
    let stream: MediaStream | undefined
    let detector: FaceDetector | undefined
    let timer: ReturnType<typeof setInterval>

    const start = async () => {
      const { FaceDetector, FilesetResolver } =
        await import('@mediapipe/tasks-vision')
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' },
      })
      detector = await FaceDetector.createFromOptions(
        await FilesetResolver.forVisionTasks(WASM),
        { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE' },
      )
      const element = video.current
      if (stopped || !element) return release()
      element.srcObject = stream
      await element.play()
      setState('on')

      // frames go through a canvas: fed the video itself, the detector saw nothing
      const frame = document.createElement('canvas')
      const draw = frame.getContext('2d', { willReadFrequently: true })!

      let current: Problem | null = null
      let since = 0
      timer = setInterval(() => {
        const now = performance.now()
        if (!element.videoWidth) return
        frame.width = element.videoWidth
        frame.height = element.videoHeight
        draw.drawImage(element, 0, 0)
        const found = detector!.detect(frame).detections
        const problem = problemWith(found)
        if (problem !== current) {
          current = problem
          since = now
        }
        setWarning(problem && now - since >= PATIENCE_MS ? problem : null)
      }, 300)
    }

    function release() {
      clearInterval(timer)
      stream?.getTracks().forEach((track) => track.stop())
      detector?.close()
      detector = undefined
    }

    start().catch((error) => {
      console.error(error)
      release()
      setState('failed')
    })
    return () => {
      stopped = true
      release()
      setWarning(null)
    }
  }, [wanted])

  return (
    <>
      <div className="card flex flex-wrap items-center gap-3 !p-3 text-sm">
        <video
          ref={video}
          muted
          playsInline
          className={`w-32 -scale-x-100 rounded-lg ${state === 'on' ? '' : 'hidden'}`}
        />
        <p className="muted mr-auto max-w-md">
          {state === 'failed'
            ? 'Камерата не може да се вклучи. Провери дали е дозволена.'
            : 'Камерата те предупредува ако го напуштиш кадарот. Ништо не се снима и не се испраќа.'}
        </p>
        <Button small onClick={() => setState(wanted ? 'off' : 'starting')}>
          {state === 'starting'
            ? 'Се вклучува…'
            : state === 'on'
              ? 'Исклучи камера'
              : 'Вклучи камера'}
        </Button>
      </div>
      {warning && (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-xl bg-[var(--bad)] p-4 text-center font-bold text-white shadow-lg"
        >
          {warnings[warning]}
        </div>
      )}
    </>
  )
}
