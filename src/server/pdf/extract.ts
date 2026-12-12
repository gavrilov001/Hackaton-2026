import { getDocumentProxy, renderPageAsImage } from 'unpdf'
import { llmPost } from '#/server/llm'

export type Line = {
  page: number
  text: string
  size: number // font size, 0 for OCR text
  y: number // 0 = bottom of the page, 1 = top
}

type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>

// the OCR endpoint only takes images
async function ocrPage(pdf: Pdf, page: number) {
  const png = await renderPageAsImage(pdf, page, {
    canvasImport: () => import('@napi-rs/canvas'),
    scale: 2,
  })
  const result = await llmPost<{ pages: { markdown: string }[] }>('ocr', {
    model: 'paddleocr-v8',
    document: {
      type: 'image_url',
      image_url: `data:image/png;base64,${Buffer.from(png).toString('base64')}`,
    },
  })
  return result.pages.map((p) => p.markdown).join('\n')
}

/** `only` limits the work to some page numbers. */
export async function extractLines(data: Buffer, only?: number[]) {
  // pdf.js takes ownership of the array it gets, so give it a copy
  const pdf = await getDocumentProxy(new Uint8Array(data))
  const lines: Line[] = []

  for (let number = 1; number <= pdf.numPages; number++) {
    if (only && !only.includes(number)) continue
    const page = await pdf.getPage(number)
    const height = page.getViewport({ scale: 1 }).height
    const { items } = await page.getTextContent()

    const pageLines: Line[] = []
    let text = ''
    let size = 0
    let y = 0
    const flush = () => {
      const clean = text.replace(/\s+/g, ' ').trim()
      if (clean) pageLines.push({ page: number, text: clean, size, y })
      text = ''
      size = 0
    }

    for (const item of items) {
      if (!('str' in item)) continue
      if (item.str.trim()) {
        const itemSize =
          Math.round(Math.hypot(item.transform[2], item.transform[3]) * 2) / 2
        const itemY = item.transform[5] / height
        // a jump in height or font size starts a new line
        if (
          text.trim() &&
          (Math.abs(itemY - y) > 0.008 || Math.abs(itemSize - size) > 1)
        ) {
          flush()
        }
        if (!text.trim()) {
          size = itemSize
          y = itemY
        }
      }
      text += item.str
      if (item.hasEOL) flush()
    }
    flush()

    if (pageLines.reduce((sum, l) => sum + l.text.length, 0) < 50) {
      const ocr = await ocrPage(pdf, number).catch((error) => {
        console.warn(`OCR failed on page ${number}`, error)
        return ''
      })
      for (const raw of ocr.split('\n')) {
        const clean = raw.replace(/^#+\s*/, '').trim()
        if (clean) lines.push({ page: number, text: clean, size: 0, y: 0.5 })
      }
    } else {
      lines.push(...pageLines)
    }
  }

  return { lines, pageCount: pdf.numPages }
}

/** Removes the table of contents, page numbers and repeating page headers. */
export function cleanLines(lines: Line[], pageCount: number) {
  const pages = new Map<number, Line[]>()
  for (const line of lines) {
    const list = pages.get(line.page) ?? []
    list.push(line)
    pages.set(line.page, list)
  }

  const toc = new Set<number>()
  for (const [number, list] of pages) {
    const numbered = list.filter((l) => /\s\d{1,3}$/.test(l.text)).length
    const titled = list.some((l) => /^(содржина|contents)$/i.test(l.text))
    if (titled || (toc.has(number - 1) && numbered > list.length / 3)) {
      toc.add(number)
    }
  }

  const inMargin = (l: Line) => l.size > 0 && (l.y > 0.9 || l.y < 0.1)
  const key = (l: Line) => `${Math.round(l.y * 50)}:${l.text}`
  const repeats = new Map<string, number>()
  for (const line of lines.filter(inMargin)) {
    repeats.set(key(line), (repeats.get(key(line)) ?? 0) + 1)
  }
  const limit = Math.max(3, pageCount * 0.2)

  return lines.filter(
    (l) =>
      !toc.has(l.page) &&
      !(inMargin(l) && (/^\d+$/.test(l.text) || repeats.get(key(l))! > limit)),
  )
}
