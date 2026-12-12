import { answer, search } from '../src/lib/rag.ts'

const question = process.argv.slice(2).join(' ')
if (!question) {
  console.log('Употреба: pnpm tsx --env-file=.env.local scripts/ask.mts "прашање"')
  process.exit(1)
}

console.log('Најдени делови:')
for (const r of await search(question)) console.log(`- ${r.heading_path} (стр. ${r.page})`)
console.log('\nОдговор:\n' + (await answer(question)))
process.exit(0)
