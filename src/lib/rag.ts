import { sql } from 'drizzle-orm'
import { db } from '../db/index.ts'

let queue: Promise<unknown> = Promise.resolve()

// еден по еден повик од апликацијата (важи за една серверска инстанца)
function post(path: string, body: object) {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${process.env.LITELLM_BASE_URL}/${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.LITELLM_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      if (res.ok) return res.json()
      if ((res.status !== 429 && res.status < 500) || attempt === 5) {
        throw new Error(`LiteLLM ${res.status}`)
      }
      await new Promise((r) => setTimeout(r, 2 ** attempt * 1000))
    }
  }
  const result = queue.then(run)
  queue = result.catch(() => {})
  return result
}

export async function search(query: string) {
  const json = await post('embeddings', {
    model: 'qwen3-embedding-0.6b',
    // Qwen embedding моделите очекуваат инструкција кај прашањето
    input: `Instruct: Given a search query, retrieve relevant passages that answer it\nQuery: ${query}`,
  })
  const v = JSON.stringify(json.data[0].embedding)

  const { rows } = await db.execute<{
    heading_path: string
    content: string
    page: number
  }>(sql`
    WITH semantic AS (
      SELECT id, row_number() OVER (ORDER BY distance) AS r
      FROM (
        SELECT id, embedding <=> ${v}::vector AS distance
        FROM chunks ORDER BY distance LIMIT 30
      ) s
    ),
    keyword AS (
      SELECT id, row_number() OVER (ORDER BY score DESC) AS r
      FROM (
        SELECT id, ts_rank_cd(search, q) AS score
        FROM chunks, websearch_to_tsquery('simple', ${query}) q
        WHERE search @@ q ORDER BY score DESC LIMIT 30
      ) k
    )
    SELECT c.heading_path, c.content, c.page
    FROM (SELECT * FROM semantic UNION ALL SELECT * FROM keyword) f
    JOIN chunks c USING (id)
    GROUP BY c.id
    ORDER BY sum(1.0 / (60 + f.r)) DESC
    LIMIT 6
  `)
  return rows
}

export async function answer(question: string) {
  const context = (await search(question))
    .map((r) => `[${r.heading_path}, стр. ${r.page}]\n${r.content}`)
    .join('\n\n')

  const json = await post('chat/completions', {
    model: process.env.LITELLM_MODEL,
    max_tokens: 8000,
    chat_template_kwargs: { enable_thinking: false },
    messages: [
      {
        role: 'system',
        content:
          'Одговарај на македонски, само од дадениот контекст. Наведи поглавје и страна. Ако одговорот го нема, кажи дека не знаеш.',
      },
      { role: 'user', content: `Контекст:\n${context}\n\nПрашање: ${question}` },
    ],
  })
  return json.choices[0].message.content as string
}
