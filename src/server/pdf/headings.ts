import { llmPost } from '#/server/llm'
import type { Line } from './extract'

export type Block = { text: string; page: number; level: number } // level 0 = body text

type Candidate = { id: number; text: string; page: number; size: number }

const looksLikeHeading = (text: string) =>
  text.length <= 100 &&
  /\p{L}{2}/u.test(text) &&
  !/^[•\-–—(„]/.test(text) &&
  !/[.,;:]$/.test(text) &&
  text[0] === text[0].toUpperCase()

/** The font size that most of the text uses. */
function bodySize(lines: Line[]) {
  const chars = new Map<number, number>()
  for (const l of lines) {
    if (l.size) chars.set(l.size, (chars.get(l.size) ?? 0) + l.text.length)
  }
  return [...chars].sort((a, b) => b[1] - a[1]).at(0)?.[0] ?? 0
}

/** Larger-than-body lines, with titles that wrap over two lines joined. */
function prepare(lines: Line[]) {
  const body = bodySize(lines)
  const merged: (Line & { candidate: boolean })[] = []
  for (const line of lines) {
    // OCR text has no font size, so every short line has to be considered
    const candidate =
      (line.size === 0 || line.size > body * 1.1) && looksLikeHeading(line.text)
    const previous = merged.at(-1)
    if (
      candidate &&
      line.size > 0 &&
      previous?.candidate &&
      previous.page === line.page &&
      previous.size === line.size &&
      Math.abs(previous.y - line.y) < (line.size * 2) / 800
    ) {
      previous.text += ` ${line.text}`
      previous.y = line.y
    } else {
      merged.push({ ...line, candidate })
    }
  }
  return merged
}

async function askLevels(
  batch: Candidate[],
  previous: string[],
): Promise<Map<number, number>> {
  const prompt = [
    'These are candidate headings from a document, one per line: id | page | font size | text.',
    'Decide which are real headings and subheadings and give each a level from 1 (top) to 4.',
    'A larger font usually means a higher level. Section labels that recur in many lessons',
    'are level 2 or lower, under the lesson title (level 1). Leave out anything that is not',
    'a heading: sentences, names of authors, captions, speech bubbles, cover page text.',
    'Reply with a JSON object only, mapping id to level, such as {"12": 1, "30": 2}.',
    `Earlier headings, for consistent levels: ${previous.slice(-20).join('; ') || 'none'}`,
    '',
    ...batch.map((c) => `${c.id} | ${c.page} | ${c.size} | ${c.text}`),
  ].join('\n')

  const result = await llmPost<{
    choices: { message: { content: string | null } }[]
  }>('chat/completions', {
    model: process.env.LITELLM_MODEL,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 16000,
    // with thinking on, the model can use up the limit and return nothing
    chat_template_kwargs: { enable_thinking: false },
    response_format: { type: 'json_object' },
  })

  try {
    const json = result.choices[0].message.content!.match(/\{[^{}]*\}/)![0]
    return new Map(
      Object.entries(JSON.parse(json) as Record<string, unknown>).map(
        ([id, level]) => [Number(id), Number(level)],
      ),
    )
  } catch {
    if (batch.length <= 10) {
      throw new Error('The model did not return heading levels')
    }
    const middle = Math.ceil(batch.length / 2)
    const first = await askLevels(batch.slice(0, middle), previous)
    const second = await askLevels(batch.slice(middle), previous)
    return new Map([...first, ...second])
  }
}

/**
 * The model sometimes skips headings. When it accepts most lines of one font
 * size at the same level, the other lines of that size get that level too.
 */
function applySizeConsensus(
  candidates: Candidate[],
  levels: Map<number, number>,
) {
  const bySize = new Map<number, Candidate[]>()
  for (const c of candidates.filter((c) => c.size > 0)) {
    bySize.set(c.size, [...(bySize.get(c.size) ?? []), c])
  }
  for (const group of bySize.values()) {
    const counts = new Map<number, number>()
    for (const c of group) {
      const level = levels.get(c.id)
      if (level) counts.set(level, (counts.get(level) ?? 0) + 1)
    }
    const top = [...counts].sort((a, b) => b[1] - a[1]).at(0)
    if (top && group.length >= 10 && top[1] / group.length >= 0.6) {
      for (const c of group) levels.set(c.id, top[0])
    }
  }
}

export async function detectHeadings(
  lines: Line[],
  onProgress: (message: string) => Promise<unknown>,
): Promise<Block[]> {
  const merged = prepare(lines)
  const candidates = merged.flatMap((l, id) =>
    l.candidate ? [{ id, text: l.text, page: l.page, size: l.size }] : [],
  )

  const levels = new Map<number, number>()
  const previous: string[] = []
  for (let i = 0; i < candidates.length; i += 120) {
    await onProgress(`Наслови ${i}/${candidates.length}`)
    const batch = candidates.slice(i, i + 120)
    const found = await askLevels(batch, previous)
    for (const c of batch) {
      const level = found.get(c.id)
      if (level && level >= 1 && level <= 4) {
        levels.set(c.id, level)
        previous.push(`${c.text} (level ${level})`)
      }
    }
  }

  applySizeConsensus(candidates, levels)

  return merged.map((l, id) => ({
    text: l.text,
    page: l.page,
    level: levels.get(id) ?? 0,
  }))
}
