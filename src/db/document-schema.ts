import {
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'

export const todos = pgTable('todos', {
  id: serial().primaryKey(),
  title: text().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
})

export const documentStatuses = ['processing', 'ready', 'failed'] as const

export const documents = pgTable('documents', {
  id: serial().primaryKey(),
  title: text().notNull(),
  fileName: text('file_name').notNull(),
  hash: text().notNull().unique(),
  blobUrl: text('blob_url').notNull(), // where the PDF is in Vercel Blob
  blobPathname: text('blob_pathname').notNull(),
  pageCount: integer('page_count'),
  status: text({ enum: documentStatuses }).notNull().default('processing'),
  progress: text(),
  error: text(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export const sections = pgTable(
  'sections',
  {
    id: serial().primaryKey(),
    documentId: integer('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    parentId: integer('parent_id').references((): AnyPgColumn => sections.id, {
      onDelete: 'cascade',
    }),
    level: integer().notNull(), // 1 = title, 2+ = subtitle
    position: integer().notNull(), // order among siblings
    title: text().notNull(),
    content: text().notNull().default(''),
    pageStart: integer('page_start'),
    pageEnd: integer('page_end'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('sections_document_idx').on(t.documentId, t.parentId)],
)
