// An illustrated book cover for a subject.
import type { ReactNode } from 'react'
import { gradeRoman } from '#/lib/labels'
import { subjectKind, subjectTheme } from '#/lib/subjects'
import type { SubjectKind } from '#/lib/subjects'

const book = "'Literata Variable', Georgia, serif"

function Art({ kind, color }: { kind: SubjectKind; color: string }) {
  const line = { stroke: color, fill: 'none', strokeWidth: 3 }
  switch (kind) {
    case 'language':
      return (
        <>
          {[60, 84, 108, 132].map((y) => (
            <line
              key={y}
              x1="24"
              x2="300"
              y1={y}
              y2={y}
              stroke={color}
              strokeOpacity="0.18"
              strokeWidth="2"
            />
          ))}
          <text
            x="30"
            y="222"
            fontFamily={book}
            fontWeight="800"
            fontSize="190"
            fill={color}
          >
            Љ
          </text>
          <text
            x="186"
            y="232"
            fontFamily={book}
            fontWeight="700"
            fontSize="170"
            fill="none"
            stroke={color}
            strokeWidth="3.5"
          >
            Ѓ
          </text>
        </>
      )
    case 'math':
      return (
        <>
          {Array.from({ length: 8 }, (_, i) =>
            Array.from({ length: 6 }, (_, j) => (
              <circle
                key={`${i}-${j}`}
                cx={30 + i * 36}
                cy={24 + j * 36}
                r="1.8"
                fill={color}
                opacity="0.35"
              />
            )),
          )}
          <circle cx="170" cy="130" r="92" {...line} />
          <path d="M92 178 L248 178 L170 42 Z" {...line} />
          <path d="M170 42 L170 178" {...line} strokeDasharray="6 6" />
          <path d="M170 166 h12 v12" {...line} strokeWidth="2" />
          <path
            d="M40 250 A150 150 0 0 1 120 40"
            {...line}
            strokeWidth="2"
            opacity="0.6"
          />
          <circle cx="170" cy="130" r="5" fill={color} />
        </>
      )
    case 'science':
      return (
        <>
          <path
            d="M70 250 C40 150 110 50 230 30 C240 140 190 230 70 250 Z"
            fill={color}
            fillOpacity="0.14"
            stroke={color}
            strokeWidth="3"
          />
          <path d="M70 250 C120 180 170 110 230 30" {...line} />
          {[0.25, 0.42, 0.58, 0.74].map((t, i) => {
            const x = 70 + 160 * t
            const y = 250 - 220 * t
            return (
              <g key={i}>
                <path
                  d={`M${x} ${y} q ${-30 + i * 4} -20 ${-48 + i * 6} -14`}
                  {...line}
                  strokeWidth="2"
                />
                <path d={`M${x} ${y} q 26 8 40 30`} {...line} strokeWidth="2" />
              </g>
            )
          })}
          <circle cx="250" cy="120" r="6" {...line} strokeWidth="2" />
          <line
            x1="250"
            y1="126"
            x2="205"
            y2="140"
            stroke={color}
            strokeWidth="1.5"
          />
          <circle cx="40" cy="90" r="6" {...line} strokeWidth="2" />
          <line
            x1="46"
            y1="92"
            x2="110"
            y2="120"
            stroke={color}
            strokeWidth="1.5"
          />
        </>
      )
    case 'geography':
      return (
        <>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const k = 1 - i * 0.15
            return (
              <path
                key={i}
                transform={`translate(165 135) scale(${k})`}
                d="M-140 10 C-130 -80 -40 -120 30 -105 C110 -90 150 -30 135 40 C120 110 30 135 -40 120 C-110 105 -145 70 -140 10 Z"
                {...line}
                strokeWidth={3 / k}
                opacity={0.4 + i * 0.12}
              />
            )
          })}
          <path d="M158 128 l7 -14 l7 14 z" fill={color} />
        </>
      )
    default:
      return (
        <>
          <path
            d="M40 190 C90 170 130 175 150 195 C170 175 210 170 260 190 L260 70 C210 50 170 55 150 75 C130 55 90 50 40 70 Z"
            {...line}
          />
          <path d="M150 75 L150 195" {...line} />
          {[95, 115, 135, 155].map((y) => (
            <g key={y} opacity="0.45">
              <line
                x1="62"
                x2="132"
                y1={y}
                y2={y - 6}
                stroke={color}
                strokeWidth="2"
              />
              <line
                x1="168"
                x2="238"
                y1={y - 6}
                y2={y}
                stroke={color}
                strokeWidth="2"
              />
            </g>
          ))}
        </>
      )
  }
}

const sizes = {
  xs: 'w-9',
  sm: 'w-16',
  md: 'w-full',
  lg: 'w-full',
}

export function Cover({
  subject,
  title,
  grade,
  size = 'md',
  bookmark,
  className = '',
}: {
  subject?: string
  title?: string
  grade?: number | null
  size?: keyof typeof sizes
  /** shown once the learner has started; `settle` plays the finishing moment */
  bookmark?: 'still' | 'settle'
  className?: string
}) {
  const kind = subjectKind(subject)
  const theme = subjectTheme(subject)
  const label = (size === 'md' || size === 'lg') && title
  let band: ReactNode = null
  if (label) {
    band = (
      <div
        className="absolute inset-x-0 bottom-0 px-[8%] pt-[6%] pb-[7%]"
        style={{ background: theme.paper, color: '#202a39' }}
      >
        <div
          className="font-book leading-tight font-bold"
          style={{
            fontSize:
              size === 'lg'
                ? 'clamp(1rem, 10cqw, 1.5rem)'
                : 'clamp(0.85rem, 5cqw, 1.1rem)',
            overflowWrap: 'normal',
          }}
        >
          {title}
        </div>
        {grade && (
          <div
            className="mt-1 text-[0.7rem] font-semibold tracking-wide"
            style={{ color: theme.ink }}
          >
            {gradeRoman(grade)} ОДДЕЛЕНИЕ
          </div>
        )}
      </div>
    )
  }
  return (
    <div
      className={`cover ${sizes[size]} shrink-0 ${className}`}
      style={{ background: theme.paper, containerType: 'inline-size' }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMin slice">
        <rect x="0" y="0" width="12" height="400" fill={theme.color} />
        <g transform={label ? 'translate(0 -10)' : 'translate(0 60)'}>
          <Art kind={kind} color={theme.color} />
        </g>
      </svg>
      {band}
      {bookmark && (
        <span
          className={`bookmark ${bookmark === 'settle' ? 'anim-settle' : ''}`}
          style={{ background: theme.color }}
        />
      )}
    </div>
  )
}
