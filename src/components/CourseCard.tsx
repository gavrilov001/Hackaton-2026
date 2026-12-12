import { Link } from '@tanstack/react-router'
import { difficultyLabel, statusLabel } from '#/lib/labels'
import { Badge } from './ui'

export function CourseCard({
  course,
}: {
  course: {
    id: number
    title: string
    description: string
    difficulty: keyof typeof difficultyLabel
    grade: number | null
    status: keyof typeof statusLabel
  }
}) {
  return (
    <Link
      to="/courses/$courseId"
      params={{ courseId: String(course.id) }}
      className="card block no-underline hover:border-[var(--brand)]"
    >
      <div className="mb-2 flex flex-wrap gap-1.5">
        <Badge>{difficultyLabel[course.difficulty]}</Badge>
        {course.grade && <Badge>{course.grade}. одделение</Badge>}
        {course.status !== 'published' && (
          <Badge tone="warn">{statusLabel[course.status]}</Badge>
        )}
      </div>
      <h3 className="font-bold">{course.title}</h3>
      <p className="muted mt-1 line-clamp-2 text-sm">{course.description}</p>
    </Link>
  )
}
