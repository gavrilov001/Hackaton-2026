# Plan: PDF upload, sections CRUD and RAG search over typed oRPC

## Goal

Upload a PDF to a TanStack Start endpoint. The server extracts the titles, subtitles and text, stores them as an editable section tree, then tokenizes, chunks and embeds the text for RAG search. No Python and no manual scripts.

## Where we are

- oRPC is wired up: router in `src/orpc/router/`, RPC at `/api/rpc`, OpenAPI at `/api`, typed client in `src/orpc/client.ts`.
- A Python prototype (`scripts/ingest.py`) and `src/lib/rag.ts` showed that the hackathon models work for OCR, embeddings (512 dimensions) and answers.
- Heading detection from plain text was poor on the 194-page textbook: the table of contents, page numbers and ordinary sentences became headings. A cleanup fix was written but not verified.
- The local `rag-db` database holds no documents.

## Design

```
documents.upload (File) ─► store file, status=processing ─► returns documentId
                                   │ background job
        extract lines + font sizes ─► OCR pages without text
        ─► heading candidates ─► qwen4-7 assigns levels
        ─► sections tree ─► token-based chunks ─► embeddings ─► status=ready
```

| Decision | Choice | Reason |
|---|---|---|
| Upload | oRPC procedure with `z.file()` | oRPC sends multipart itself, and the call stays typed |
| Processing | Background job, client polls status | A textbook takes minutes, too long for one request |
| PDF text | `unpdf` (pdf.js) | Runs in Node and gives font size and position per line |
| Headings | Font size and weight pick candidates, the LLM only assigns levels | Should fix the noise, and needs far fewer model calls |
| OCR | `paddleocr-v8`, only for pages without text | The brief says `/ocr` takes inline PDF, so send single pages (`pdf-lib`), to be verified |
| Tokenizer | The embedding model's own, via `@huggingface/tokenizers` | Real token counts for Cyrillic instead of character guesses |
| Chunks | About 500 tokens, 60 overlap, never across sections | Each chunk has one heading path; tune after testing |

## Data model

| Table | Columns |
|---|---|
| `documents` | id, title, fileName, hash (unique), pageCount, status (`processing`, `ready`, `failed`), progress, error, createdAt, updatedAt |
| `document_files` | documentId, data (`bytea`), kept apart so lists stay light and a failed job can be retried |
| `sections` | id, documentId, parentId, level (1–4), position, title, content, pageStart, pageEnd |
| `chunks` | id, sectionId, ordinal, headingPath, content, tokenCount, page, embedding `vector(512)`, search `tsvector` |

All foreign keys cascade on delete. `sections` is the source of truth; `chunks` is derived and can always be rebuilt.

## API

| Procedure | Input → result |
|---|---|
| `documents.upload` | PDF file, optional title → `{ id, status }` |
| `documents.list` / `get` | → documents with status and progress |
| `documents.update` / `delete` | rename, or remove with everything under it |
| `documents.retry` | reprocess a failed document |
| `sections.tree` | documentId → nested titles and subtitles |
| `sections.get` / `create` / `update` / `delete` | usual CRUD |
| `rag.search` | query, optional documentId → chunks with heading path, page, score |
| `rag.ask` | question → answer plus the sources used |

Editing a section keeps search correct:

- **Content change:** rebuild that section's chunks.
- **Title change or move:** rebuild the chunks of that section and all its subsections, because the heading path is part of the embedded text.

## Files

```
src/db/schema.ts                 tables above
src/server/llm.ts                LiteLLM client: one queue per model, backoff
src/server/pdf/extract.ts        lines, fonts, OCR fallback
src/server/pdf/headings.ts       candidates and levels
src/server/pdf/chunk.ts          tokenizer and chunking
src/server/ingest.ts             job: runs the steps, updates status
src/server/rag.ts                hybrid search and answer (from src/lib/rag.ts)
src/orpc/router/documents.ts
src/orpc/router/sections.ts
src/orpc/router/rag.ts
src/orpc/router/index.ts         register the three routers
src/routes/test.tsx              upload form, status, section tree, search box
```

## Implementation steps

Each step ends with a check. Steps 1–5 are the minimum for a demo.

1. **Schema and LLM client.** Replace the prototype tables (they are empty). *Check:* `pnpm db:push` succeeds.
2. **Extraction and headings.** Pure functions plus a small test run on the textbook. *Check:* compare the detected lesson titles with the textbook's own table of contents and record how many match.
3. **Chunking and ingestion job.** *Check:* every section with text has chunks, and none exceeds the token limit.
4. **`documents` router.** Upload, list, get, delete. Limit: PDF only, 40 MB. *Check:* upload through `/api` and watch the status reach `ready`.
5. **`rag` router.** *Check:* 10 real questions, expected section in the top 6.
6. **`sections` router.** CRUD with re-embedding. *Check:* rename a section and find it by its new title.
7. **Test page** at `/test`. *Check:* upload, browse and search in the browser.
8. **Cleanup.** Delete `scripts/`, `src/lib/rag.ts`, `docs/test.pdf` and the outdated guide.

## Risks

| Risk | Handling |
|---|---|
| Vercel limits request bodies to about 4.5 MB and does not suit long background jobs | Run locally or on a long-running server (RepoRun). The textbook is 24 MB |
| Server restarts during a job | On startup mark stuck documents `failed`; use `documents.retry` |
| Some textbook headings extract as Latin letters (`RAZMISLUVAME`) | Detect Latin-only headings and OCR those pages |
| Endpoints have no login | Fine locally. Add an auth check before any shared deployment |
| Models are shared, one request at a time | Queue in `llm.ts`; uploads are processed one by one |
| Hackathon rules: public or anonymised data only | Check the textbook's terms before redistributing it |

## Open questions

The plan assumes the answer in brackets.

1. Where will it be deployed? (RepoRun or local, not Vercel. The RepoRun details were not in the brief you pasted.)
2. Is login needed for the demo? (No.)
3. Should editing a title or text in CRUD update search immediately? (Yes.)
