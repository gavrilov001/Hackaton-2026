# Spoken answers and camera monitoring

Status (12 Dec 2026): spoken answers and a warning-only camera check are built. Saving camera events (the `attempt_events` table, section 2) is not built. Section 1 and 3 describe the plan as first proposed.

## Summary

| Feature | Where it runs | What we store | Affects the grade? |
|---|---|---|---|
| Spoken answers | Browser records, `whisper` on the LiteLLM proxy transcribes | Only the text | Same grading as typed answers |
| Camera monitoring | Entirely in the browser | Only short events ("no face for 6 s") | No, it only informs |

## 1. Spoken answers

### Flow

```
Student             Browser                    Server                 LiteLLM
   |  press 🎤         |                          |                      |
   |------------------>| MediaRecorder starts     |                      |
   |  speak, press ■   |                          |                      |
   |------------------>| audio blob               |                      |
   |                   |-- attempts.transcribe -->| check: own open      |
   |                   |                          | attempt, size limit  |
   |                   |                          |-- whisper, mk ------>|
   |                   |                          |<------- text --------|
   |                   |<------- { text } --------| (audio discarded)    |
   |  read and correct |  text fills the box      |                      |
   |  press "Испрати"  |-- attempts.reply ------->| existing chat grading|
```

The student always sees the text before sending it. Speech recognition makes mistakes, and a wrong word must not cost points without the student knowing.

### Changes

| File | Change |
|---|---|
| `src/server/llm.ts` | Add a multipart request with its own one-at-a-time queue for `whisper` |
| `src/orpc/router/attempts.ts` | New `transcribe({ id, questionId, audio })`: audio only, about 2 MB at most |
| `src/routes/attempts/$attemptId.tsx` | Record button, timer (stops at 2 minutes), "transcribing" state |
| `src/db/test-schema.ts` | `Turn` gets `spoken?: boolean` (inside the JSON column, no migration) |
| `src/server/grading.ts` | For spoken turns: "dictated, do not judge spelling or punctuation" |

### Tested and not tested

- Tested: `POST /audio/transcriptions`, model `whisper`, `language=mk`. One 4-second clip came back in 0.8 s.
- That clip was a Bulgarian computer voice reading Macedonian. It returned "Да, сè чувствуван поголема затоа што ве е са одам на училиште." for "Да, се чувствувам поголема затоа што веќе сама одам на училиште."
- Not tested: a real Macedonian speaker, a child's voice, and browser recording formats (Chrome records WebM, Safari MP4; the test used WAV).
- The proxy also lists `moonshine-base` and `moonshine-tiny`. Not tested.

## 2. Camera monitoring

### Flow

```
Start of test
   |
   v
Consent screen: what is watched, what is saved  --- "No" ---> test runs without camera,
   | "Yes"                                                    marked "not monitored"
   v
getUserMedia (video only, needs HTTPS or localhost)
   |
   v
Face detection in the browser (MediaPipe Face Landmarker), a few frames a second
   |
   |-- no face for more than 3 s ............ no_face
   |-- more than one face ................... multiple_faces
   |-- head turned away for more than 3 s ... looking_away
   |-- tab hidden or window left ............ left_page     (no camera needed)
   |-- text pasted into the answer .......... pasted        (no camera needed)
   v
attempts.logEvent  --->  attempt_events table  --->  summary on the result page
```

No video or picture leaves the device. There is no face recognition: it does not check who the person is.

### Database

```
test_attempts                     attempt_events (new)
-------------                     --------------------
id  <---------------------------- attempt_id    FK, cascade delete
...                               id            serial PK
monitored  boolean, new           question_id   FK, nullable
                                  type          no_face | multiple_faces |
                                                looking_away | left_page | pasted
                                  started_at    timestamp
                                  duration_ms   integer, nullable
```

### Changes

| File | Change |
|---|---|
| `package.json` | Add `@mediapipe/tasks-vision`; serve its model file from `public/` |
| `src/db/test-schema.ts` | `monitored` column and `attempt_events` table |
| `src/lib/proctor.ts` (new) | Camera, detection loop, thresholds |
| `src/orpc/router/attempts.ts` | `logEvent`, only for the owner's open attempt, with a cap per attempt |
| `src/routes/attempts/$attemptId.tsx` | Consent, small self-view with a status dot, event summary |

### Limits

- **It discourages cheating; it cannot prevent it.** A phone held near the screen or a person speaking off camera goes unnoticed, and someone technical can block the events.
- **False alarms are normal:** poor light, glasses, a child thinking while looking at the ceiling. So events never change the grade or fail a test.
- **Nobody reviews flags automatically.** With AI-only grading, decide who reads them (for example, an admin view).
- **Privacy:** these are children. Ask for a parent's or school's consent before real use. North Macedonia is not in the EU, but the EU AI Act treats AI that monitors students during tests as high-risk and bans emotion recognition in schools. We detect no emotions.
- **Hackathon data rule:** demo with your own face and voice, not a child's.

The follow-up questions already help here: a copied answer is hard to defend in the next turn.

## 3. Order of work

| Step | What | My time, roughly |
|---|---|---|
| 1 | Spoken answers | 15 min |
| 2 | `left_page` and `pasted` events, table, summary | 10 min |
| 3 | Camera with consent | 20 min |

Add your own time to try the microphone and camera: I cannot test them with a real person.

Recommendation: build step 1 for the demo, then step 2. Show step 3 as "coming soon" unless there is time to test it properly.
