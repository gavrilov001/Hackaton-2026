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
