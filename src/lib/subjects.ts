// Each subject has its own book cover and colour. Unknown subjects get a
// neutral cover, so new data still looks intentional.
import type { CSSProperties } from 'react'

export type SubjectKind =
  'language' | 'math' | 'science' | 'geography' | 'other'

const themes: Record<
  SubjectKind,
  { color: string; soft: string; ink: string; paper: string }
> = {
  language: {
    color: '#e0533d',
    soft: '#fbe9e3',
    ink: '#a2321f',
    paper: '#f7ebdc',
  },
  math: { color: '#2f5bd3', soft: '#e6ecfa', ink: '#2443a3', paper: '#eaeffb' },
  science: {
    color: '#2f7d4e',
    soft: '#e4f1e7',
    ink: '#235f3b',
    paper: '#e9f2e6',
  },
  geography: {
    color: '#1e7c83',
    soft: '#e0f0f0',
    ink: '#155c61',
    paper: '#e3f1f0',
  },
  other: {
    color: '#3156c8',
    soft: '#e7ecfa',
    ink: '#2443a3',
    paper: '#ecebf4',
  },
}

export function subjectKind(name = ''): SubjectKind {
  const n = name.toLowerCase()
  if (/македон|јазик|литерат|читање/.test(n)) return 'language'
  if (/матем|алгеб|геомет/.test(n)) return 'math'
  if (/природ|биолог|наук|хемиј|физик/.test(n)) return 'science'
  if (/географ/.test(n)) return 'geography'
  return 'other'
}

export const subjectTheme = (name?: string) => themes[subjectKind(name)]

/** CSS variables that colour bookmarks, edges and progress for a subject. */
export function subjectStyle(name?: string): CSSProperties {
  const t = subjectTheme(name)
  return {
    '--subject': t.color,
    '--subject-soft': t.soft,
    '--subject-ink': t.ink,
  } as CSSProperties
}

/** Grades I to IV get larger controls and shorter instructions. */
export const ageOf = (grade?: number | null) =>
  grade ? (grade <= 4 ? 'young' : 'older') : undefined
