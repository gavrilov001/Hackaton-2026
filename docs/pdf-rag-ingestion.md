# PDF → пребарлив RAG со ресурсите од AJ HACK (VEZILKA 2026)

Сите модели доаѓаат од хакатонскиот LiteLLM proxy и се бесплатни за тимот.
Кодот подолу **не е извршен**.

## 1. Stack

| Чекор | Алатка |
|---|---|
| Текст од дигитален PDF | `pypdfium2` (локално, текстот се зема точно) |
| OCR за скенирани страни | `paddleocr-v8` (дообучен за македонска кирилица) |
| Наслови и нивоа | твојот `qwen4-N` |
| Embeddings | `qwen3-embedding-0.6b`, **512 димензии** |
| База | Postgres + pgvector |
| Пребарување | vector + full-text (RRF) |
| Одговор | твојот `qwen4-N` |

```
PDF ─► текст по страна (или OCR) ─► qwen4 означува наслови ─► chunks ─► embeddings ─► Postgres
прашање ─► embedding ─► vector + full-text ─► top 6 ─► qwen4
```

`qwen4` не го препишува текстот, само кажува кои редови се наслови и на кое ниво.
Така не може да го измени документот.

## 2. Правила од хакатонот

- **По еден активен повик на секој модел** (се делат меѓу тимовите). Без паралелни повици; при грешка чекај и пробај пак.
- Клучот само во `.env.local` (веќе е git-ignored). Никогаш во код, логови или апликацијата кај клиентот.
- Само јавни или анонимизирани податоци.
- Ако `dots.mocr` дава подобар резултат од `paddleocr-v8` на твоите страни (на пр. табели), пробај го.

## 3. Подготовка

Во `.env.local`:

```
LITELLM_BASE_URL=https://litellm.vezilka.ai/v1
LITELLM_API_KEY=<од приватниот Discord канал>
LITELLM_MODEL=<вашиот qwen4-N>
```

Провери што смее да повика твојот клуч:

```bash
set -a; source .env.local; set +a
curl -s "$LITELLM_BASE_URL/models" -H "Authorization: Bearer $LITELLM_API_KEY"
```

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install pypdfium2 pillow requests "psycopg[binary]" python-dotenv
docker run -d --name rag-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 pgvector/pgvector:pg17
```

`DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres`
(ако веќе имаш `DATABASE_URL`, провери каде покажува пред да го смениш). Додај `.venv` во `.gitignore`.

## 4. Шема (`src/db/schema.ts`, додај)

```ts
import { sql, type SQL } from 'drizzle-orm'
import {
  customType, index, integer, pgTable, serial, text, timestamp, vector,
} from 'drizzle-orm/pg-core'

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' })

export const documents = pgTable('documents', {
  id: serial().primaryKey(),
  fileName: text('file_name').notNull(),
  hash: text().notNull().unique(),
  createdAt: timestamp('created_at').defaultNow(),
})

export const chunks = pgTable(
  'chunks',
  {
    id: serial().primaryKey(),
    documentId: integer('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    headingPath: text('heading_path').notNull(), // "Глава 2 > Член 5"
    content: text().notNull(),
    page: integer(),
    embedding: vector({ dimensions: 512 }).notNull(),
    search: tsvector().generatedAlwaysAs(
      (): SQL =>
        sql`to_tsvector('simple', ${chunks.headingPath} || ' ' || ${chunks.content})`,
    ),
  },
  (t) => [
    index('chunks_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index('chunks_search_idx').using('gin', t.search),
  ],
)
```

Прво во базата: `CREATE EXTENSION IF NOT EXISTS vector;`, потоа `pnpm db:push`.

## 5. Ingestion (`scripts/ingest.py`)

```python
import base64, hashlib, io, json, os, re, sys, time
from collections import Counter
from pathlib import Path

import psycopg
import pypdfium2 as pdfium
import requests
from dotenv import load_dotenv

load_dotenv(".env.local")
BASE = os.environ["LITELLM_BASE_URL"]
HEADERS = {"Authorization": f"Bearer {os.environ['LITELLM_API_KEY']}"}
MAX_CHARS = 2000


def post(path, body):
    """Еден по еден повик, со чекање при грешка."""
    for attempt in range(6):
        res = requests.post(f"{BASE}/{path}", headers=HEADERS, json=body, timeout=600)
        if res.status_code != 429 and res.status_code < 500:
            res.raise_for_status()
            return res.json()
        time.sleep(2**attempt)
    res.raise_for_status()


def ocr(page):
    buffer = io.BytesIO()
    page.render(scale=200 / 72).to_pil().save(buffer, format="PNG")
    data = base64.b64encode(buffer.getvalue()).decode()
    result = post("ocr", {
        "model": "paddleocr-v8",
        "document": {"type": "image_url", "image_url": f"data:image/png;base64,{data}"},
    })
    return result["pages"][0]["markdown"]


def read_lines(path, force_ocr):
    lines = []  # (страна, текст)
    for number, page in enumerate(pdfium.PdfDocument(path), start=1):
        text = "" if force_ocr else page.get_textpage().get_text_range()
        if len(text.strip()) < 50:  # скенирана страна
            text = ocr(page)
        lines += [(number, l.strip()) for l in text.splitlines() if l.strip()]
    return lines


def clean_lines(lines):
    """Ги вади страните со содржина, броевите на страни и повторливите заглавија."""
    pages = {}
    for number, text in lines:
        pages.setdefault(number, []).append(text)

    toc = set()
    for number, texts in pages.items():
        ends_with_number = sum(bool(re.search(r"\s\d{1,3}$", t)) for t in texts)
        titled = any(t.upper() == "СОДРЖИНА" for t in texts)
        if titled or (number - 1 in toc and ends_with_number > len(texts) / 3):
            toc.add(number)

    edges = Counter(t for texts in pages.values() for t in set(texts[:3] + texts[-3:]))
    repeated = {t for t, n in edges.items() if n > max(3, len(pages) * 0.2)}

    return [
        (number, text) for number, text in lines
        if number not in toc and text not in repeated and not text.isdigit()
    ]


def looks_like_heading(text):
    """Насловите се кратки и не се реченици или точки од листа."""
    return (
        len(text) <= 80
        and not text.startswith(("•", "-", "–", "—", "(", "„"))
        and not text.endswith((".", ",", ";", ":"))
        and text[:1] == text[:1].upper()
    )


def ask_headings(lines, start, end, previous):
    """Ако одговорот не е JSON, ја дели групата на две и пробува пак."""
    numbered = "\n".join(f"{i}: {lines[i][1][:150]}" for i in range(start, end))
    prompt = (
        "These are numbered lines from a Macedonian document. Find the lines that are "
        "headings or subheadings and give each a level from 1 (top) to 4. "
        "Ignore the table of contents, page headers and footers. "
        "Full sentences, questions and list items are not headings. Section labels that "
        "recur in many lessons are level 2 or lower, under the lesson title (level 1). "
        'Reply with a JSON object only, no explanation, such as {"12": 1, "30": 2}. '
        "Use {} if there are none.\n"
        f"Earlier headings, for consistent levels: {previous[-20:]}\n\n{numbered}"
    )
    result = post("chat/completions", {
        "model": os.environ["LITELLM_MODEL"],
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 16000,
        # со размислување може да го потроши лимитот и да не врати ништо
        "chat_template_kwargs": {"enable_thinking": False},
        "response_format": {"type": "json_object"},
    })
    answer = result["choices"][0]["message"]["content"] or ""
    match = re.search(r"\{[^{}]*\}", answer)
    try:
        return {int(k): int(v) for k, v in json.loads(match.group()).items()}
    except (AttributeError, ValueError, TypeError):
        if end - start <= 25:
            print(f"Прескокнати наслови за редови {start}-{end}")
            return {}
        middle = (start + end) // 2
        found = ask_headings(lines, start, middle, previous)
        return {**found, **ask_headings(lines, middle, end, previous)}


def find_headings(lines):
    """Враќа {индекс на ред: ниво 1-4}."""
    levels, previous = {}, []
    for start in range(0, len(lines), 200):
        end = min(start + 200, len(lines))
        for index, level in sorted(ask_headings(lines, start, end, previous).items()):
            if start <= index < end and 1 <= level <= 4 and looks_like_heading(lines[index][1]):
                levels[index] = level
                previous.append((level, lines[index][1]))
        print(f"Наслови: {end}/{len(lines)} редови", flush=True)
    return levels


def to_chunks(lines, levels):
    chunks, headings, buffer = [], {}, []
    start_page = None

    def flush():
        if buffer:
            heading_path = " > ".join(headings[k] for k in sorted(headings))
            chunks.append((heading_path, "\n".join(buffer), start_page))
        buffer.clear()

    for i, (page, text) in enumerate(lines):
        if i in levels:
            flush()
            headings = {k: v for k, v in headings.items() if k < levels[i]}
            headings[levels[i]] = text
            continue
        if len("\n".join(buffer)) + len(text) > MAX_CHARS:
            flush()
        if not buffer:
            start_page = page
        buffer.append(text)
    flush()
    return chunks


def main(file, force_ocr):
    digest = hashlib.sha256(Path(file).read_bytes()).hexdigest()
    url = os.environ["DATABASE_URL"]
    with psycopg.connect(url) as conn:
        if conn.execute("SELECT 1 FROM documents WHERE hash = %s", (digest,)).fetchone():
            sys.exit("Документот веќе е внесен.")

    lines = clean_lines(read_lines(file, force_ocr))
    chunks = to_chunks(lines, find_headings(lines))

    vectors = []
    for i in range(0, len(chunks), 16):
        result = post("embeddings", {
            "model": "qwen3-embedding-0.6b",
            "input": [f"{h}\n\n{c}" for h, c, _ in chunks[i : i + 16]],
        })
        vectors += [d["embedding"] for d in result["data"]]

    with psycopg.connect(url) as conn:  # една трансакција
        doc_id = conn.execute(
            "INSERT INTO documents (file_name, hash) VALUES (%s, %s) RETURNING id",
            (Path(file).name, digest),
        ).fetchone()[0]
        for (heading_path, content, page), vector in zip(chunks, vectors):
            conn.execute(
                "INSERT INTO chunks (document_id, heading_path, content, page, embedding) "
                "VALUES (%s, %s, %s, %s, %s::vector)",
                (doc_id, heading_path, content, page, json.dumps(vector)),
            )
    print(f"Готово: {len(chunks)} chunks")


main(sys.argv[1], "--ocr" in sys.argv)
```

```bash
python scripts/ingest.py ./dokument.pdf
python scripts/ingest.py ./dokument.pdf --ocr   # ако текстот излегува искривен (стари фонтови)
```

## 6. Пребарување и одговор (`src/lib/rag.ts`, само на сервер)

```ts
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
```

## 7. Провери пред предавање

1. Внеси еден краток PDF (5 страни) пред да пуштиш голем.
2. Испечати ги најдените наслови и спореди со PDF-от.
3. Постави 10 вистински прашања и провери дали точната секција е во првите 6.

Табелите во дигитални PDF може да излезат разместени; за такви документи пробај `--ocr`.
