// Fresh start: deletes the app's data and fills every table with sample data
// made from three lessons of docs/ucebnik.pdf. User accounts are kept.
//   pnpm db:seed --yes
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { hashPassword } from 'better-auth/crypto'
import { like, sql } from 'drizzle-orm'
import { db } from '../src/db/index.ts'
import * as s from '../src/db/schema.ts'
import { extractLines } from '../src/server/pdf/extract.ts'
import { buildTree } from '../src/server/pdf/tree.ts'
import type { SectionNode } from '../src/server/pdf/tree.ts'
import { removeFile, saveFile } from '../src/server/storage.ts'

if (!process.argv.includes('--yes')) {
  console.log('This DELETES the data in DATABASE_URL. Run: pnpm db:seed --yes')
  process.exit(1)
}

const PDF = 'docs/ucebnik.pdf'
const PAGES = [10, 11, 12, 13, 14] // the first three lessons
const DEMO = '@demo.local'

// ---- read the lessons first, so a failure here deletes nothing
const file = await readFile(PDF)
const { lines } = await extractLines(file, PAGES)
const blocks: { text: string; page: number; level: number; size: number }[] = []
for (const line of lines) {
  if (/^\d+$/.test(line.text) || line.text.startsWith('МАКЕДОНСКИ ЈАЗИК')) {
    continue // page numbers and the running header
  }
  // in this book lesson titles are 22pt and their subtitles 15pt
  const level = line.size >= 20 ? 1 : line.size >= 14.5 ? 2 : 0
  const last = blocks.at(-1)
  if (level && last && last.level === level && last.page === line.page) {
    last.text += ` ${line.text}` // a title that wraps over two lines
  } else {
    blocks.push({ text: line.text, page: line.page, level, size: line.size })
  }
}
const tree = buildTree(blocks)
if (tree.length !== 3) throw new Error(`Expected 3 lessons, got ${tree.length}`)

// ---- back up, then delete
const tables = (
  await db.execute<{ name: string }>(
    sql`select table_name as name from information_schema.tables
        where table_schema = 'public'
        and table_name not in ('user', 'session', 'account', 'verification')`,
  )
).rows.map((r) => r.name)
const backup: Record<string, unknown[]> = {}
for (const name of tables) {
  backup[name] = (
    await db.execute(sql`select * from ${sql.identifier(name)}`)
  ).rows
}
await mkdir('.backup.local', { recursive: true })
const backupFile = `.backup.local/${new Date().toISOString().replace(/:/g, '-')}.json`
await writeFile(backupFile, JSON.stringify(backup))

const oldDocuments = await db.select().from(s.documents)
await db.execute(
  sql`truncate table todos, documents, subjects, categories, courses,
      course_lists restart identity cascade`,
)
for (const doc of oldDocuments) {
  await removeFile(doc.blobPathname).catch(console.error)
}
await db.delete(s.user).where(like(s.user.email, `%${DEMO}`))

// ---- demo learners (they can sign in)
const password = `demo-${crypto.randomUUID().slice(0, 8)}`
const learners = [
  { id: 'demo-ana', name: 'Ана (демо)', email: `ana${DEMO}` },
  { id: 'demo-marko', name: 'Марко (демо)', email: `marko${DEMO}` },
]
await db.insert(s.user).values(learners)
await db.insert(s.account).values(
  await Promise.all(
    learners.map(async (u) => ({
      id: `${u.id}-account`,
      userId: u.id,
      accountId: u.id,
      providerId: 'credential',
      password: await hashPassword(password),
    })),
  ),
)
const [ana, marko] = learners
const admin = (await db.select().from(s.user)).find((u) => u.role === 'admin')

// ---- document and its sections
const hash = createHash('sha256').update(file).digest('hex')
const [document] = await db
  .insert(s.documents)
  .values({
    title: 'Македонски јазик IV (учебник)',
    fileName: 'ucebnik.pdf',
    hash,
    ...(await saveFile(`${hash}.pdf`, file)),
    pageCount: 194,
    status: 'ready',
  })
  .returning()

async function insertSections(nodes: SectionNode[], parentId: number | null) {
  const ids: number[] = []
  for (const [position, { children, ...node }] of nodes.entries()) {
    const [row] = await db
      .insert(s.sections)
      .values({ ...node, documentId: document.id, parentId, position })
      .returning()
    ids.push(row.id)
    await insertSections(children, row.id)
  }
  return ids
}
const sectionIds = await insertSections(tree, null)

// ---- catalog
const [subject] = await db
  .insert(s.subjects)
  .values([
    { name: 'Македонски јазик', slug: 'македонски-јазик' },
    { name: 'Математика', slug: 'математика' },
  ])
  .returning()
const [primary] = await db
  .insert(s.categories)
  .values({ name: 'Основно образование', slug: 'основно-образование' })
  .returning()
const [reading] = await db
  .insert(s.categories)
  .values({
    name: 'Читање и писменост',
    slug: 'читање-и-писменост',
    parentId: primary.id,
  })
  .returning()

// ---- a published course and a draft
const [course, draft] = await db
  .insert(s.courses)
  .values([
    {
      slug: 'makedonski-4',
      title: 'Македонски јазик IV',
      description: 'Воведни лекции од учебникот за четврто одделение.',
      subjectId: subject.id,
      difficulty: 'beginner',
      grade: 4,
      status: 'published',
    },
    {
      slug: 'poezija-nacrt',
      title: 'Вовед во поезија (нацрт)',
      description: 'Нацрт, видлив само за администратори.',
      subjectId: subject.id,
      difficulty: 'intermediate',
      grade: 4,
    },
  ])
  .returning()
await db.insert(s.courseCategories).values([
  { courseId: course.id, categoryId: primary.id },
  { courseId: course.id, categoryId: reading.id },
  { courseId: draft.id, categoryId: reading.id },
])
const [september, homeland] = await db
  .insert(s.modules)
  .values([
    { courseId: course.id, title: 'Почеток на учебната година', position: 0 },
    { courseId: course.id, title: 'Татковина', position: 1 },
  ])
  .returning()

const markdown = (node: SectionNode) =>
  [node.content, ...node.children.map((c) => `## ${c.title}\n\n${c.content}`)]
    .filter(Boolean)
    .join('\n\n')
const titles = [
  'До училиштето и назад',
  'Нови запознавања – нови другарувања',
  'Песна за татковината',
]
const lessons = await db
  .insert(s.lessons)
  .values(
    tree.map((node, position) => ({
      courseId: course.id,
      moduleId: position < 2 ? september.id : homeland.id,
      title: titles[position],
      content: markdown(node),
      position,
    })),
  )
  .returning()
const [draftLesson] = await db
  .insert(s.lessons)
  .values({
    courseId: draft.id,
    title: 'Стих и строфа',
    content: 'Стихот е еден ред од песна. Неколку стихови прават строфа.',
    position: 0,
  })
  .returning()

// ---- sources
const [bookSource] = await db
  .insert(s.courseSources)
  .values({
    courseId: course.id,
    type: 'document',
    title: document.title,
    documentId: document.id,
  })
  .returning()
const [webSource, noteSource] = await db
  .insert(s.courseSources)
  .values([
    {
      courseId: course.id,
      type: 'url',
      title: 'Е-учебници на МОН',
      url: 'https://www.e-ucebnici.mon.gov.mk/pdf-prelistuvac/4727',
    },
    {
      courseId: draft.id,
      type: 'text',
      title: 'Белешка од наставник',
      text: 'Објасни ги поимите стих и строфа со примери.',
    },
  ])
  .returning()
const citations = await db
  .insert(s.lessonSources)
  .values(
    lessons.map((lesson, i) => ({
      lessonId: lesson.id,
      courseSourceId: bookSource.id,
      sectionId: sectionIds[i],
      pageStart: tree[i].pageStart,
      pageEnd: tree[i].pageEnd,
    })),
  )
  .returning()
await db.insert(s.lessonSources).values([
  { lessonId: lessons[0].id, courseSourceId: webSource.id },
  { lessonId: draftLesson.id, courseSourceId: noteSource.id },
])

// ---- lists, following, enrollment, progress
const [official, personal] = await db
  .insert(s.courseLists)
  .values([
    {
      slug: '4-oddelenie',
      title: '4 одделение',
      description: 'Службена листа за четврто одделение.',
      isPublic: true,
    },
    { slug: 'moja-lista-ana', title: 'Листата на Ана', ownerId: ana.id },
  ])
  .returning()
await db.insert(s.courseListItems).values([
  { listId: official.id, courseId: course.id, position: 0 },
  { listId: personal.id, courseId: course.id, position: 0 },
])
const everyone = [ana, marko, ...(admin ? [admin] : [])]
await db
  .insert(s.listFollows)
  .values(everyone.map((u) => ({ userId: u.id, listId: official.id })))
await db
  .insert(s.enrollments)
  .values(everyone.map((u) => ({ userId: u.id, courseId: course.id })))
await db.insert(s.lessonProgress).values([
  { userId: ana.id, lessonId: lessons[0].id },
  { userId: ana.id, lessonId: lessons[1].id },
  { userId: marko.id, lessonId: lessons[0].id },
])

// ---- one essay test per lesson
const essays = [
  {
    test: 'Септември и училиштето',
    prompt:
      'Во песната пишува: „Веќе сме ученици брзо што пораснаа!“ Дали и ти се чувствуваш така? Објасни зошто.',
    modelAnswer:
      'Ученикот кажува дали се чувствува пораснато и дава причини, на пример дека сам оди на училиште, ги почитува семафорите и има нови обврски. Се повикува на песната.',
  },
  {
    test: 'Нови другарувања',
    prompt:
      'Замисли дека им приоѓаш на деца што играат заедно. Што ќе им кажеш, што ќе ги прашаш и како ќе се претставиш?',
    modelAnswer:
      'Ученикот поздравува, се претставува со име, поставува барем едно прашање и учтиво прашува дали може да се приклучи во играта.',
  },
  {
    test: 'Песна за татковината',
    prompt:
      'Што значат стиховите „таа не бара дует – туку хорско пеење“? Објасни со свои зборови.',
    modelAnswer:
      'Љубовта кон татковината не е работа на еден или двајца, туку на сите заедно. Дует пеат двајца, а во хор пеат многумина.',
  },
]
const made: {
  test: typeof s.tests.$inferSelect
  question: typeof s.questions.$inferSelect
  criteria: (typeof s.questionCriteria.$inferSelect)[]
}[] = []
for (const [i, essay] of essays.entries()) {
  const [test] = await db
    .insert(s.tests)
    .values({
      courseId: course.id,
      lessonId: lessons[i].id,
      title: essay.test,
      status: 'published',
      timeLimitMinutes: 20,
    })
    .returning()
  const [question] = await db
    .insert(s.questions)
    .values({
      testId: test.id,
      prompt: essay.prompt,
      modelAnswer: essay.modelAnswer,
      gradingGuide:
        'Оценувај разбирање на текстот и јасност. Не одземај поени за мислење.',
      minWords: 30,
      maxWords: 150,
      points: 10,
      position: 0,
      lessonSourceId: citations[i].id,
    })
    .returning()
  const criteria = await db
    .insert(s.questionCriteria)
    .values([
      {
        questionId: question.id,
        name: 'Содржина',
        description: 'Одговара на прашањето и се потпира на текстот.',
        maxPoints: 7,
        position: 0,
      },
      {
        questionId: question.id,
        name: 'Јазик',
        description: 'Јасни реченици и правопис.',
        maxPoints: 3,
        position: 1,
      },
    ])
    .returning()
  made.push({ test, question, criteria })
}

// ---- attempts in each grading state (the AI results are made up)
async function attempt(
  userId: string,
  { test, question, criteria }: (typeof made)[number],
  answer: string,
  points: [number, number],
) {
  const score = points[0] + points[1]
  const [row] = await db
    .insert(s.testAttempts)
    .values({
      testId: test.id,
      userId,
      status: 'graded',
      submittedAt: new Date(),
      score,
      maxScore: question.points,
      passed: score * 10 >= test.passingScore,
    })
    .returning()
  const feedback =
    score * 10 >= test.passingScore
      ? 'Добро образложен одговор со врска со текстот.'
      : 'Одговорот е краток и не е јасно дали се однесува на песната.'
  const [answerRow] = await db
    .insert(s.attemptAnswers)
    .values({
      attemptId: row.id,
      questionId: question.id,
      textAnswer: answer,
      suggestedPoints: score,
      suggestedFeedback: feedback,
      model: 'mock',
      pointsAwarded: score,
      feedback,
      gradedBy: 'ai',
      gradedAt: new Date(),
    })
    .returning()
  await db.insert(s.answerScores).values(
    criteria.map((criterion, i) => ({
      answerId: answerRow.id,
      criterionId: criterion.id,
      suggestedPoints: points[i],
      points: points[i],
    })),
  )
}

await attempt(
  ana.id,
  made[0],
  'Да, се чувствувам поголема затоа што веќе сама одам на училиште. Внимавам на семафорите и на зебрата, а мама ме прашува преку телефон дали сум стигнала. Како во песната, веќе сме ученици што брзо пораснаа.',
  [6, 3],
)
await attempt(marko.id, made[0], 'Да, зашто сум поголем.', [2, 2])
await attempt(
  ana.id,
  made[2],
  'Мислам дека татковината не ја сакаат само двајца туку сите луѓе заедно, како кога пее цел хор.',
  [6, 3],
)

console.log(`Backup: ${backupFile}`)
console.log(`Demo sign-in: ana${DEMO} or marko${DEMO}, password ${password}`)
const counts = await db.execute<{ name: string; rows: number }>(
  sql.join(
    tables.map(
      (name) =>
        sql`select ${name}::text as name, count(*)::int as rows from ${sql.identifier(name)}`,
    ),
    sql` union all `,
  ),
)
console.log(
  counts.rows
    .map((r) => `${r.name} ${r.rows}`)
    .sort()
    .join(', '),
)
process.exit(0)
