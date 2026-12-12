// Macedonian names for values that are stored in English.
import type {
  courseStatuses,
  difficulties,
  sourceTypes,
} from '#/db/course-schema'

export const difficultyLabel: Record<(typeof difficulties)[number], string> = {
  beginner: 'Почетно ниво',
  intermediate: 'Средно ниво',
  advanced: 'Напредно ниво',
}

export const statusLabel: Record<(typeof courseStatuses)[number], string> = {
  draft: 'Нацрт',
  published: 'Објавено',
  archived: 'Архивирано',
}

export const sourceTypeLabel: Record<(typeof sourceTypes)[number], string> = {
  document: 'Документ',
  url: 'Линк',
  text: 'Текст',
}

export const documentStatusLabel = {
  processing: 'Се обработува',
  ready: 'Подготвен',
  failed: 'Неуспешно',
}

// written out by hand: not every browser has a Macedonian date format
export const dateTime = (value: Date | string) => {
  const d = new Date(value)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`
}
