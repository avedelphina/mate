import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { deflateRawSync } from 'node:zlib'
import test from 'node:test'
import { docxComments, docxNews, docxToMarkdown, docxWithComments, reflow, type OutComment } from '../src/main/docx.ts'
import { importComment, readDocument } from '../src/shared/comments.ts'
import { extractBeside, importComments, pullIn } from '../src/main/context.ts'
import { extract } from '../src/main/twins.ts'

/** A zip of the given parts, as Word makes one: a local header and its data for each, then the central directory. */
function zip(parts: Record<string, string>, stored = false): Buffer {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(parts)) {
    const raw = Buffer.from(text)
    const data = stored ? raw : deflateRawSync(raw)
    const label = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(stored ? 0 : 8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(label.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(stored ? 0 : 8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt32LE(raw.length, 24)
    entry.writeUInt16LE(label.length, 28)
    entry.writeUInt32LE(offset, 42)
    locals.push(local, label, data)
    central.push(entry, label)
    offset += 30 + label.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(parts).length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const p = (properties: string, ...runs: string[]) => `<w:p><w:pPr>${properties}</w:pPr>${runs.join('')}</w:p>`
const r = (text: string, properties = '') => `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`

const styles = `<w:styles ${W}>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Nadpis2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>
  <w:style w:type="paragraph" w:styleId="Bullets"><w:name w:val="List Bullet"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
</w:styles>`
const numbering = `<w:numbering ${W}>
  <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`
const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="x" Target="https://example.com/a b" TargetMode="External"/></Relationships>`
const document = `<?xml version="1.0"?><w:document ${W}><w:body>
  ${p('<w:pStyle w:val="Title"/>', r('Plan'))}
  ${p('<w:pStyle w:val="Heading1"/>', r('Scope'))}
  ${p('', r('Plain, '), r('bold', '<w:b/>'), r(' and '), r('italic', '<w:i/>'), r(' &amp; more &lt;ok&gt;.'))}
  ${p('', r('Off ', '<w:b w:val="0"/>'), r('see '), `<w:hyperlink r:id="rId9">${r('the site')}</w:hyperlink>`)}
  ${p('<w:pStyle w:val="Nadpis2"/>', r('Steps'))}
  ${p('<w:pStyle w:val="Bullets"/>', r('first'))}
  ${p('<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>', r('nested'))}
  ${p('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>', r('one'))}
  ${p('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>', r('two'))}
  ${p('<w:outlineLvl w:val="2"/>', r('By outline'))}
  ${p('')}
  ${p('', r('- not a list'))}
  ${p('<w:pStyle w:val="Nadpis2"/>', r('9.1  Both sides agree that they will cooperate in the framework of this contract.'))}
  ${p('<w:pStyle w:val="Nadpis2"/>', r('The parties undertake the following:'))}
  ${p('<w:pStyle w:val="Nadpis2"/>', r('which are not known to the public,'))}
  ${p('<w:pStyle w:val="Heading1"/>', r('Article II.'))}
  ${p('', r('Sídlo:   Pri  Rajčianke\u00a02927'))}
  <w:tbl>
    <w:tr><w:tc><w:p>${r('Name')}</w:p></w:tc><w:tc><w:p>${r('Port')}</w:p></w:tc></w:tr>
    <w:tr><w:tc><w:p>${r('WinRM | HTTPS')}</w:p></w:tc><w:tc><w:p>${r('5986')}</w:p></w:tc></w:tr>
    <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p>${r('wide')}</w:p></w:tc></w:tr>
  </w:tbl>
</w:body></w:document>`

const expected = [
  '# Plan',
  '',
  '# Scope',
  '',
  'Plain, **bold** and *italic* & more <ok>.',
  '',
  'Off see [the site](https://example.com/a%20b)',
  '',
  '## Steps',
  '',
  '- first',
  '    - nested',
  '',
  '1. one',
  '1. two',
  '',
  '### By outline',
  '',
  '\\- not a list',
  '',
  '9.1 Both sides agree that they will cooperate in the framework of this contract.',
  '',
  'The parties undertake the following:',
  '',
  'which are not known to the public,',
  '',
  '# Article II.',
  '',
  'Sídlo: Pri Rajčianke 2927',
  '',
  '| Name | Port |',
  '| --- | --- |',
  '| WinRM \\| HTTPS | 5986 |',
  '| wide |  |',
  ''
].join('\n')

test('a Word file becomes markdown with its headings, lists, table, bold and links', () => {
  const file = zip({ 'word/document.xml': document, 'word/styles.xml': styles, 'word/numbering.xml': numbering, 'word/_rels/document.xml.rels': rels })
  assert.equal(docxToMarkdown(file), expected)
  // Stored, and not compressed: the same.
  assert.equal(docxToMarkdown(zip({ 'word/document.xml': document, 'word/styles.xml': styles, 'word/numbering.xml': numbering, 'word/_rels/document.xml.rels': rels }, true)), expected)
})

test('footnotes and endnotes are kept, at the end', () => {
  const note = (root: string, each: string, words: string) => `<w:${root} ${W}><w:${each} w:type="separator" w:id="0">${p('')}</w:${each}><w:${each} w:id="1">${p('', r(words))}</w:${each}></w:${root}>`
  const file = zip({
    'word/document.xml': `<w:document ${W}><w:body>${p('', r('The rule.'))}</w:body></w:document>`,
    'word/footnotes.xml': note('footnotes', 'footnote', 'Except on Sundays.'),
    'word/endnotes.xml': note('endnotes', 'endnote', 'Agreed in May.')
  })
  assert.equal(docxToMarkdown(file), 'The rule.\n\nExcept on Sundays.\n\nAgreed in May.\n')
})

test('comments come with their words, authors, replies and state, and none is dropped', () => {
  const on = (id: number, inner: string) => `<w:commentRangeStart w:id="${id}"/>${inner}<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`
  const cell = (inner: string) => `<w:tc>${p('', inner)}</w:tc>`
  const body = [
    p('', r('Pay in '), r('30 days', '<w:b/>'), r('.')),
    p('', r('Then pay in '), on(1, r('30 days')), r(' again.')),
    `<w:tbl><w:tr>${cell(`<w:commentRangeStart w:id="3"/>${r('Term')}`)}${cell(`${r('one year')}<w:commentRangeEnd w:id="3"/>`)}</w:tr></w:tbl>`,
    p('', on(4, ''), r('A point.'))
  ].join('')
  const note = (id: number, author: string, para: string, words: string) => `<w:comment w:id="${id}" w:author="${author}"><w:p w14:paraId="${para}">${r(words)}</w:p></w:comment>`
  const file = zip({
    'word/document.xml': `<w:document ${W}><w:body>${body}</w:body></w:document>`,
    'word/comments.xml': `<w:comments ${W}>${note(1, 'Ann', 'A1', 'Why twice?')}${note(2, 'Bob', 'A2', 'On purpose.')}${note(3, 'Ann', 'A3', 'Across cells.')}${note(4, 'Ann', 'A4', 'Here.')}</w:comments>`,
    'word/commentsExtended.xml': `<w15:commentsEx><w15:commentEx w15:paraId="A1" w15:done="1"/><w15:commentEx w15:paraId="A2" w15:paraIdParent="A1"/></w15:commentsEx>`
  })
  const markdown = docxToMarkdown(file)
  const found = docxComments(file, markdown)
  assert.deepEqual(found.map((each) => [each.anchor, each.author, each.resolved, each.replies.length]), [
    ['30 days', 'Ann', true, 1],
    ['Term | one year', 'Ann', false, 0],
    ['A point.', 'Ann', false, 0]
  ])
  // The second "30 days", not the first.
  assert.equal(found[0].from, markdown.lastIndexOf('30 days'))
  const marked = found.reduce(importComment, markdown)
  const { text, comments } = readDocument(marked)
  assert.equal(text, markdown)
  assert.deepEqual(comments.map((each) => each.start), [null, markdown.indexOf('Term'), markdown.indexOf('A point.')])
  assert.ok(comments.every((each) => each.private))
  // Words that are not there are kept, unanchored.
  const lost = readDocument(importComment(markdown, { anchor: 'not here', from: null, text: 'Kept.', author: 'Ann', resolved: false, replies: [] }))
  assert.deepEqual([lost.comments[0].text, lost.comments[0].start], ['Kept.', null])
})

test('comments are written into a copy of a Word file, which keeps its words and the comments it has', () => {
  const body = [
    p('', r('Pay in '), r('30 days', '<w:b/>'), r('.')),
    p('', r('Then pay in 30'), r(' days again, or '), '<w:commentRangeStart w:id="1"/>', r('else'), '<w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r>', r('.'))
  ].join('')
  const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/comments.xml" ContentType="x"/></Types>'
  const file = zip({
    '[Content_Types].xml': types,
    'word/document.xml': `<w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`,
    'word/_rels/document.xml.rels': '<Relationships><Relationship Id="rId1" Type="x" Target="comments.xml"/></Relationships>',
    // No paragraph IDs, as some tools write it.
    'word/comments.xml': `<w:comments ${W}><w:comment w:id="1" w:author="Ann" w:date="2020-01-01T00:00:00Z"><w:p>${r('Or what?')}</w:p></w:comment></w:comments>`
  })
  const markdown = docxToMarkdown(file)
  const own = (id: string, anchor: string, from: number | null, text: string, more: Partial<OutComment> = {}): OutComment => ({ id, anchor, from, text, author: 'you', resolved: false, replies: [], ...more })
  const comments = [
    own('1', 'else', markdown.indexOf('else'), 'Or what?', { author: 'Ann', resolved: true, replies: [{ text: 'Or nothing.', author: 'you' }] }),
    // The second "30 days", which the file writes in two runs.
    own('2', '30 days', markdown.lastIndexOf('30 days'), 'Again <& why>?', { replies: [{ text: 'A reply.', author: 'Bob' }] }),
    own('3', 'not in it', null, 'Lost words.', { suggestion: 'found words' })
  ]
  assert.deepEqual(docxNews(file, comments).map((each) => [each.id, each.known, each.replies.length, each.state]), [['1', true, 1, true], ['2', false, 1, null], ['3', false, 0, null]])

  const out = docxWithComments(file, markdown, comments, 'Tom Reader')
  assert.equal(out.unplaced, 1)
  // The words of the document are as they were.
  assert.equal(docxToMarkdown(out.file), markdown)
  const back = docxComments(out.file, markdown)
  assert.deepEqual(back.map((each) => [each.author, each.text, each.resolved, each.replies.map((reply) => `${reply.author}: ${reply.text}`)]), [
    ['Ann', 'Or what?', true, ['Tom Reader: Or nothing.']],
    ['Tom Reader', 'Again <& why>?', false, ['Bob: A reply.']],
    ['Tom Reader', 'On “not in it”:\nLost words.\nSuggested text: found words', false, []]
  ])
  assert.equal(back[1].from, markdown.lastIndexOf('30 days'))
  assert.equal(back[1].anchor, '30 days')
  // Written once, there is nothing more to add. The reader goes by their name in the file now.
  assert.deepEqual(docxNews(out.file, comments.slice(0, 2).map((each) => ({ ...each, author: each.author === 'you' ? 'Tom Reader' : each.author, replies: each.replies.map((reply) => ({ ...reply, author: reply.author === 'you' ? 'Tom Reader' : reply.author })) }))), [])
})

test('a backslash before a pipe in a table cell does not undo the escape of the pipe', () => {
  const files = { 'word/document.xml': document.replace('WinRM | HTTPS', 'a \\| b'), 'word/styles.xml': styles, 'word/numbering.xml': numbering, 'word/_rels/document.xml.rels': rels }
  assert.match(docxToMarkdown(zip(files)), /^\| a \\\\\\\| b \| 5986 \|$/m)
})

test('a file that is not a Word file, or is damaged, or is too large, is refused and nothing in it is run', () => {
  assert.throws(() => docxToMarkdown(Buffer.from('not a zip at all, but long enough to be looked at')), /not a zip/)
  assert.throws(() => docxToMarkdown(zip({ 'word/other.xml': '<a/>' })), /no text part/)
  const big = zip({ 'word/document.xml': 'x'.repeat(100) })
  // A part that says it unpacks to more than the ceiling is not unpacked.
  big.writeUInt32LE(0x7fffffff, big.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24)
  assert.throws(() => docxToMarkdown(big), /too large/)
  // A link to a script is not made a link.
  const bad = zip({ 'word/document.xml': `<w:document ${W}><w:body>${p('', `<w:hyperlink r:id="rId1">${r('click')}</w:hyperlink>`)}</w:body></w:document>`, 'word/_rels/document.xml.rels': `<Relationships><Relationship Id="rId1" Target="javascript:alert(1)" TargetMode="External"/></Relationships>` })
  assert.equal(docxToMarkdown(bad), 'click\n')
})

test('the lines of a PDF are joined into paragraphs, and a split word is whole again', () => {
  assert.equal(
    reflow('Collector listens on\nport 5986 and the sub-\nscription is kept.\n\nSecond paragraph\nhere.\n\n- first item\n- second item\n'),
    'Collector listens on port 5986 and the subscription is kept.\n\nSecond paragraph here.\n\n- first item\n- second item\n'
  )
  assert.equal(reflow('One\r\ntwo\r\n'), 'One two\n')
})

test('comments of a file made in a dropbox wait, and go with it when it is pulled in', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-word-'))
  try {
    await mkdir(path.join(root, 'projects/a/dropbox'), { recursive: true })
    const text = 'Pay in 30 days.\n'
    const made = await extractBeside(root, 'a', 'dropbox/terms.docx', text)
    await importComments(root, 'a', made, text, [{ anchor: '30 days', from: 7, text: 'Too long.', author: 'Ann', resolved: false, replies: [] }])
    // Nothing of a comment is in the file.
    assert.doesNotMatch(await readFile(path.join(root, 'projects/a', made), 'utf8'), /@comment/)
    const view = await pullIn(root, 'a', `projects/a/${made}`)
    assert.deepEqual(view.comments.map((each) => [each.text, each.author, each.private, view.text.slice(each.start!, each.start! + 7)]), [['Too long.', 'Ann', true, '30 days']])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('the text of a Word file, which agents read, carries its comments as plain lines, and no comment marker', async () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"'
  const root = await mkdtemp(path.join(tmpdir(), 'mate-twin-docx-'))
  try {
    const file = path.join(root, 'policy.docx')
    const body = `<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Pay in 30 days.</w:t></w:r><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r></w:p>`
    const comments = `<w:comments ${W}><w:comment w:id="1" w:author="Ann"><w:p w14:paraId="A1"><w:r><w:t>Why 30?</w:t></w:r></w:p></w:comment></w:comments>`
    await writeFile(file, zip({ 'word/document.xml': `<w:document ${W}><w:body>${body}</w:body></w:document>`, 'word/comments.xml': comments }))
    const text = await extract(file, '')
    assert.match(text, /Pay in 30 days\./)
    assert.match(text, /## Comments in this Word file/)
    assert.match(text, /- Ann, on "Pay in 30 days\.": Why 30\?/)
    assert.equal(text.includes('<!--'), false, 'a comment marker in the text an agent reads')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
