import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import type { WordNews } from '../shared/comments'

/**
 * A Word file (.docx) as markdown, with no program and no agent: it is a zip of XML that says which
 * paragraphs are headings, which are list items, and where the tables and the bold are. Pictures,
 * headers and footers are left out. Footnotes come at the end. The file is the reader's own, and still read as
 * something that may be hostile: a size is capped before anything is unpacked, and nothing in it is run.
 */

// ponytail: each part of the zip may unpack to this much, and the zip may hold this many parts. A longer
// document is read in pieces by the text twin, which has no such ceiling.
const MAX_PART = 64 * 1024 * 1024
const MAX_PARTS = 5000

type Entry = { name: string; flags: number; method: number; time: number; crc: number; length: number; data: () => Buffer }

/** What a zip holds, each part still packed. Zip64 is not read. */
function entries(zip: Buffer): Entry[] {
  let end = -1
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 22 - 65535); at -= 1) {
    if (zip.readUInt32LE(at) === 0x06054b50) {
      end = at
      break
    }
  }
  if (end < 0) throw new Error('That is not a Word file: it is not a zip.')
  const count = zip.readUInt16LE(end + 10)
  if (count > MAX_PARTS || count === 0xffff) throw new Error('That Word file has too many parts to read here.')
  let at = zip.readUInt32LE(end + 16)
  const found: Entry[] = []
  for (let part = 0; part < count; part += 1) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new Error('That Word file is damaged.')
    const flags = zip.readUInt16LE(at + 8)
    const method = zip.readUInt16LE(at + 10)
    const time = zip.readUInt32LE(at + 12)
    const crc = zip.readUInt32LE(at + 16)
    const size = zip.readUInt32LE(at + 20)
    const length = zip.readUInt32LE(at + 24)
    const name = zip.toString('utf8', at + 46, at + 46 + zip.readUInt16LE(at + 28))
    const local = zip.readUInt32LE(at + 42)
    at += 46 + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
    const data = () => {
      if (flags & 1) throw new Error('That Word file is encrypted.')
      if (length > MAX_PART || local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50) throw new Error('That Word file is too large, or damaged.')
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      return zip.subarray(start, start + size)
    }
    found.push({ name, flags, method, time, crc, length, data })
  }
  return found
}

/** The parts of a zip that are asked for, by name. */
function unzip(zip: Buffer, wanted: string[]): Map<string, Buffer> {
  const found = new Map<string, Buffer>()
  for (const entry of entries(zip)) {
    if (!wanted.includes(entry.name)) continue
    const data = entry.data()
    if (entry.method === 0) found.set(entry.name, data)
    else if (entry.method === 8) found.set(entry.name, inflateRawSync(data, { maxOutputLength: MAX_PART }))
    else throw new Error('That Word file is compressed in a way that is not read here.')
  }
  return found
}

/** The zip with some parts written anew, or added. Every other part keeps its packed bytes. */
function rezip(zip: Buffer, changed: Map<string, string>): Buffer {
  const old = entries(zip)
  const names = new Set(old.map((each) => each.name))
  const added = [...changed.keys()].filter((name) => !names.has(name)).map((name) => ({ name, flags: 0, method: 8, time: 0x00210000, crc: 0, length: 0, data: () => Buffer.alloc(0) }))
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const entry of [...old, ...added]) {
    const text = changed.get(entry.name)
    const raw = text === undefined ? null : Buffer.from(text)
    const data = raw ? deflateRawSync(raw) : entry.data()
    const name = Buffer.from(entry.name)
    // The sizes are in the header, so nothing follows the data. The name is UTF-8.
    const fields = Buffer.alloc(24)
    fields.writeUInt16LE(20, 0)
    fields.writeUInt16LE((entry.flags & 0x0006) | 0x0800, 2)
    fields.writeUInt16LE(raw ? 8 : entry.method, 4)
    fields.writeUInt32LE(entry.time, 6)
    fields.writeUInt32LE(raw ? crc32(raw) : entry.crc, 10)
    fields.writeUInt32LE(data.length, 14)
    fields.writeUInt32LE(raw ? raw.length : entry.length, 18)
    fields.writeUInt16LE(name.length, 22)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    fields.copy(local, 4)
    const record = Buffer.alloc(46)
    record.writeUInt32LE(0x02014b50, 0)
    record.writeUInt16LE(20, 4)
    fields.copy(record, 6)
    record.writeUInt32LE(offset, 42)
    locals.push(local, name, data)
    central.push(record, name)
    offset += 30 + name.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(central.length / 2, 8)
  end.writeUInt16LE(central.length / 2, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

/** `from` to `to` is the element in the XML, and `open` where its start tag ends. */
type Node = { name: string; attrs: Record<string, string>; children: Node[]; text: string; from: number; open: number; to: number }

const nowhere = (): Node => ({ name: '', attrs: {}, children: [], text: '', from: 0, open: 0, to: 0 })

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
    }
    return ENTITIES[code] ?? whole
  })

/** The XML as a tree. Names keep their prefix (`w:p`). Comments, instructions and CDATA are read as they are. */
function parse(xml: string): Node {
  const root = nowhere()
  const stack = [root]
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
  for (let found = token.exec(xml); found; found = token.exec(xml)) {
    const top = stack[stack.length - 1]
    if (found[1] !== undefined) top.text += found[1]
    else if (found[6] !== undefined) top.text += decode(found[6])
    else if (found[3]) {
      if (found[2]) {
        if (stack.length > 1) stack.pop()!.to = token.lastIndex
        continue
      }
      const attrs: Record<string, string> = {}
      for (const pair of found[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[pair[1]] = decode(pair[2] ?? pair[3] ?? '')
      const node: Node = { name: found[3], attrs, children: [], text: '', from: found.index, open: token.lastIndex, to: token.lastIndex }
      top.children.push(node)
      if (!found[5]) stack.push(node)
    }
  }
  return root
}

const child = (node: Node | undefined, name: string): Node | undefined => node?.children.find((each) => each.name === name)
const kids = (node: Node | undefined, name: string): Node[] => node?.children.filter((each) => each.name === name) ?? []
const val = (node: Node | undefined): string | undefined => node?.attrs['w:val']
/** A switch such as `<w:b/>`: on unless it says it is off. */
const on = (node: Node | undefined): boolean => node !== undefined && !['0', 'false', 'off', 'none'].includes((val(node) ?? '').toLowerCase())

type Style = { name: string; outline: number | null; list: { id: string; level: number } | null }

function styles(xml: string | undefined): Map<string, Style> {
  const found = new Map<string, Style>()
  if (!xml) return found
  for (const style of kids(child(parse(xml), 'w:styles'), 'w:style')) {
    const id = style.attrs['w:styleId']
    if (!id) continue
    const ppr = child(style, 'w:pPr')
    const outline = val(child(ppr, 'w:outlineLvl'))
    const numbering = child(ppr, 'w:numPr')
    found.set(id, {
      name: (val(child(style, 'w:name')) ?? id).toLowerCase(),
      outline: outline !== undefined && /^\d$/.test(outline) ? Number(outline) : null,
      list: numbering && val(child(numbering, 'w:numId')) ? { id: val(child(numbering, 'w:numId'))!, level: Number(val(child(numbering, 'w:ilvl')) ?? 0) } : null
    })
  }
  return found
}

/** For each list and level, whether it counts (`1.`) or has bullets. */
function numbering(xml: string | undefined): (id: string, level: number) => 'bullet' | 'number' {
  const abstracts = new Map<string, Map<number, string>>()
  const lists = new Map<string, string>()
  if (xml) {
    const root = child(parse(xml), 'w:numbering')
    for (const abstract of kids(root, 'w:abstractNum')) {
      const levels = new Map<number, string>()
      for (const level of kids(abstract, 'w:lvl')) levels.set(Number(level.attrs['w:ilvl'] ?? 0), val(child(level, 'w:numFmt')) ?? 'bullet')
      abstracts.set(abstract.attrs['w:abstractNumId'] ?? '', levels)
    }
    for (const list of kids(root, 'w:num')) lists.set(list.attrs['w:numId'] ?? '', val(child(list, 'w:abstractNumId')) ?? '')
  }
  return (id, level) => {
    const format = abstracts.get(lists.get(id) ?? '')?.get(level)
    return format === undefined || format === 'bullet' || format === 'none' ? 'bullet' : 'number'
  }
}

/** Where each `r:id` of the document points, for the links. */
function links(xml: string | undefined): Map<string, string> {
  const found = new Map<string, string>()
  if (!xml) return found
  for (const rel of kids(child(parse(xml), 'Relationships'), 'Relationship')) {
    if (rel.attrs.TargetMode === 'External' && /^(https?:|mailto:)/i.test(rel.attrs.Target ?? '')) found.set(rel.attrs.Id ?? '', rel.attrs.Target)
  }
  return found
}

type Piece = { text: string; bold: boolean; italic: boolean }

/** The words of a paragraph, as pieces that are alike inside, with a link as one piece of its own. */
function pieces(paragraph: Node, targets: Map<string, string>): Piece[] {
  const out: Piece[] = []
  const add = (text: string, bold: boolean, italic: boolean) => {
    if (!text) return
    const last = out[out.length - 1]
    if (last && last.bold === bold && last.italic === italic) last.text += text
    else out.push({ text, bold, italic })
  }
  const run = (node: Node) => {
    const properties = child(node, 'w:rPr')
    const bold = on(child(properties, 'w:b'))
    const italic = on(child(properties, 'w:i'))
    for (const part of node.children) {
      if (part.name === 'w:t') add(part.text, bold, italic)
      else if (part.name === 'w:tab') add(' ', bold, italic)
      else if (part.name === 'w:br' && part.attrs['w:type'] !== 'page') add('  \n', bold, italic)
      else if (part.name === 'w:noBreakHyphen') add('-', bold, italic)
    }
  }
  const walk = (node: Node) => {
    for (const part of node.children) {
      if (part.name === 'w:r') run(part)
      else if (part.name === 'w:hyperlink') {
        const target = targets.get(part.attrs['r:id'] ?? '')
        const inner = pieces(part, targets)
        const text = inner.map((each) => each.text).join('')
        if (target && text.trim()) add(`[${text.trim()}](${target.replace(/[()\s]/g, encodeURIComponent)})`, false, false)
        else for (const each of inner) add(each.text, each.bold, each.italic)
      } else if (part.name === 'w:ins' || part.name === 'w:smartTag' || part.name === 'w:sdt' || part.name === 'w:sdtContent') walk(part)
    }
  }
  walk(paragraph)
  return out
}

/** Bold and italic around the words, with the spaces outside, as markdown wants them. */
function marked(parts: Piece[]): string {
  return parts
    .map(({ text, bold, italic }) => {
      const core = text.replace(/^\s+|\s+$/g, '')
      if (!core || (!bold && !italic)) return text
      const mark = bold && italic ? '***' : bold ? '**' : '*'
      return `${text.slice(0, text.indexOf(core))}${mark}${core}${mark}${text.slice(text.indexOf(core) + core.length)}`
    })
    .join('')
}

/** Runs of spaces, tabs and no-break spaces are one space, as the page shows them. A hard break keeps its two. */
const tidy = (text: string): string => text.replace(/[\u00a0\t]/g, ' ').replace(/ {2,}(?!\n)/g, ' ').trim()

/**
 * Whether the words can be a heading: one short line. Not one that ends with a colon, and not one of
 * more than a few words that ends with a full stop or a semicolon, which is a sentence of the text.
 */
function heading(words: string): boolean {
  const plain = words.replace(/\*+/g, '').trim()
  const count = plain.split(/\s+/).length
  if (plain.length > 100 || count > 15 || plain.includes('\n')) return false
  // A line that ends with a comma or a colon, or starts with a small letter, is the middle of a sentence or a lead-in.
  if (/[,:]$/.test(plain) || /^\p{Ll}/u.test(plain)) return false
  return !(/[.;]$/.test(plain) && count > 6)
}

/** A line that would turn into markdown structure when it is not meant to has its first mark shown as text. */
const literal = (text: string): string => text.replace(/^(#{1,6}\s|[-+*>]\s|\d+[.)]\s|>)/, '\\$1')

/** The text of a Word file, as markdown. */
export function docxToMarkdown(file: Buffer): string {
  const parts = unzip(file, ['word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'word/footnotes.xml', 'word/endnotes.xml'])
  const document = parts.get('word/document.xml')
  if (!document) throw new Error('That is not a Word document: it has no text part.')
  const text = (name: string) => parts.get(name)?.toString('utf8')
  const known = styles(text('word/styles.xml'))
  const kind = numbering(text('word/numbering.xml'))
  const targets = links(text('word/_rels/document.xml.rels'))

  const paragraph = (node: Node): { kind: string; line: string } | null => {
    const properties = child(node, 'w:pPr')
    const style = known.get(val(child(properties, 'w:pStyle')) ?? '')
    const words = tidy(marked(pieces(node, targets)))
    if (!words) return null

    const named = style?.name ?? (val(child(properties, 'w:pStyle')) ?? '').toLowerCase()
    const outline = val(child(properties, 'w:outlineLvl'))
    let level = /^(?:heading|nadpis)\s*(\d)/.exec(named)?.[1]
    if (!level && named === 'title') level = '1'
    if (!level && named === 'subtitle') level = '2'
    if (!level && outline !== undefined && /^\d$/.test(outline)) level = String(Number(outline) + 1)
    if (!level && style?.outline !== null && style?.outline !== undefined) level = String(style.outline + 1)
    // A heading is one line, and its own bold is the heading's. A paragraph that only has a heading's style, such as a clause that
    // is numbered with one, stays a paragraph: a heading is short, and a line that ends like a sentence or leads into a list is not one.
    if (level && heading(words)) return { kind: 'heading', line: `${'#'.repeat(Math.min(6, Math.max(1, Number(level))))} ${words.replace(/\*\*/g, '').replace(/\s*\n\s*/g, ' ')}` }

    const direct = child(properties, 'w:numPr')
    const list = direct ? { id: val(child(direct, 'w:numId')) ?? '0', level: Number(val(child(direct, 'w:ilvl')) ?? 0) } : style?.list
    if (list && list.id !== '0') {
      const level = Math.min(Math.max(list.level, 0), 8)
      const ordered = kind(list.id, level) === 'number'
      // A bulleted list and a numbered one are two lists, even when one follows the other.
      return { kind: ordered ? 'item-number' : 'item-bullet', line: `${'    '.repeat(level)}${ordered ? '1.' : '-'} ${words.replace(/\n\s*/g, ' ')}` }
    }
    return { kind: 'text', line: literal(words) }
  }

  const table = (node: Node): string => {
    const rows = kids(node, 'w:tr').map((row) =>
      kids(row, 'w:tc').flatMap((cell) => {
        const words = kids(cell, 'w:p')
          .map((each) => tidy(marked(pieces(each, targets)).replace(/\s*\n\s*/g, ' ')))
          .filter(Boolean)
          .join(' ')
          // A backslash before a pipe would turn the escape of the pipe into an escaped backslash.
          .replace(/\\(?=\|)|\|/g, (mark) => `\\${mark}`)
        const span = Number(val(child(child(cell, 'w:tcPr'), 'w:gridSpan')) ?? 1)
        return [words, ...Array.from({ length: Math.min(Math.max(span, 1), 50) - 1 }, () => '')]
      })
    )
    const width = Math.max(0, ...rows.map((row) => row.length))
    if (width === 0) return ''
    const line = (row: string[]) => `| ${[...row, ...Array.from({ length: width - row.length }, () => '')].join(' | ')} |`
    return [line(rows[0]), line(Array.from({ length: width }, () => '---')), ...rows.slice(1).map(line)].join('\n')
  }

  const blocks: { kind: string; line: string }[] = []
  const body = (node: Node) => {
    for (const part of node.children) {
      if (part.name === 'w:p') {
        const made = paragraph(part)
        if (made) blocks.push(made)
      } else if (part.name === 'w:tbl') {
        const made = table(part)
        if (made) blocks.push({ kind: 'table', line: made })
      } else if (part.name === 'w:sdt' || part.name === 'w:sdtContent' || part.name === 'w:body') body(part)
    }
  }
  body(child(parse(document.toString('utf8')), 'w:document') ?? nowhere())

  // What is said under the page or after the document is part of what it says: search and agents read it.
  for (const [part, root, each] of [['word/footnotes.xml', 'w:footnotes', 'w:footnote'], ['word/endnotes.xml', 'w:endnotes', 'w:endnote']]) {
    const notes = child(parse(text(part) ?? ''), root)
    for (const note of notes ? kids(notes, each) : []) body(note)
  }

  // Items of one list sit together. Everything else is a paragraph of its own.
  return blocks.map((each, at) => (at > 0 && each.kind.startsWith('item') && blocks[at - 1].kind === each.kind ? `\n${each.line}` : `\n\n${each.line}`)).join('').trim() + '\n'
}

/** A comment of a Word file, and where its words are in the markdown made of the file: `from` is null when they were not found. */
export type WordComment = {
  anchor: string
  from: number | null
  text: string
  author: string
  resolved: boolean
  replies: { text: string; author: string }[]
}

// What the markdown adds, and what a page shows differently: left out when the two texts are set side by side.
const MARKS = /[\s*|\\#]/g

/** The markdown without what the converter put in, and where each character that is left sits in it. */
function bare(markdown: string): { text: string; at: number[] } {
  const skip = new Set<number>()
  const leave = (start: number, length: number) => {
    for (let i = start; i < start + length; i += 1) skip.add(i)
  }
  // List marks and the line under a table's first row.
  for (const found of markdown.matchAll(/^[ \t]*(?:-|1\.) |^\|(?: --- \|)+$/gm)) leave(found.index, found[0].length)
  // Of a link, only its words are in the Word file.
  for (const found of markdown.matchAll(/\[([^\]]*)\]\([^)\s]*\)/g)) {
    leave(found.index, 1)
    leave(found.index + 1 + found[1].length, found[0].length - 1 - found[1].length)
  }
  let text = ''
  const at: number[] = []
  for (let i = 0; i < markdown.length; i += 1) {
    if (skip.has(i) || markdown[i].match(MARKS)) continue
    text += markdown[i]
    at.push(i)
  }
  return { text, at }
}

/** A character of the document's bare text: character `at` of part number `part` of a run. */
type Spot = { run: Node; part: number; at: number }
type Range = { start: number; end?: number }

/** The text of the document, bare, with the run each character is in, and where each comment starts and ends. */
function flow(document: Node) {
  let text = ''
  let paragraph = 0
  const spots: (Spot | null)[] = []
  const ranges = new Map<string, Range>()
  const points = new Map<string, Range>()
  const walk = (node: Node) => {
    node.children.forEach((part, number) => {
      const id = part.attrs['w:id']
      if (part.name === 'w:t' || part.name === 'w:noBreakHyphen') {
        const raw = part.name === 'w:t' ? part.text : '-'
        for (let at = 0; at < raw.length; at += 1) {
          if (raw[at].match(MARKS)) continue
          text += raw[at]
          spots.push(node.name === 'w:r' ? { run: node, part: number, at } : null)
        }
      } else if (part.name === 'w:commentRangeStart') ranges.set(id, { start: text.length })
      else if (part.name === 'w:commentRangeEnd') {
        const range = ranges.get(id)
        if (range) range.end = text.length
      } else if (part.name === 'w:commentReference') points.set(id, { start: paragraph })
      else if (part.name !== 'w:txbxContent' && part.name !== 'mc:Fallback') {
        if (part.name === 'w:p') paragraph = text.length
        walk(part)
        // A comment on a point, not on words: it quotes its paragraph.
        if (part.name === 'w:p') for (const point of points.values()) point.end ??= text.length
      }
    })
  }
  walk(document)
  return { text, spots, ranges, points }
}

type Note = { id: string; key: string; author: string; text: string; done: boolean; parent: string; node: Node }

/** The comments written in a Word file. `parent` is the `key` of the comment a reply answers. */
function notes(comments: string, extended: string): Note[] {
  const said = new Map<string, { parent?: string; done: boolean }>()
  for (const each of child(parse(extended), 'w15:commentsEx')?.children ?? []) {
    said.set(each.attrs['w15:paraId'], { parent: each.attrs['w15:paraIdParent'], done: each.attrs['w15:done'] === '1' })
  }
  return kids(child(parse(comments), 'w:comments'), 'w:comment').map((node) => {
    const paragraphs = kids(node, 'w:p')
    // Word ties a reply to its comment by the last paragraph of each.
    const key = paragraphs[paragraphs.length - 1]?.attrs['w14:paraId'] ?? ''
    return {
      id: node.attrs['w:id'],
      key,
      author: node.attrs['w:author'] ?? '',
      text: paragraphs.map((each) => pieces(each, new Map()).map((piece) => piece.text).join('').trim()).filter(Boolean).join('\n'),
      done: said.get(key)?.done === true,
      parent: said.get(key)?.parent ?? '',
      node
    }
  })
}

/** The comments that answer no other one, each with all that is said under it. */
function threads(read: Note[]): { top: Note; replies: Note[] }[] {
  const byKey = new Map(read.map((each) => [each.key, each]))
  const rootOf = (each: Note) => {
    let top = each
    for (let step = 0; step < read.length; step += 1) {
      const parent = byKey.get(top.parent)
      if (!parent) break
      top = parent
    }
    return top
  }
  return read.filter((each) => rootOf(each) === each).map((top) => ({ top, replies: read.filter((reply) => reply !== top && rootOf(reply) === top) }))
}

/** Which occurrence of `quote` in `text` starts at `at`: its first is 0. */
function nth(text: string, quote: string, at: number): number {
  let count = 0
  for (let i = text.indexOf(quote); i >= 0 && i < at; i = text.indexOf(quote, i + 1)) count += 1
  return count
}

/** Where occurrence number `count` of `quote` starts, or -1. */
function occurrence(text: string, quote: string, count: number): number {
  let found = text.indexOf(quote)
  for (let i = 0; i < count && found >= 0; i += 1) found = text.indexOf(quote, found + 1)
  return found
}

/**
 * The comments of a Word file, each with its replies and whether it is resolved, placed in `markdown`,
 * which is what `docxToMarkdown` made of the same file. Words that occur more than once are told apart
 * by which occurrence they are.
 */
export function docxComments(file: Buffer, markdown: string): WordComment[] {
  const parts = unzip(file, ['word/document.xml', 'word/comments.xml', 'word/commentsExtended.xml'])
  const part = (name: string) => parts.get(name)?.toString('utf8') ?? ''
  const read = notes(part('word/comments.xml'), part('word/commentsExtended.xml'))
  if (read.length === 0) return []
  const { text, ranges, points } = flow(parse(part('word/document.xml')))
  const shown = bare(markdown)
  return threads(read).map(({ top, replies }) => {
    const marked = ranges.get(top.id)
    const range = marked?.end !== undefined && marked.end > marked.start ? marked : points.get(top.id)
    const quote = range ? text.slice(range.start, range.end) : ''
    // The same occurrence in the markdown as in the document: its first, its second, and so on.
    const found = range && quote ? occurrence(shown.text, quote, nth(text, quote, range.start)) : -1
    const from = found < 0 ? null : shown.at[found]
    return {
      anchor: from === null ? quote : markdown.slice(from, shown.at[found + quote.length - 1] + 1),
      from,
      text: top.text,
      author: top.author,
      resolved: top.done,
      replies: replies.map((reply) => ({ text: reply.text, author: reply.author }))
    }
  })
}

/** A comment of Mate's on its way into a Word file. `from` is where its words are in the markdown, when they are there. */
export type OutComment = {
  id: string
  anchor: string
  from: number | null
  text: string
  author: string
  suggestion?: string
  resolved: boolean
  replies: { text: string; author: string }[]
}

const words = (comment: OutComment): string =>
  comment.suggestion === undefined
    ? comment.text
    : [comment.text, comment.suggestion ? `Suggested text: ${comment.suggestion}` : 'Suggested: remove these words.'].filter(Boolean).join('\n')

// ponytail: a comment is the one in the file when author and words are the same. One the reader reworded is added
// again beside the old. Keeping Word's ID in the marker at import would tie them for good.
const same = (a: { author: string; text: string }, b: { author: string; text: string }): boolean => {
  const key = (each: { author: string; text: string }) => `${each.author.trim() || 'unknown'}\n${each.text.replace(/\s+/g, ' ').trim()}`
  return key(a) === key(b)
}

type Work = { comment: OutComment; thread: { top: Note; replies: Note[] } | null; replies: OutComment['replies']; state: boolean | null }

/** Each comment set against those the file has. Those that add nothing are left out. */
function against(read: Note[], comments: OutComment[]): Work[] {
  const free = threads(read)
  return comments.flatMap((comment): Work[] => {
    const at = free.findIndex((each) => same(each.top, { author: comment.author, text: words(comment) }))
    if (at < 0) return [{ comment, thread: null, replies: comment.replies, state: comment.resolved ? true : null }]
    const [thread] = free.splice(at, 1)
    const said = [...thread.replies]
    const replies = comment.replies.filter((reply) => {
      const found = said.findIndex((each) => same(each, reply))
      if (found >= 0) said.splice(found, 1)
      return found < 0
    })
    const state = comment.resolved === thread.top.done ? null : comment.resolved
    return replies.length > 0 || state !== null ? [{ comment, thread, replies, state }] : []
  })
}

function commentParts(file: Buffer) {
  const wanted = ['word/document.xml', 'word/comments.xml', 'word/commentsExtended.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml']
  const parts = unzip(file, wanted)
  const part = (name: string) => parts.get(name)?.toString('utf8') ?? ''
  if (!part('word/document.xml') || !part('[Content_Types].xml')) throw new Error('That is not a Word document: it has no text part.')
  return part
}

export function docxNews(file: Buffer, comments: OutComment[]): WordNews[] {
  const part = commentParts(file)
  return against(notes(part('word/comments.xml'), part('word/commentsExtended.xml')), comments).map(({ comment, thread, replies, state }) => ({
    id: comment.id,
    known: thread !== null,
    replies,
    state
  }))
}

const escape = (text: string): string =>
  text
    // What XML cannot hold is left out.
    .replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** The root element of a part says it knows this namespace, and that a reader that does not may pass it by. */
function knows(xml: string, prefix: string, uri: string): string {
  return xml.replace(/<(?![?!])[^>]*?(?=\/?>)/, (tag) => {
    let out = tag.includes(`xmlns:${prefix}=`) ? tag : `${tag} xmlns:${prefix}="${uri}"`
    if (!out.includes('xmlns:mc=')) out += ' xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'
    const ignored = /mc:Ignorable="([^"]*)"/.exec(out)
    if (!ignored) return `${out} mc:Ignorable="${prefix}"`
    return ignored[1].split(/\s+/).includes(prefix) ? out : out.replace(ignored[0], `mc:Ignorable="${ignored[1]} ${prefix}"`)
  })
}

/** Put `more` at the end of the element `name`, which may be written empty. */
function append(xml: string, name: string, more: string): string {
  const close = xml.lastIndexOf(`</${name}>`)
  if (close >= 0) return xml.slice(0, close) + more + xml.slice(close)
  return xml.replace(new RegExp(`<${name}\\b([^>]*?)/>`), (_, attrs: string) => `<${name}${attrs}>${more}</${name}>`)
}

const MAIN = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml'
const W15 = 'http://schemas.microsoft.com/office/word/2012/wordml'

const rangeStart = (id: number | string) => `<w:commentRangeStart w:id="${id}"/>`
const rangeEnd = (id: number | string) => `<w:commentRangeEnd w:id="${id}"/>`
const reference = (id: number | string) => `<w:r><w:commentReference w:id="${id}"/></w:r>`

/** Where to cut a run, and what goes between: ends of comments before starts. */
type Cut = { part: number; at: number; ends: string; starts: string }

/** The run again as several, with the markers between them. Each piece keeps the run's look. */
function split(xml: string, run: Node, cuts: Cut[]): string {
  const open = xml.slice(run.from, run.open)
  const look = child(run, 'w:rPr')
  const properties = look ? xml.slice(look.from, look.to) : ''
  const text = (value: string) => (value ? `<w:t xml:space="preserve">${escape(value)}</w:t>` : '')
  let out = ''
  let held = ''
  const flush = () => {
    if (held) out += `${open}${properties}${held}</w:r>`
    held = ''
  }
  const put = (cut: Cut) => {
    flush()
    out += cut.ends + cut.starts
  }
  run.children.forEach((part, number) => {
    if (part === look) return
    const here = cuts.filter((cut) => cut.part === number).sort((a, b) => a.at - b.at)
    if (here.length === 0) {
      held += xml.slice(part.from, part.to)
      return
    }
    if (part.name === 'w:t') {
      let done = 0
      for (const cut of here) {
        held += text(part.text.slice(done, cut.at))
        done = cut.at
        put(cut)
      }
      held += text(part.text.slice(done))
    } else {
      for (const cut of here.filter((each) => each.at === 0)) put(cut)
      held += xml.slice(part.from, part.to)
      for (const cut of here.filter((each) => each.at > 0)) put(cut)
    }
  })
  flush()
  return out
}

/**
 * A copy of the Word file with these comments written into it. `markdown` is the text they were made on.
 * What the file already says stays: its words, and its comments with their authors and dates. A comment
 * the file has gets only the replies and the state it lacks. One whose words are not found in the file is
 * put at its end, with the words quoted, and counted in `unplaced`. `name` stands for the reader.
 */
export function docxWithComments(file: Buffer, markdown: string, comments: OutComment[], name: string, now = new Date()): { file: Buffer; unplaced: number } {
  const part = commentParts(file)
  let body = part('word/document.xml')
  let written = part('word/comments.xml')
  let said = part('word/commentsExtended.xml')
  const read = notes(written, said)
  const work = against(read, comments)

  let nextId = Math.max(0, ...read.map((each) => Number(each.id) || 0)) + 1
  const used = new Set([...`${body}${written}`.matchAll(/w14:paraId="([^"]*)"/g)].map((found) => found[1].toUpperCase()))
  let seed = 0x2a000000
  const paraId = () => {
    let id = ''
    do id = (seed += 1).toString(16).toUpperCase().padStart(8, '0')
    while (used.has(id))
    return id
  }

  let added = ''
  let state = ''
  const date = now.toISOString().replace(/\.\d+Z$/, 'Z')
  /** Writes one comment, and gives its number and the key a reply names it by. */
  const note = (words: string, author: string, parent: string, done: boolean) => {
    const id = nextId++
    const key = paraId()
    const who = author === 'you' ? name : author
    const initials = who.split(/\s+/).map((each) => each[0] ?? '').join('').slice(0, 4)
    const lines = words.split(/\r?\n/).filter((line) => line.trim())
    const paragraphs = (lines.length > 0 ? lines : ['']).map((line, at, all) => `<w:p${at === all.length - 1 ? ` w14:paraId="${key}"` : ''}><w:r><w:t xml:space="preserve">${escape(line)}</w:t></w:r></w:p>`)
    added += `<w:comment w:id="${id}" w:author="${escape(who)}" w:date="${date}" w:initials="${escape(initials)}">${paragraphs.join('')}</w:comment>`
    state += `<w15:commentEx w15:paraId="${key}"${parent ? ` w15:paraIdParent="${parent}"` : ''} w15:done="${done ? 1 : 0}"/>`
    return { id, key }
  }

  const document = parse(body)
  const { text, spots } = flow(document)
  const shown = bare(markdown)
  const cuts = new Map<Node, Cut[]>()
  const cut = (spot: Spot, after: number): Cut => {
    const list = cuts.get(spot.run) ?? []
    cuts.set(spot.run, list)
    let found = list.find((each) => each.part === spot.part && each.at === spot.at + after)
    if (!found) list.push((found = { part: spot.part, at: spot.at + after, ends: '', starts: '' }))
    return found
  }
  let unplaced = 0
  let tail = ''
  // Replies to comments the file has are put next to their markers, once the runs are cut.
  const replied: { to: string; ids: number[] }[] = []
  const known: { thread: Note; done: boolean }[] = []

  for (const { comment, thread, replies, state: done } of work) {
    if (thread) {
      let key = thread.top.key
      // A file made by another tool may not name the paragraph a reply must point to.
      if (!key) {
        const paragraphs = kids(thread.top.node, 'w:p')
        const last = paragraphs[paragraphs.length - 1]
        if (!last) continue
        key = paraId()
        const tag = written.slice(thread.top.node.from, thread.top.node.to)
        const at = last.from - thread.top.node.from + '<w:p'.length
        written = written.replace(tag, () => `${tag.slice(0, at)} w14:paraId="${key}"${tag.slice(at)}`)
      }
      const ids = replies.map((reply) => note(reply.text, reply.author, key, false).id)
      if (ids.length > 0) replied.push({ to: thread.top.id, ids })
      // Word threads a reply under a comment that has an entry of its own, so one is made when it has none.
      known.push({ thread: { ...thread.top, key }, done: done ?? thread.top.done })
      continue
    }
    const from = comment.from ?? markdown.indexOf(comment.anchor)
    // The anchor in the bare text of the markdown, and the same occurrence of it in the document.
    const first = from < 0 ? -1 : shown.at.findIndex((at) => at >= from)
    let length = 0
    while (first >= 0 && first + length < shown.at.length && shown.at[first + length] < from + comment.anchor.length) length += 1
    const quote = first < 0 ? '' : shown.text.slice(first, first + length)
    let found = quote ? occurrence(text, quote, nth(shown.text, quote, first)) : -1
    // The markdown may have been typed in since: then the first place that reads the same.
    if (found < 0 && quote) found = text.indexOf(quote)
    const start = found < 0 ? null : spots[found]
    const end = found < 0 ? null : spots[found + quote.length - 1]
    const top = note(start && end ? words(comment) : `On “${comment.anchor}”:\n${words(comment)}`, comment.author, '', comment.resolved)
    const ids = [top.id, ...replies.map((reply) => note(reply.text, reply.author, top.key, false).id)]
    if (start && end) {
      cut(start, 0).starts += ids.map(rangeStart).join('')
      cut(end, 1).ends += ids.map((id) => rangeEnd(id) + reference(id)).join('')
    } else {
      unplaced += 1
      tail += ids.map(reference).join('')
    }
  }

  // From the end, so that what is still to be cut stays where it was.
  for (const [run, list] of [...cuts].sort((a, b) => b[0].from - a[0].from)) body = body.slice(0, run.from) + split(body, run, list) + body.slice(run.to)
  for (const { to, ids } of replied) {
    const id = to.replace(/[^\w-]/g, '')
    body = body.replace(new RegExp(`<w:commentRangeStart\\b[^>]*w:id="${id}"[^>]*/>`), (mark) => mark + ids.map(rangeStart).join(''))
    body = body.replace(new RegExp(`<w:commentRangeEnd\\b[^>]*w:id="${id}"[^>]*/>`), (mark) => mark + ids.map(rangeEnd).join(''))
    body = body.replace(new RegExp(`<w:r\\b[^>]*>(?:(?!</w:r>)[\\s\\S])*?<w:commentReference\\b[^>]*w:id="${id}"[^>]*/>\\s*</w:r>`), (mark) => mark + ids.map(reference).join(''))
  }
  if (tail) {
    const last = kids(child(child(parse(body), 'w:document'), 'w:body'), 'w:p').pop()
    if (!last) body = body.replace('<w:body>', () => `<w:body><w:p>${tail}</w:p>`)
    else if (last.open === last.to) body = `${body.slice(0, last.from)}<w:p>${tail}</w:p>${body.slice(last.to)}`
    else {
      const close = body.lastIndexOf('</', last.to - 1)
      body = body.slice(0, close) + tail + body.slice(close)
    }
  }

  const changed = new Map<string, string>([['word/document.xml', body]])
  let rels = part('word/_rels/document.xml.rels') || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
  let types = part('[Content_Types].xml')
  /** A part the file did not have is named to Word: what it is, and that the document uses it. */
  const declare = (file: string, relation: string, type: string) => {
    if (!rels.includes(`Target="${file}"`) && !rels.includes(`Target="/word/${file}"`)) rels = append(rels, 'Relationships', `<Relationship Id="rIdMate${file.replace(/\W/g, '')}" Type="${relation}" Target="${file}"/>`)
    if (!types.includes(`PartName="/word/${file}"`)) types = append(types, 'Types', `<Override PartName="/word/${file}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`)
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  if (added || written !== part('word/comments.xml') || known.length > 0) {
    written = knows(written || `${head}<w:comments xmlns:w="${MAIN}"></w:comments>`, 'w14', W14)
    changed.set('word/comments.xml', append(written, 'w:comments', added))
    declare('comments.xml', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments', 'comments')
  }
  if (state || known.length > 0) {
    said = knows(said || `${head}<w15:commentsEx xmlns:w15="${W15}"></w15:commentsEx>`, 'w15', W15)
    for (const { thread, done } of known) {
      const entry = new RegExp(`<w15:commentEx\\b[^>]*w15:paraId="${thread.key}"[^>]*/>`)
      if (entry.test(said)) said = said.replace(entry, (tag) => (tag.includes('w15:done=') ? tag.replace(/w15:done="[^"]*"/, `w15:done="${done ? 1 : 0}"`) : tag.replace('/>', ` w15:done="${done ? 1 : 0}"/>`)))
      else state += `<w15:commentEx w15:paraId="${thread.key}" w15:done="${done ? 1 : 0}"/>`
    }
    changed.set('word/commentsExtended.xml', append(said, 'w15:commentsEx', state))
    declare('commentsExtended.xml', 'http://schemas.microsoft.com/office/2011/relationships/commentsExtended', 'commentsExtended')
  }
  changed.set('word/_rels/document.xml.rels', rels)
  changed.set('[Content_Types].xml', types)
  return { file: rezip(file, changed), unplaced }
}

/**
 * The text of a PDF as paragraphs. It comes with a line break at the end of each line of the page, so
 * the lines of a paragraph are joined, a word that was split at the end of a line is whole again, and
 * a blank line, or a line that starts a list, is left as it was.
 */
export function reflow(text: string): string {
  return (
    text
      .replace(/\r\n?/g, '\n')
      .split(/\n{2,}/)
      .map((paragraph) => {
        const lines = paragraph.split('\n').map((line) => line.trim()).filter(Boolean)
        let out = ''
        for (const line of lines) {
          if (!out) out = line
          else if (/^([•▪◦·*-]|\d+[.)])\s/.test(line)) out += `\n${line}`
          else if (/[\p{L}]-$/u.test(out) && /^\p{Ll}/u.test(line)) out = out.slice(0, -1) + line
          else out += ` ${line}`
        }
        return out
      })
      .filter(Boolean)
      .join('\n\n') + '\n'
  )
}
