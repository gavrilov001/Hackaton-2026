import { ORPCError } from '@orpc/server'
import * as z from 'zod'

export const id = z.number().int().positive()
export const byId = z.object({ id })

const missing = {
  Answer: 'Одговорот не е пронајден',
  Attempt: 'Обидот не е пронајден',
  Category: 'Категоријата не е пронајдена',
  Course: 'Курсот не е пронајден',
  Document: 'Документот не е пронајден',
  Lesson: 'Лекцијата не е пронајдена',
  List: 'Листата не е пронајдена',
  Module: 'Модулот не е пронајден',
  Question: 'Прашањето не е пронајдено',
  Source: 'Изворот не е пронајден',
  Subject: 'Предметот не е пронајден',
  Test: 'Тестот не е пронајден',
}

export function found<T>(row: T | undefined, what: keyof typeof missing): T {
  if (!row) throw new ORPCError('NOT_FOUND', { message: missing[what] })
  return row
}

/** Keeps letters of any script, so Cyrillic titles get readable slugs. */
export const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'item'

export const uniqueSlug = (title: string) =>
  `${slugify(title)}-${crypto.randomUUID().slice(0, 6)}`
