import { Link } from '@tanstack/react-router'
import { gradeLabel, statusLabel } from '#/lib/labels'
import { Cover } from './Cover'
import { Badge } from './ui'

export type CourseSummary = {
  id: number
  title: string
  grade: number | null
  status: keyof typeof statusLabel
  subjectName: string
}

/** A book on the shelf: the whole card opens the course. */
export function CourseCard({ course }: { course: CourseSummary }) {
  return (
    <Link
      to="/courses/$courseId"
      params={{ courseId: String(course.id) }}
      className="group block rounded-lg text-[var(--text)] no-underline"
    >
      <Cover
        subject={course.subjectName}
        title={course.title}
        grade={course.grade}
        className="transition-transform duration-200 group-hover:-translate-y-1"
      />
      <div className="mt-3">
        <h3 className="font-book text-lg leading-snug font-bold group-hover:underline">
          {course.title}
        </h3>
        <p className="muted text-sm">
          {[gradeLabel(course.grade), course.subjectName]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {course.status !== 'published' && (
          <div className="mt-1">
            <Badge tone="warn">{statusLabel[course.status]}</Badge>
          </div>
        )}
      </div>
    </Link>
  )
}
