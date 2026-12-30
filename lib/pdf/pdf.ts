// A small PDF writer for the documents Orbit hands to people (invoices).
//
// Why not a screenshot of the page (html2canvas + jsPDF, as in SharePdfButton):
// that PDF is a picture — heavy, blurry when printed and its text can't be
// selected or searched. This one is real text, needs no package, and gives the
// same file on the server, on a computer and inside the iPhone app.
//
// US Letter, points (72 = 1 inch), y grows down from the top. Helvetica only
// (built into every PDF reader), so any Latin text works: English, Portuguese,
// Spanish. Letters outside that lose their accent, or print as "?".

export const PAGE_W = 612
export const PAGE_H = 792

export type Rgb = readonly [number, number, number]

// Letter widths of Helvetica / Helvetica-Bold, characters 32–255, per 1000.
const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500]
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]

// Characters 128–159 of the PDF's encoding (WinAnsi).
const HIGH = '\u20ac\u0000\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u0000\u017d\u0000\u0000\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u0000\u017e\u0178'

function codes(text: string): number[] {
  const out: number[] = []
  for (const ch of text.normalize('NFC').replace(/\t/g, '  ').replace(/[\u2028\u2029]/g, ' ')) {
    const c = ch.codePointAt(0) as number
    if (c >= 32 && c <= 126) out.push(c)
    else if (c >= 160 && c <= 255) out.push(c)
    else if (c < 32 || (c >= 127 && c < 160) || c === 0xfe0f || c === 0x200d || (c >= 0x200b && c <= 0x200f)) continue
    else if (c === 0x2212) out.push(45)
    else if (HIGH.includes(ch)) out.push(128 + HIGH.indexOf(ch))
    else {
      const base = ch.normalize('NFD').charCodeAt(0)
      out.push(base >= 32 && base <= 126 ? base : 63)
    }
  }
  return out
}

export function textWidth(text: string, size: number, bold = false): number {
  const w = bold ? BOLD : REG
  return codes(text).reduce((s, c) => s + (w[c - 32] ?? 556), 0) * size / 1000
}

/** Breaks a text into lines that fit `width`. Keeps the line breaks typed by the person; a word longer than the line is split. */
export function wrap(text: string, width: number, size: number, bold = false): string[] {
  const out: string[] = []
  for (const para of String(text).replace(/\r/g, '').split('\n')) {
    let line = ''
    for (let word of para.split(/ +/)) {
      const next = line ? `${line} ${word}` : word
      if (textWidth(next, size, bold) <= width) { line = next; continue }
      if (line) out.push(line)
      while (textWidth(word, size, bold) > width) {
        let n = word.length - 1
        while (n > 1 && textWidth(word.slice(0, n), size, bold) > width) n--
        out.push(word.slice(0, n))
        word = word.slice(n)
      }
      line = word
    }
    out.push(line)
  }
  return out
}

/** Width and height of a JPEG, or null when it isn't one. */
export function jpegSize(b: Uint8Array): { w: number; h: number; gray: boolean } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const parts = b[i + 9]
      return parts === 1 || parts === 3 ? { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], gray: parts === 1 } : null
    }
    i += m === 0xff ? 1 : 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return null
}

const num = (n: number) => String(Math.round(n * 100) / 100)

export interface TextOpts { size?: number; bold?: boolean; color?: Rgb; align?: 'left' | 'right' | 'center' }

export class Pdf {
  private pages: string[][] = []
  private page = -1
  private image: { bytes: Uint8Array; w: number; h: number; gray: boolean } | null = null

  constructor(private title: string) { this.addPage() }

  addPage() { this.pages.push([]); this.page = this.pages.length - 1 }
  get pageCount() { return this.pages.length }
  /** Go back to a page already made (footers are written at the end, when the number of pages is known). */
  goTo(i: number) { this.page = i }

  private op(s: string) { this.pages[this.page].push(s) }
  private color(c: Rgb) { return c.map(v => num(v / 255)).join(' ') }

  /** `y` is the baseline. With align right/center, `x` is the right edge / the middle. */
  text(x: number, y: number, s: string, o: TextOpts = {}) {
    const size = o.size ?? 10
    const w = o.align && o.align !== 'left' ? textWidth(s, size, o.bold) : 0
    const at = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x
    const hex = codes(s).map(c => c.toString(16).padStart(2, '0')).join('')
    if (hex) this.op(`BT /${o.bold ? 'B' : 'R'} ${num(size)} Tf ${this.color(o.color ?? [29, 29, 31])} rg ${num(at)} ${num(PAGE_H - y)} Td <${hex}> Tj ET`)
  }

  rect(x: number, y: number, w: number, h: number, fill: Rgb) {
    this.op(`${this.color(fill)} rg ${num(x)} ${num(PAGE_H - y - h)} ${num(w)} ${num(h)} re f`)
  }

  line(x1: number, y: number, x2: number, color: Rgb, width = 0.75) {
    this.op(`${this.color(color)} RG ${num(width)} w ${num(x1)} ${num(PAGE_H - y)} m ${num(x2)} ${num(PAGE_H - y)} l S`)
  }

  /** The document's one picture (the logo), a JPEG, fitted inside the box. Returns the size it took, or null if it can't be read. */
  jpeg(bytes: Uint8Array, x: number, y: number, maxW: number, maxH: number): { w: number; h: number } | null {
    const s = jpegSize(bytes)
    if (!s || !s.w || !s.h) return null
    this.image = { bytes, ...s }
    const k = Math.min(maxW / s.w, maxH / s.h)
    const w = s.w * k, h = s.h * k
    this.op(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(PAGE_H - y - h)} cm /L Do Q`)
    return { w, h }
  }

  output(): Uint8Array<ArrayBuffer> {
    const latin = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b }
    const objs: (string | Uint8Array)[][] = []
    const n = this.pages.length
    const first = 6 // 1 catalog, 2 pages, 3 regular, 4 bold, 5 info, then two per page, then the logo
    const imageId = first + n * 2
    objs.push(['<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>>>>'])
    objs.push([`<</Type/Pages/Count ${n}/Kids[${this.pages.map((_, i) => `${first + i * 2} 0 R`).join(' ')}]>>`])
    for (const f of ['Helvetica', 'Helvetica-Bold']) objs.push([`<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`])
    objs.push([`<</Title<${codes(this.title).map(c => c.toString(16).padStart(2, '0')).join('')}>/Producer(Orbit Constructions)>>`])
    this.pages.forEach((ops, i) => {
      objs.push([`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE_W} ${PAGE_H}]/Resources<</Font<</R 3 0 R/B 4 0 R>>${this.image ? `/XObject<</L ${imageId} 0 R>>` : ''}>>/Contents ${first + i * 2 + 1} 0 R>>`])
      const body = ops.join('\n')
      objs.push([`<</Length ${body.length}>>stream\n${body}\nendstream`])
    })
    if (this.image) {
      const im = this.image
      objs.push([`<</Type/XObject/Subtype/Image/Width ${im.w}/Height ${im.h}/ColorSpace/${im.gray ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode/Length ${im.bytes.length}>>stream\n`, im.bytes, '\nendstream'])
    }
    const chunks: Uint8Array[] = []
    let size = 0
    const push = (x: string | Uint8Array) => { const b = typeof x === 'string' ? latin(x) : x; chunks.push(b); size += b.length }
    push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    const at = objs.map((parts, i) => { const start = size; push(`${i + 1} 0 obj\n`); parts.forEach(push); push('\nendobj\n'); return start })
    const xref = size
    push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${xref}\n%%EOF\n`)
    const out = new Uint8Array(size)
    let p = 0
    for (const c of chunks) { out.set(c, p); p += c.length }
    return out
  }
}
