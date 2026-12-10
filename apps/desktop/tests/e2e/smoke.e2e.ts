import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { js, launch } from './drive.ts'

const names = (selector: string) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].map((each) => each.textContent + (each.classList.contains('active') ? '*' : ''))`
const mac = process.platform === 'darwin'

/** Do what a menu of the rail offers, from the palette. A menu of the system cannot be pressed from a test. */
async function fromPalette(app: Awaited<ReturnType<typeof launch>>, label: string): Promise<void> {
  await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: ${mac}, ctrlKey: ${!mac}, bubbles: true }))`)
  await app.until(`document.querySelector('dialog.palette')?.open === true`, 'the palette')
  await app.press('dialog.palette .row span:first-child', label)
}

test('the window, on the example context: a comment into the file, the tree, a pane, the conversation on the page', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-e2e-'))
  const context = path.join(root, 'example')
  await cp(path.resolve(import.meta.dirname, '../../../../contexts/_example'), context, { recursive: true })
  const project = path.join(context, 'projects/document-review')
  // Tags for the tag view: one nested, and both on the same file.
  const readme = path.join(project, 'README.md')
  await writeFile(readme, `---\ntags: guide/start, example\n---\n${await readFile(readme, 'utf8')}`)
  // A reference, as if the reader had added it on an earlier day: a folder outside the context. The dialog that adds one cannot be pressed here.
  const antifragile = path.join(await realpath(root), 'antifragile')
  await mkdir(antifragile)
  // A picture the reader gave to a folder on an earlier day, kept in the context's private folder.
  await mkdir(path.join(context, '.mate/projects/document-review'), { recursive: true })
  await writeFile(path.join(context, '.mate/projects/document-review/icons.json'), JSON.stringify({ draft: '📝' }))
  const app = await launch(context, { 'references.json': JSON.stringify({ [await realpath(context)]: [{ name: 'antifragile', path: antifragile, about: 'Look here for antifragile principles.', kind: 'folder' }] }) })
  try {
    // The folder on the command line is the open context. No folder dialog is involved.
    await app.until(`document.querySelector('.rail h2')?.textContent === 'example'`, 'the context is open')
    await app.press('.rail .row', 'document-review')
    await app.until(`document.querySelectorAll('.projects .tree .row').length > 0`, 'the project is open')
    await app.until(`document.querySelector('.projects .tree summary .emoji')?.textContent === '📝'`, 'the picture the reader gave to the draft folder')
    assert.deepEqual(await app.page(names('.margin .tabs > *')), ['Review*', 'Notes', 'Sessions', 'Chat', 'tasks', 'workflow', ''])
    // Every file of the project is in the tree, those in folded folders too. The draft is the one on the page. The panes are in the margin, and in the context, not in the project.
    assert.deepEqual(
      (await app.page<string[]>(names('.projects .tree .row'))).sort(),
      ['README.md', 'README.md', 'count-words.py', 'document.md*', 'intents.md', 'principles.md']
    )
    // The tree can show the files under their tags instead: a slash nests a tag, and a file is under each of its tags.
    await app.until(`!!document.querySelector('.projects .tree-view')`, 'the switch to the tags')
    await app.press('.projects .tree-view button', 'Tags')
    await app.until(`document.querySelectorAll('.projects .tree .row').length === 2`, 'the tag view')
    assert.deepEqual(await app.page(names('.projects .tree summary')), ['example', 'guide', 'start'])
    assert.deepEqual(await app.page(names('.projects .tree .row')), ['README.md', 'README.md'])
    await app.press('.projects .tree-view button', 'Files')
    await app.until(`document.querySelectorAll('.projects .tree .row').length === 6`, 'the files again')

    // The margin does not hold the intents or the principles. The rail has a row for each, and the page has them.
    assert.equal(await app.page(`!!document.querySelector('.margin details')`), false)
    assert.deepEqual(await app.page(names('.projects .steering:not(.pages) .row')), ['Intents', 'Principles'])
    // Graph and References are rows of the same kind under them, each with how many it holds.
    assert.deepEqual(await app.page(names('.projects .steering.pages .row')), ['Graph', 'References 1'])
    const intents = path.join(project, 'intents.md')
    const before = await readFile(intents, 'utf8')

    // A row opens the file on the page, where the reader types it, and the page shows what was saved.
    await app.press('.projects .steering .row', 'Intents')
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('projects/document-review/intents.md')`, 'the intents on the page')
    await app.press('.center .bar button', 'Edit')
    await app.until(`!!document.querySelector('.center textarea.editor')`, 'the intents open to type in on the page')
    await app.page(`(() => {
      const box = document.querySelector('.center textarea.editor')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, box.value + 'Typed on the page.\\n')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.press('.center .bar button', 'Save')
    await app.until(`!document.querySelector('.center textarea.editor') && document.querySelector('.center .page.prose').textContent.includes('Typed on the page.')`, 'the intents saved and shown on the page')
    assert.equal(await readFile(intents, 'utf8'), before + 'Typed on the page.\n')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // Select a passage, comment on it, and find the comment in the file under the passage.
    const passage = 'The shelf copy stays as it was until you publish.'
    const select = (words = passage) =>
      app.page(`(() => {
        const page = document.querySelector('.page')
        const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = node.data.indexOf(${JSON.stringify(words)})
          if (at < 0) continue
          const range = document.createRange()
          range.setStart(node, at)
          range.setEnd(node, at + ${words.length})
          getSelection().removeAllRanges()
          getSelection().addRange(range)
          page.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
          return true
        }
        throw new Error('The passage is not on the page.')
      })()`)
    // What else is near the passage goes on the page as a question, and the draft is back on Esc.
    await select()
    await app.until(`!!document.querySelector('.popover.menu')`, 'the menu under the selection')
    await app.press('.popover.menu button', 'Near it')
    await app.until(`document.querySelector('.center .question h1')?.textContent === 'Near “${passage}”'`, 'what is near it, on the page')
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    await app.until(`!document.querySelector('.center .question') && !document.querySelector('.popover')`, 'the draft again, with no menu')

    await select()
    await app.until(`!!document.querySelector('.popover.menu')`, 'the menu under the selection')
    await app.press('.popover.menu button', 'Comment')
    await app.until(`!!document.querySelector('.composer textarea[aria-label="Note"]')`, 'the form for the note')
    await app.page(`(() => {
      const note = document.querySelector('.composer textarea[aria-label="Note"]')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(note, 'Said by the test.')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.press('.composer footer button', 'Add to the file')
    await app.until(`document.querySelectorAll('.thread').length === 2`, 'the new thread in the margin')
    // A new comment is the reader's own: it is in the context, and the draft is as it was.
    assert.doesNotMatch(await readFile(path.join(project, 'draft/document.md'), 'utf8'), /Said by the test/)
    assert.match(await readFile(path.join(context, '.mate/projects/document-review/draft/document.md.comments.md'), 'utf8'), /"text":"Said by the test\."/)

    // The comment can be changed and closed from the margin. It ends as it began, so the steps below find it so.
    const inThread = (words: string, label: string) =>
      app.page(`(() => {
        const thread = [...document.querySelectorAll('.thread')].find((each) => each.textContent.includes(${JSON.stringify(words)}))
        ;[...thread.querySelectorAll('button')].find((each) => each.textContent === ${JSON.stringify(label)}).click()
      })()`)
    // Shared, it is written into the file under its passage. Made private, it leaves again. It ends shared, as the steps below expect.
    await inThread('Said by the test.', 'Share')
    await app.until(`[...document.querySelectorAll('.thread')].some((each) => each.textContent.includes('Said by the test.') && each.textContent.includes('Make private'))`, 'the comment, shared')
    const draft = (await readFile(path.join(project, 'draft/document.md'), 'utf8')).split('\n')
    assert.match(draft[draft.indexOf(passage) + 1], /^<!-- @comment\{.*"text":"Said by the test\.".*\} -->$/)
    await inThread('Said by the test.', 'Make private')
    await app.until(`[...document.querySelectorAll('.thread')].some((each) => each.textContent.includes('Said by the test.') && each.textContent.includes('Share'))`, 'the comment, private again')
    assert.doesNotMatch(await readFile(path.join(project, 'draft/document.md'), 'utf8'), /Said by the test/)
    await inThread('Said by the test.', 'Share')
    await app.until(`[...document.querySelectorAll('.thread')].some((each) => each.textContent.includes('Said by the test.') && each.textContent.includes('Make private'))`, 'the comment, shared again')
    await inThread('Said by the test.', 'Edit')
    await app.until(`!!document.querySelector('.thread textarea[aria-label="Comment"]')`, 'the comment, open for change')
    await app.page(`(() => {
      const box = document.querySelector('.thread textarea[aria-label="Comment"]')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Changed by the test.')
      box.form.requestSubmit()
    })()`)
    await app.until(`[...document.querySelectorAll('.thread .note')].some((each) => each.textContent === 'Changed by the test.')`, 'the new words')
    assert.match(await readFile(path.join(project, 'draft/document.md'), 'utf8'), /"text":"Changed by the test\."/)
    await inThread('Changed by the test.', 'Resolve')
    await app.until(`!![...document.querySelectorAll('.thread.resolved')].find((each) => each.textContent.includes('Changed by the test.'))`, 'the comment, resolved')
    assert.match(await readFile(path.join(project, 'draft/document.md'), 'utf8'), /"status":"resolved"/)
    await inThread('Changed by the test.', 'Reopen')
    await app.until(`!document.querySelector('.thread.resolved')`, 'the comment, open again')
    await inThread('Changed by the test.', 'Edit')
    await app.page(`(() => {
      const box = document.querySelector('.thread textarea[aria-label="Comment"]')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Said by the test.')
      box.form.requestSubmit()
    })()`)
    await app.until(`[...document.querySelectorAll('.thread .note')].some((each) => each.textContent === 'Said by the test.')`, 'the first words again')

    // The page holds hidden markup, and a selection is counted in the file, not in what the reader sees.
    // A word picked after markup lands on its own line, and a passage over markup is found as it is written.
    const marked = '**a** **b** **bb**\n\nbb\n\nA **big** word here.\n'
    await writeFile(path.join(project, 'draft/inline.md'), marked)
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'inline.md')`, 'inline.md in the tree')
    await app.press('.projects .tree .row', 'inline.md')
    await app.until(`document.querySelector('.page')?.textContent === ${JSON.stringify(marked)}`, 'the page holds the file, markup and all')
    const span = (first: string, last: string) =>
      app.page(`(() => {
        const page = document.querySelector('.page')
        const nodes = []
        const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node)
        const head = nodes.findLast((node) => node.data.includes(${JSON.stringify(first)}))
        const tail = nodes.findLast((node) => node.data.includes(${JSON.stringify(last)}))
        const range = document.createRange()
        range.setStart(head, head.data.lastIndexOf(${JSON.stringify(first)}))
        range.setEnd(tail, tail.data.lastIndexOf(${JSON.stringify(last)}) + ${last.length})
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        page.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      })()`)
    const note = async (words: string) => {
      await app.until(`!!document.querySelector('.popover.menu')`, 'the menu under the selection')
      await app.press('.popover.menu button', 'Comment')
      await app.until(`!!document.querySelector('.composer textarea[aria-label="Note"]')`, 'the form for the note')
      await app.page(`(() => {
        const note = document.querySelector('.composer textarea[aria-label="Note"]')
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(note, ${JSON.stringify(words)})
        note.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
      await app.press('.composer footer button', 'Add to the file')
      await app.until(`[...document.querySelectorAll('.thread .note')].some((each) => each.textContent.includes(${js(words)}))`, 'the new thread')
    }
    await span('bb', 'bb')
    await note('The second bb.')
    await span('A ', ' word')
    await note('Over markup.')
    // Both comments are private: the draft has no marker, and the context holds them with the line each sits under.
    assert.doesNotMatch(await readFile(path.join(project, 'draft/inline.md'), 'utf8'), /@comment/)
    const kept = await readFile(path.join(context, '.mate/projects/document-review/draft/inline.md.comments.md'), 'utf8')
    assert.match(kept, /"text":"The second bb\."/)
    assert.match(kept, /"anchor":"A \*\*big\*\* word".*"text":"Over markup\."/)

    // A folder is made from the rail, shows while it is empty, and a draft in it is a draft.
    await fromPalette(app, 'New folder…')
    await app.until(`!!document.querySelector('input[aria-label="Name of the new folder"]')`, 'the field for the folder')
    await app.page(`(() => {
      const field = document.querySelector('input[aria-label="Name of the new folder"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'draft/contracts')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.form.requestSubmit()
    })()`)
    await app.until(`[...document.querySelectorAll('.projects .tree summary')].some((each) => each.textContent === 'contracts')`, 'the new folder in the tree')
    await writeFile(path.join(project, 'draft/contracts/nda.md'), '# NDA\n\nBoth sides keep it secret.\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'nda.md')`, 'the draft in the folder')
    await app.press('.projects .tree .row', 'nda.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('contracts/nda.md') && !!document.querySelector('.center .bar button.quiet')`, 'the draft in the folder, open for review')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // The tags in a document's front matter show in its bar and in the rail, and a click searches for them.
    await writeFile(path.join(project, 'draft/tagged.md'), '---\ntags: alpha, beta\nstatus: final\n---\n# Tagged\n\nText.\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'tagged.md')`, 'the tagged draft in the tree')
    await app.press('.projects .tree .row', 'tagged.md')
    await app.until(`${names('.center .bar .tag')}.join() === '#alpha,#beta'`, 'its tags in the bar')
    await app.until(`document.querySelector('.center .bar .status.final')?.textContent === 'Final' && ${names('.projects .tree .row.final')}.join() === 'tagged.md*'`, 'its status, in the bar and in the tree')
    assert.equal(await app.page(`document.querySelector('.center .bar button.act.fit') !== null`), true)
    await app.until(`[...document.querySelectorAll('.tag-list .tag')].some((each) => each.textContent.startsWith('#alpha'))`, 'the tags in use, in the rail')
    await app.press('.center .bar .tag', '#alpha')
    await app.until(`document.querySelector('input.search').value === '#alpha' && document.querySelector('.rail').textContent.includes('Tagged')`, 'the search for the tag finds the draft')
    await app.page(`document.querySelector('input.search').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // A row is dragged into a folder and the file moves, and a folder of the drafts has a plus for a draft in it.
    const drag = (rowText: string, folder: string) =>
      app.page(`(() => {
        const row = [...document.querySelectorAll('.projects .tree .row')].find((each) => each.textContent === ${JSON.stringify(rowText)})
        const target = [...document.querySelectorAll('.projects .tree summary')].find((each) => each.textContent === ${JSON.stringify(folder)})
        const data = new DataTransfer()
        row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }))
        target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }))
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
      })()`)
    await drag('inline.md', 'contracts')
    // The file is moved in the folder on disk; the tree follows when the window has read it again.
    for (let waited = 0; !existsSync(path.join(project, 'draft/contracts/inline.md')); waited += 50) {
      if (waited > 5000) throw new Error('The file was not moved.')
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.equal(existsSync(path.join(project, 'draft/inline.md')), false)
    // It came with its comments, which are in the context under the file's new place.
    assert.doesNotMatch(await readFile(path.join(project, 'draft/contracts/inline.md'), 'utf8'), /@comment/)
    assert.match(await readFile(path.join(context, '.mate/projects/document-review/draft/contracts/inline.md.comments.md'), 'utf8'), /"text":"Over markup\."/)
    await app.page(`[...document.querySelectorAll('.projects .tree summary')].find((each) => each.textContent === 'contracts').querySelector('.add').click()`)
    await app.until(`document.querySelector('input[aria-label="Name of the new document"]')?.placeholder === 'Name of the document in contracts'`, 'the name of a draft in the folder')
    await app.page(`(() => {
      const field = document.querySelector('input[aria-label="Name of the new document"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'terms')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('.center .bar').textContent.includes('contracts/terms.md')`, 'the new draft, in the folder')
    assert.equal(await readFile(path.join(project, 'draft/contracts/terms.md'), 'utf8'), '# terms\n')
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    // With a template in the context, a new draft can start as it, its name filled in.
    await mkdir(path.join(context, 'templates'))
    await writeFile(path.join(context, 'templates/meeting.md'), '# {{title}}\n\n## Decisions\n')
    await app.page(`[...document.querySelectorAll('.projects .tree summary')].find((each) => each.textContent === 'contracts').querySelector('.add').click()`)
    await app.until(`document.querySelectorAll('.tree-new select option').length === 2`, 'the templates to choose from')
    assert.deepEqual(await app.page(names('.tree-new select option')), ['Blank', 'meeting'])
    await app.page(`(() => {
      const select = document.querySelector('.tree-new select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'meeting.md')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await app.page(`(() => {
      const field = document.querySelector('input[aria-label="Name of the new document"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'kickoff')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('.center .bar').textContent.includes('contracts/kickoff.md')`, 'the draft from the template')
    assert.equal(await readFile(path.join(project, 'draft/contracts/kickoff.md'), 'utf8'), '# kickoff\n\n## Decisions\n')
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // A markdown file that is not a draft is reviewed too. Its comment is kept in the context, and it cannot be published.
    const material = '# Material\n\nThe collector listens here.\n'
    await writeFile(path.join(project, 'material.md'), material)
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'material.md')`, 'the material in the tree')
    await app.press('.projects .tree .row', 'material.md')
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('material.md') && !!document.querySelector('.page')`, 'the material open for review')
    // A file opened by a click is a preview, and the next one takes its place. A double click keeps it.
    const keepTab = (name: string) => app.page(`[...document.querySelectorAll('.projects .tree .row')].find((each) => each.textContent === ${JSON.stringify(name)}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`)
    await keepTab('material.md')
    assert.equal(await app.page(`[...document.querySelectorAll('.center .bar button')].map((each) => each.textContent.trim()).join()`), 'Open in editor,Chat about this,Edit,Compare…,Tags…,Properties…,Linked from…')
    await span('collector', 'collector')
    await note('Which port?')
    assert.equal(await readFile(path.join(project, 'material.md'), 'utf8'), material, 'the file is as it was')
    assert.match(await readFile(path.join(context, '.mate/projects/document-review/material.md.comments.md'), 'utf8'), /Which port\?/)
    await app.press('.projects .tree .row', 'intents.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('intents.md')`, 'the intents')
    await keepTab('intents.md')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // The files that were open are tabs. A tab opens its file, and its cross closes it and goes to the one beside it.
    await app.until(`document.querySelector('.doc-tab.active')?.textContent.includes('document.md') && [...document.querySelectorAll('.doc-tab')].some((each) => each.textContent.includes('material.md'))`, 'the open files as tabs')
    assert.deepEqual(await app.page(`[...document.querySelectorAll('.doc-tab.preview')].map((each) => each.textContent)`), ['document.md'], 'the file that was not kept is the preview')
    await app.page(`[...document.querySelectorAll('.doc-tab button[role=tab]')].find((each) => each.textContent === 'material.md').click()`)
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('material.md')`, 'the material, by its tab')
    await app.page(`[...document.querySelectorAll('.doc-tab')].find((each) => each.textContent === 'material.md').querySelector('.close').click()`)
    await app.until(`![...document.querySelectorAll('.doc-tab')].some((each) => each.textContent === 'material.md')`, 'the tab closed')
    await app.until(`(() => { const tab = document.querySelector('.doc-tab.active'); return !!tab && tab.textContent !== 'material.md' && document.querySelector('.center .bar').textContent.includes(tab.textContent.replace(/^.*\\//, '')) })()`, 'the file beside it open')

    // Another document of the project can be read beside the page. It is only read, and the page is as it was.
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft')
    await app.press('.center .bar button', 'Compare…')
    await app.until(`document.querySelector('dialog.palette')?.open === true`, 'the palette, with the documents to compare')
    await app.press('dialog.palette .row span:first-child', 'Compare with material.md')
    await app.until(`document.querySelector('.compare-col .page')?.textContent.includes('The collector listens here.')`, 'the document beside the page')
    assert.equal(await app.page(`document.querySelector('.app').classList.contains('comparing')`), true)
    assert.equal(await app.page(`document.querySelector('.compare-col .bar strong').textContent`), 'material.md')
    await app.page(`document.querySelector('.compare-col [aria-label="Stop comparing"]').click()`)
    await app.until(`document.querySelector('.compare-col') === null`, 'the comparison closed')

    // The text of a page, a PDF or a Word file becomes a draft with no agent, and where it came from is at its top.
    await writeFile(path.join(project, 'page.html'), '<html><body><h1>Terms</h1><p>Pay in 30 days.</p></body></html>')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'page.html')`, 'the page in the tree')
    await app.press('.projects .tree .row', 'page.html')
    // For a file of the project the text goes beside it. A new document of the project is for a file from outside, which has no beside.
    await app.until(`[...document.querySelectorAll('.source button')].some((each) => each.textContent === 'Save its text beside the file') && ![...document.querySelectorAll('.source button')].some((each) => each.textContent === 'Make a document from its text')`, 'the card, with the button that needs no agent')
    // The same text as a draft of the project, as a file dropped on the window gets it, so that the steps below have a draft to work on.
    await app.page(`window.mate.extractSource('document-review', 'path', 'projects/document-review/page.html')`)
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'page.md')`, 'the draft made of the page, in the tree')
    await app.press('.projects .tree .row', 'page.md')
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('page.md')`, 'the draft made of the page')
    assert.match(await readFile(path.join(project, 'draft/page.md'), 'utf8'), /^---\nsource: page\.html\nextracted: \d{4}-\d{2}-\d{2}\n---\n\n[\s\S]*Terms[\s\S]*Pay in 30 days\./)
    // Tags from the bar go into the front matter that is there, and the rest of it stays.
    await app.press('.center .bar .acts button', 'Tags…')
    await app.until(`!!document.querySelector('input[aria-label="Tags of the document"]')`, 'the field for the tags')
    await app.page(`(() => {
      const field = document.querySelector('input[aria-label="Tags of the document"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'terms/payment, Legal review')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.form.requestSubmit()
    })()`)
    await app.until(`[...document.querySelectorAll('.center .bar .tag')].map((each) => each.textContent).join() === '#terms/payment,#Legal-review'`, 'the tags in the bar')
    assert.match(await readFile(path.join(project, 'draft/page.md'), 'utf8'), /^---\nsource: page\.html\nextracted: \d{4}-\d{2}-\d{2}\ntags: terms\/payment, Legal-review\n---\n/)
    // Properties: the menu says what can be added, a field is typed in its box, and one is taken out. Each is one line of the file.
    await app.press('.center .bar .acts button', 'Properties…')
    await app.until(`!!document.querySelector('.prop-menu')`, 'the menu of fields')
    assert.equal(await app.page(`[...document.querySelectorAll('.prop-menu button b')].some((each) => each.textContent === 'owner')`), true)
    await app.page(`[...document.querySelectorAll('.prop-menu button')].find((each) => each.querySelector('b')?.textContent === 'owner').click()`)
    await app.until(`!!document.querySelector('.record-head input[aria-label="owner"]')`, 'the box of the new field')
    await app.page(`(() => {
      const field = document.querySelector('.record-head input[aria-label="owner"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Jan: "the" owner')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })()`)
    // The box keeps what was typed whether or not it was saved, so the file is what is waited for.
    for (let waited = 0; waited < 50 && !/owner: "/.test(await readFile(path.join(project, 'draft/page.md'), 'utf8')); waited++) await new Promise((done) => setTimeout(done, 100))
    assert.match(await readFile(path.join(project, 'draft/page.md'), 'utf8'), /\ntags: terms\/payment, Legal-review\nowner: "Jan: \\"the\\" owner"\n---\n/)
    await app.page(`document.querySelector('.record-head button[aria-label="Remove owner"]').click()`)
    await app.until(`!document.querySelector('.record-head input[aria-label="owner"]')`, 'the owner, taken out')
    assert.doesNotMatch(await readFile(path.join(project, 'draft/page.md'), 'utf8'), /owner/)

    const text = (selector: string) => `[...document.querySelectorAll(${JSON.stringify(selector)})].map((each) => each.textContent).filter((words) => words.length > 1).join()`
    // [[name]] in a draft is a link to the document of that name, and one that names nothing is marked and does not open.
    await writeFile(path.join(project, 'draft/linker.md'), '# Linker\n\nSee [[tagged]], [[tagged|the tagged one]] and [[nowhere]].\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'linker.md')`, 'the linking draft in the tree')
    await app.press('.projects .tree .row', 'linker.md')
    // The page draws the inner brackets as markup of its own, so a link is a few elements: the words are what is looked at.
    await app.until(`${text('.page .ref:not(.missing)')} === 'tagged,tagged|the tagged one' && ${text('.page .ref.missing')} === 'nowhere'`, 'the links, one of them to nothing')
    assert.equal(await app.page(`document.querySelector('.page.prose').textContent.includes('See [[tagged]], [[tagged|the tagged one]] and [[nowhere]].')`), true, 'the page still holds the text of the file')
    await app.page(`document.querySelector('.page .ref:not(.missing)').click()`)
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('tagged.md')`, 'the linked draft opened')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // The graph of links: the two drafts that link to tagged.md are in it, and a press on one opens it.
    await app.press('.projects .steering.pages button', 'Graph')
    await app.until(`document.querySelectorAll('.graph .node').length >= 2`, 'the graph, with documents that link')
    assert.equal(await app.page(`[...document.querySelectorAll('.graph .node')].some((each) => each.getAttribute('aria-label').includes('linker.md'))`), true)
    await app.page(`[...document.querySelectorAll('.graph .node')].find((each) => each.getAttribute('aria-label').includes('tagged.md')).dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('tagged.md') && !document.querySelector('.graph')`, 'the document opened from the graph')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // A link to a reference, which is outside the context, opens its card and nothing is read: it is shown where it lies.
    await writeFile(path.join(project, 'draft/refers.md'), '# Refers\n\nSee [[antifragile]] and [[antifragile/docs.md]].\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'refers.md')`, 'the draft that refers, in the tree')
    await app.press('.projects .tree .row', 'refers.md')
    await app.until(`${text('.page .ref:not(.missing)')} === 'antifragile,antifragile/docs.md'`, 'the links to the reference, not dashed')
    await app.page(`document.querySelector('.page .ref:not(.missing)').click()`)
    await app.until(`document.querySelector('.source')?.textContent.includes('A reference, outside this context') && document.querySelector('.source')?.textContent.includes('Look here for antifragile principles.')`, 'the card of the reference')
    await app.press('.projects .steering.pages button', 'References 1')
    await app.until(`document.querySelector('.records h1')?.textContent === 'References' && document.querySelector('.records .row')?.textContent.includes('antifragile')`, 'the references listed')
    await app.press('.bar .acts button', 'Close')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // A CSV opens as a table: a box under each column filters the rows, a cell is changed and saved as the file was written.
    await writeFile(path.join(project, 'licences.csv'), 'product;seats\r\nCitrix;12\r\nVMware;40\r\nZoom;7\r\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'licences.csv')`, 'the CSV in the tree')
    await app.press('.projects .tree .row', 'licences.csv')
    await app.until(`[...document.querySelectorAll('.source button')].some((each) => each.textContent === 'Open as a table')`, 'the card, with the button for a table')
    await app.press('.source button', 'Open as a table')
    await app.until(`document.querySelectorAll('.table-view tbody tr').length === 3`, 'the three rows')
    await app.page(`(() => {
      const field = document.querySelector('.table-view input[aria-label="Filter column 1"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'm')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.until(`${names('.table-view tbody tr td:nth-child(2)')}.join() === 'VMware,Zoom'`, 'the rows that hold the letter')
    await app.page(`document.querySelectorAll('.table-view tbody tr td')[2].click()`)
    await app.until(`!!document.querySelector('.table-view td.editing input')`, 'the cell, open to change')
    await app.page(`(() => {
      const field = document.querySelector('.table-view td.editing input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '45')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })()`)
    await app.until(`!!document.querySelector('.bar .acts .primary')`, 'the Save button, once a cell is changed')
    assert.equal(await readFile(path.join(project, 'licences.csv'), 'utf8'), 'product;seats\r\nCitrix;12\r\nVMware;40\r\nZoom;7\r\n', 'nothing is written until Save')
    await app.press('.bar .acts .primary', 'Save')
    for (let waited = 0; waited < 50 && !(await readFile(path.join(project, 'licences.csv'), 'utf8')).includes('VMware;45'); waited++) await new Promise((done) => setTimeout(done, 100))
    assert.equal(await readFile(path.join(project, 'licences.csv'), 'utf8'), 'product;seats\r\nCitrix;12\r\nVMware;45\r\nZoom;7\r\n', 'only the cell changed, in the delimiter and line ends the file had')
    await app.press('.bar .acts button', 'Close')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // The text of a file can be taken out beside it, and the card of a file goes when another is opened.
    await writeFile(path.join(project, 'beside.html'), '<html><body><h1>Annex</h1><p>Pay in 60 days.</p></body></html>')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'beside.html')`, 'the page beside in the tree')
    await app.press('.projects .tree .row', 'beside.html')
    await app.until(`[...document.querySelectorAll('.source button')].some((each) => each.textContent === 'Save its text beside the file')`, 'the card, with the button for a file beside')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md') && document.querySelectorAll('.source').length === 0`, 'the card gone when another file is opened')
    await app.press('.projects .tree .row', 'beside.html')
    await app.until(`[...document.querySelectorAll('.source button')].some((each) => each.textContent === 'Save its text beside the file')`, 'the card again')
    await app.press('.source button', 'Save its text beside the file')
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('beside.md')`, 'the text, open beside the file')
    assert.match(await readFile(path.join(project, 'beside.md'), 'utf8'), /^---\nsource: beside\.html\nextracted: \d{4}-\d{2}-\d{2}\n---\n\n[\s\S]*Annex[\s\S]*Pay in 60 days\./)
    assert.equal(await readFile(path.join(project, 'beside.html'), 'utf8'), '<html><body><h1>Annex</h1><p>Pay in 60 days.</p></body></html>', 'the file is as it was')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // A file dropped on the window has its number from the drop, so nothing asks the reader to choose it again: the dialog
    // of the system cannot be pressed here, and a draft that appears shows that none was opened.
    const outside = path.join(root, 'outside.html')
    await writeFile(outside, '<html><body><h1>Dropped</h1><p>Pay in 45 days.</p></body></html>')
    await app.drop(outside)
    await app.until(`[...document.querySelectorAll('.source button')].some((each) => each.textContent === 'Make a document from its text')`, 'the card of the dropped file')
    await app.press('.source button', 'Make a document from its text')
    await app.until(`document.querySelector('.center .bar')?.textContent.includes('outside.md')`, 'the draft, made with no dialog')
    assert.match(await readFile(path.join(project, 'draft/outside.md'), 'utf8'), /^---\nsource: outside\.html\n[\s\S]*Pay in 45 days\./)
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // A file of text that is not markdown is reviewed too, drawn as it is. Its comment goes beside it, and it stays as it was.
    const xml = '<Sysmon schemaversion="4.90">\n  <ProcessCreate onmatch="exclude"/>\n</Sysmon>\n'
    await writeFile(path.join(project, 'sysmon.xml'), xml)
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'sysmon.xml')`, 'the XML in the tree')
    await app.press('.projects .tree .row', 'sysmon.xml')
    await app.until(`document.querySelector('.page pre.plain')?.textContent === ${JSON.stringify(xml)}`, 'the XML on the page, as it is')
    // Its line numbers are beside it, and not in its text.
    assert.equal(await app.page(`document.querySelector('.page .plain-file .gutter').dataset.lines`), '1\n2\n3')
    assert.equal(await app.page(`[...document.querySelectorAll('.center .bar button')].some((each) => each.textContent.startsWith('Publish'))`), false)
    await select('<ProcessCreate onmatch="exclude"/>')
    await app.until(`!!document.querySelector('.popover.menu')`, 'the menu under the selection')
    await app.press('.popover.menu button', 'Comment')
    await app.until(`!!document.querySelector('.composer textarea[aria-label="Note"]')`, 'the form for the note')
    await app.page(`(() => {
      const note = document.querySelector('.composer textarea[aria-label="Note"]')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(note, 'Too wide. #detection')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.press('.composer footer button', 'Add to the file')
    await app.until(`document.querySelector('.thread .note .tag')?.textContent === '#detection'`, 'the comment, with its tag')
    assert.equal(await readFile(path.join(project, 'sysmon.xml'), 'utf8'), xml)
    assert.match(await readFile(path.join(context, '.mate/projects/document-review/sysmon.xml.comments.md'), 'utf8'), /"text":"Too wide\. #detection".*"line":2/)
    // The note beside the file is typed in the margin, kept in the context, and a file it names opens from there.
    await app.press('.margin .tabs button', 'Notes')
    await app.until(`document.querySelector('.margin').textContent.includes('No note on this file yet')`, 'the notes tab, with no note yet')
    await app.press('.margin .scroll button', 'Add a note')
    await app.until(`!!document.querySelector('.margin textarea.steer')`, 'the note open to type in')
    await app.page(`(() => {
      const box = document.querySelector('.margin textarea.steer')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'The baseline is [[document.md]].\\n')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.press('.margin .scroll button', 'Save')
    await app.until(`!document.querySelector('.margin textarea.steer') && !!document.querySelector('.margin .named-files .named')`, 'the note saved, with the file it names as a button')
    assert.equal(await readFile(path.join(context, '.mate/projects/document-review/sysmon.xml.notes.md'), 'utf8'), 'The baseline is [[document.md]].\n')
    assert.equal(existsSync(path.join(project, 'sysmon.xml.notes.md')), false, 'the project holds no note')
    assert.equal(await readFile(path.join(project, 'sysmon.xml'), 'utf8'), xml)
    await app.press('.margin .named-files .named', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the file the note names, opened')
    await app.press('.margin .tabs button', 'Review')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the draft again')

    // Type in the draft. The file gets the new text, and each comment stays under its passage.
    await app.press('.center .bar button', 'Edit')
    await app.until(`!!document.querySelector('textarea.editor')`, 'the editor on the page')
    // A button with a title shows it as a tooltip of ours, and the system's own stays quiet.
    // The pointer is sent again while waiting: on a bare X display the real one sits in the window, and its own move over the field takes the tip away.
    await app.until(
      `(() => {
        const bold = document.querySelector('.format button[aria-label="Bold"]')
        if (!document.querySelector('.tip:popover-open')) bold.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
        return document.querySelector('.tip:popover-open')?.textContent === 'Bold (⌘B)' && !bold.title
      })()`,
      'the tooltip of a button'
    )
    await app.page(`document.querySelector('.center').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))`)
    await app.until(`!document.querySelector('.tip:popover-open') && document.querySelector('.format button[aria-label="Bold"]').title === 'Bold (⌘B)'`, 'the tooltip gone and the title back')
    // The bar over the field: Bold wraps the selected words, as typing, and pressed again takes the marks off.
    const bold = `(() => {
      const editor = document.querySelector('textarea.editor')
      const at = editor.value.indexOf('Replace this text with the copy.')
      editor.focus()
      editor.setSelectionRange(at, at + 'Replace'.length)
      document.querySelector('.format button[aria-label="Bold"]').click()
      return editor.value.includes('**Replace** this text')
    })()`
    assert.equal(await app.page(bold), true)
    assert.equal(await app.page(`(() => {
      document.querySelector('.format button[aria-label="Bold"]').click()
      return !document.querySelector('textarea.editor').value.includes('**')
    })()`), true)
    await app.page(`(() => {
      const editor = document.querySelector('textarea.editor')
      const text = editor.value.replace('Replace this text with the copy.', 'Replace this text with the copy, soon.') + '\\nA line typed in the window.\\n\\n\\x60\\x60\\x60mermaid\\nflowchart TD\\n  A --> B\\n\\x60\\x60\\x60\\n'
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, text)
      editor.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    // While the reader types, the margin has a Preview tab with the page drawn, and a diagram in it is a picture.
    await app.until(`!!document.querySelector('.margin .preview figure.diagram img')`, 'the diagram drawn in the preview while it is typed')
    // Drawn, not only present: an image with no size is an empty box.
    await app.until(`(() => { const r = document.querySelector('.margin .preview figure.diagram img').getBoundingClientRect(); return r.width > 50 && r.height > 50 && r.width < 700 })()`, 'the diagram has a size')
    await app.press('.center .bar button', 'Save')
    await app.until(`[...document.querySelectorAll('.center .bar button')].find((each) => each.textContent === 'Save')?.disabled === true`, 'the draft is saved')
    const typed = (await readFile(path.join(project, 'draft/document.md'), 'utf8')).split('\n')
    assert.ok(typed.includes('A line typed in the window.'))
    assert.ok(typed.some((line) => line.startsWith('Replace this text with the copy, soon.')))
    assert.match(typed[typed.indexOf(passage) + 1], /Said by the test/)
    await app.press('.center .bar button', 'Done')
    await app.until(`document.querySelector('.page.prose')?.textContent.includes('A line typed in the window.')`, 'the page shows what was typed')
    // On the page the diagram is a picture beside its code block, and adds no word to the page.
    await app.until(`!!document.querySelector('.page.prose figure.diagram img')`, 'the diagram drawn on the page')
    assert.equal(await app.page(`document.querySelector('.page.prose figure.diagram').textContent`), '')
    assert.equal(await app.page(`document.querySelectorAll('.thread').length`), 2)

    // A new draft is a file with its title, open to be written. Then back to the first one.
    await fromPalette(app, 'New document…')
    await app.page(`(() => {
      const input = document.querySelector('.tree-new input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Second draft')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('textarea.editor')?.value === '# Second draft\\n'`, 'the new draft, open to be written')
    assert.equal(await readFile(path.join(project, 'draft/Second draft.md'), 'utf8'), '# Second draft\n')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the first draft again')

    // A link asks Firecrawl, which has no key here: the reader is told where to put one, and nothing was sent.
    await fromPalette(app, 'Add a link…')
    await app.page(`(() => {
      const input = document.querySelector('.tree-new input[aria-label="Address of the page to add"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'https://example.com/page')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('.error')?.textContent.includes('Firecrawl key in Settings')`, 'the reader is told to add a Firecrawl key')
    await app.page(`document.querySelector('.tree-new input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)

    // Publishing asks for a name on the shelf, and offers the ones that are there. The system asks once more, so it stops here.
    await app.press('.center .bar button', 'Publish…')
    await app.until(`document.querySelector('.publish input')?.value === 'document-review/document.md'`, 'the name to publish under, which starts with the project')
    assert.deepEqual(await app.page(`[...document.querySelectorAll('#shelf-names option')].map((each) => each.value)`), ['README.md'])
    await app.press('.publish button', 'Cancel')

    // A document of the shelf is read from the rail, and taken down into the project as a draft of its own.
    await app.press('.rail .shelf .tree .row', 'README.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('shelf/README.md')`, 'the shelf document on the page')
    await app.press('.center .bar button', 'Take a copy into document-review')
    await app.until(`document.querySelector('.center .bar .title strong')?.textContent === 'README.md' && document.querySelector('.center .bar .title .meta')?.textContent === 'document-review'`, 'the copy, open as a draft')
    assert.equal(await readFile(path.join(project, 'draft/README.md'), 'utf8'), await readFile(path.join(context, 'shelf/README.md'), 'utf8'))
    // A document dropped into the project's dropbox is read there, and pulled into the drafts. It leaves the dropbox.
    await writeFile(path.join(project, 'dropbox/letter.md'), '# A letter\n\nIt came in today.\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'letter.md')`, 'the file in the dropbox')
    await app.press('.projects .tree .row', 'letter.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('dropbox/letter.md')`, 'the dropped file on the page')
    await app.press('.center .bar button', 'Pull into draft/')
    await app.until(`document.querySelector('.center .bar .title strong')?.textContent === 'letter.md' && document.querySelector('.center .bar .title .meta')?.textContent === 'document-review'`, 'the file, open as a draft')
    assert.equal(existsSync(path.join(project, 'dropbox/letter.md')), false)
    assert.equal(await readFile(path.join(project, 'draft/letter.md'), 'utf8'), '# A letter\n\nIt came in today.\n')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('document.md')`, 'the first draft once more')

    // Another file of the project is read on the page, and the project stays open beside it.
    await app.press('.projects .tree .row', 'intents.md')
    await app.until(`document.querySelector('.center .bar').textContent.includes('intents.md')`, 'the file on the page')
    assert.deepEqual(await app.page(names('.margin .tabs > *')), ['Review*', 'Notes', 'Sessions', 'Chat', 'tasks', 'workflow', ''])

    // A pane is a tab of the margin. One that is written while the project is open is put on show.
    await app.press('.margin .tabs button', 'tasks')
    await app.until(`document.querySelector('.margin .pane h1')?.textContent.includes('Tasks')`, 'the pane in the margin')
    // The reader ticks a task in the pane, and the file has it ticked.
    await app.page(`[...document.querySelectorAll('.margin .pane li')].find((each) => each.textContent.includes('Mark what is unclear')).querySelector('.box').click()`)
    await app.until(`[...document.querySelectorAll('.margin .pane li')].find((each) => each.textContent.includes('Mark what is unclear')).querySelector('.box.checked') !== null`, 'the task is ticked')
    assert.match(await readFile(path.join(context, '.mate/projects/document-review/panes/tasks.md'), 'utf8'), /^- \[x\] Mark what is unclear$/m)
    // The reader can lock a pane against agents, type in it, and the project holds none of it.
    const lock = path.join(context, '.mate/projects/document-review/panes/.locked')
    await app.page(`document.querySelector('.margin input[type=checkbox]').click()`)
    for (let waited = 0; !existsSync(lock); waited += 50) {
      if (waited > 5000) throw new Error('The pane was not locked.')
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.equal(await readFile(lock, 'utf8'), 'tasks.md\n')
    await app.press('.margin .actions button', 'Edit')
    await app.until(`!!document.querySelector('.margin textarea[aria-label="The pane tasks.md"]')`, 'the pane, open for typing')
    await app.page(`(() => {
      const box = document.querySelector('.margin textarea[aria-label="The pane tasks.md"]')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, box.value + '\\n- [ ] Typed by the test\\n')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.press('.margin button', 'Save')
    await app.until(`[...document.querySelectorAll('.margin .pane li')].some((each) => each.textContent.includes('Typed by the test'))`, 'the typed task on the pane')
    assert.match(await readFile(path.join(context, '.mate/projects/document-review/panes/tasks.md'), 'utf8'), /Typed by the test/)
    assert.equal(existsSync(path.join(project, 'panes')), false, 'the project holds no pane')
    // A line written to be said is a button, and it reads its own words. With no session open, there is nobody to say it to.
    assert.equal(await app.page(`document.querySelector('.margin .pane .say').innerText`), 'Write this pane again from the tracker')
    await app.page(`document.querySelector('.margin .pane .say').click()`)
    await app.until(`document.querySelector('.error')?.textContent.includes('Open a session with an agent first')`, 'the reader is told to open a session')
    await app.press('.invite button', 'Your own agent')
    await app.until(`!!document.querySelector('.margin .talk')`, 'a session is open')
    await app.press('.margin .tabs button', 'tasks')
    await app.page(`document.querySelector('.margin .pane .say').click()`)
    await app.until(`document.querySelector('.margin .asof ~ .asof')?.textContent.includes('Said to the agent')`, 'the pane says what it said')
    await app.press('.margin .tabs button', 'Chat')
    await app.until(`[...document.querySelectorAll('.said.you')].some((each) => each.textContent.trim() === 'Write this pane again from the tracker')`, 'the words are in the conversation')
    await app.press('.margin .tabs button', 'tasks')

    await writeFile(path.join(context, '.mate/projects/document-review/panes/deadlines.md'), '# Deadlines\n\n- 20 October: legal\n')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`document.querySelector('.margin .pane h1')?.textContent.includes('Deadlines')`, 'the new pane on show')
    assert.deepEqual(await app.page(names('.margin .tabs > *')), ['Review', 'Notes', 'Sessions', 'Chat', 'deadlines*', 'tasks', 'workflow', ''])
    // A pane can be closed. It leaves the bar, its file stays, and the palette brings it back.
    await app.page(`document.querySelector('.margin .tabs [aria-label="Close deadlines"]').click()`)
    await app.until(`document.querySelector('.margin .tabs [aria-label="Close deadlines"]') === null`, 'the pane closed')
    assert.deepEqual(await app.page(names('.margin .tabs > *')), ['Review*', 'Notes', 'Sessions', 'Chat', 'tasks', 'workflow', ''])
    assert.equal(existsSync(path.join(context, '.mate/projects/document-review/panes/deadlines.md')), true)
    await fromPalette(app, 'deadlines')
    await app.until(`document.querySelector('.margin .pane h1')?.textContent.includes('Deadlines')`, 'the closed pane, shown again')
    // A pane can be started by name, and shown in a column beside the margin, with the other still in the tabs.
    await fromPalette(app, 'New pane…')
    await app.until(`!!document.querySelector('.margin .pane-name input')`, 'the name of the new pane asked for')
    await app.page(`(() => {
      const box = document.querySelector('.margin .pane-name input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'Reading list')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.page(`document.querySelector('.margin .pane-name .primary').click()`)
    await app.until(`document.querySelector('.margin .pane h1')?.textContent.includes('Reading list')`, 'the new pane on show')
    assert.equal(await readFile(path.join(context, '.mate/projects/document-review/panes/Reading list.md'), 'utf8'), '# Reading list\n')
    await fromPalette(app, 'deadlines, beside the margin')
    await app.until(`document.querySelector('.margin-col .pane h1')?.textContent.includes('Deadlines')`, 'the pane beside the margin')
    assert.equal(await app.page(`[...document.querySelectorAll('.margin .tabs > *')].some((each) => each.textContent === 'deadlines')`), false)
    await app.page(`document.querySelector('.margin-col [aria-label="Close deadlines"]').click()`)
    await app.until(`document.querySelector('.margin-col') === null`, 'the column closed')

    // A file Mate cannot draw has a card with what can be done with it. Its text is taken out by Mate, or by the agent when asked.
    await writeFile(path.join(project, 'dropbox/scan.pdf'), 'not a real pdf')
    await app.page(`window.dispatchEvent(new Event('focus'))`)
    await app.until(`[...document.querySelectorAll('.projects .tree .row')].some((each) => each.textContent === 'scan.pdf')`, 'the file in the tree')
    await app.press('.projects .tree .row', 'scan.pdf')
    await app.until(`document.querySelector('.source strong')?.textContent === 'scan.pdf'`, 'the card of the file')
    assert.deepEqual(await app.page(`[...document.querySelectorAll('.source .acts button')].map((each) => each.textContent.trim())`), [
      mac ? 'Show it in Finder' : 'Show it in the file manager',
      'Save its text beside the file',
      'Ask the agent to write it out',
      'Close'
    ])
    await app.press('.margin .tabs button', 'Chat')
    await app.until(`!!document.querySelector('.margin .talk')`, 'the session that is still open')
    await app.press('.source .acts button', 'Ask the agent to write it out')
    await app.until(`[...document.querySelectorAll('.said.you')].some((each) => each.textContent.includes('Extract the text of dropbox/scan.pdf into dropbox/scan.md.'))`, 'the request in the conversation')
    assert.equal(await app.page(`document.querySelectorAll('.source').length`), 0)

    // The conversation with the agent can have the page. Nothing is trusted, and no agent is started here.
    await app.press('.margin .tabs button', 'Chat')
    // Its head stays at the top while it scrolls, and the box to write in at its foot, so neither covers what is said.
    assert.equal(await app.page(`getComputedStyle(document.querySelector('.margin .talk-head')).position`), 'sticky')
    assert.equal(await app.page(`!!document.querySelector('.margin .chat > .dock > .composer')`), true)
    await app.page(`document.querySelector('.margin .talk-head button[aria-label="Open the conversation in the page"]').click()`)
    await app.until(`!!document.querySelector('.center .talk-page .talk-head')`, 'the conversation on the page')
    await app.page(`document.querySelector('.center .talk-head button[aria-label="Back to the sessions"]').click()`)
    await app.until(`!!document.querySelector('.center .talk-page .invite')`, 'the agents to invite, on the page')
    // What holds for every agent in the context is folded under the list, in a few words.
    assert.match(await app.page<string>(`document.querySelector('.rules > summary').textContent`), /^This context: not trusted/)
    assert.match(await app.page<string>(`document.querySelector('.trust').textContent`), /This context is not trusted/)
    // Commands need trust first: the button that lets them is off until the reader trusts the context.
    assert.equal(await app.page<boolean>(`[...document.querySelectorAll('.trust button')].find((each) => each.textContent === 'Allow commands…').disabled`), true)
    assert.deepEqual(await app.page(names('.margin .tabs > *')), ['Review', 'Notes', 'Sessions', 'deadlines*', 'Reading list', 'tasks', 'workflow', ''])

    // Kept private, the context lets no agent in. That asks nothing, and is kept in the app's own data, not in the folder.
    await app.press('.private button', 'Keep this context private')
    await app.until(`document.querySelector('.private')?.textContent.startsWith('This context is private.')`, 'the context is private')
    assert.equal(await app.page(`[...document.querySelectorAll('.invite button')].every((each) => each.disabled)`), true)
    assert.equal(JSON.parse(await readFile(path.join(app.userData, 'private.json'), 'utf8')).length, 1)
    assert.equal(await app.page(`document.querySelector('.private button').textContent`), 'Let agents in…')
    // The reader's endpoint is set on the settings page, opened from here. Saving it asks nothing; letting it read
    // the context asks the system. The page lists this context as private, and the Agent tab knows the endpoint after.
    await app.press('.endpoint button', 'Set your endpoint…')
    await app.until(`document.querySelector('.center .settings h1')?.textContent === 'General'`, 'the settings page, at General')
    assert.deepEqual(await app.page(names('[role=tablist] button')), ['General*', 'Agents', 'Connections', 'Privacy'])
    // What is used most is first: nothing is asked for here, and each tab has only what its name says.
    assert.deepEqual(await app.page(names('.settings section h2')), ['Notifications', 'Sending a message', 'Page width', 'Text size', 'Your editor', 'Updates', 'On this computer'])
    // The page width is a choice of the window: it goes on the root, where the style sheet reads it. Wide is what it starts as.
    assert.equal(await app.page(`document.documentElement.dataset.measure`), 'wide')
    await app.page(`document.querySelectorAll('input[name="page-width"]')[2].click()`)
    assert.equal(await app.page(`document.documentElement.dataset.measure`), 'full')
    await app.page(`document.querySelectorAll('input[name="page-width"]')[1].click()`)
    await app.press('[role=tablist] button', 'Agents')
    // The settings have the whole window: no rail and no margin beside them.
    assert.deepEqual(await app.page(`[document.querySelector('.rail'), document.querySelector('.margin')].map((each) => getComputedStyle(each).display)`), ['none', 'none'])
    assert.equal(await app.page(`Math.round(document.querySelector('.center').getBoundingClientRect().width) === window.innerWidth`), true)
    // On a Mac the title does not sit under the window buttons.
    if (mac) assert.equal(await app.page(`parseFloat(getComputedStyle(document.querySelector('.center > .bar:not([hidden])')).paddingLeft) >= 88`), true)
    await app.page(`(() => {
      const set = (at, text) => {
        const input = document.querySelectorAll('.settings .endpoint input')[at]
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      set(0, 'https://llm.example.org/v1')
      set(1, 'Qwen/Qwen3.6-35B-A3B-FP8')
    })()`)
    // The window has taken the typed text before Save is pressed. On a slow machine it may not have, and Save would do nothing.
    await app.until(`document.querySelectorAll('.settings .endpoint input')[1]?.value === 'Qwen/Qwen3.6-35B-A3B-FP8' && !document.querySelector('.settings .endpoint button[type="submit"]').disabled`, 'the form to hold the endpoint')
    await app.press('.settings .endpoint button', 'Save')
    // A slow runner can take longer than the usual wait to save the key, so this one has more time.
    await app.until(`document.querySelector('.settings .endpoint')?.textContent.includes('Saved: llm.example.org.')`, 'the endpoint, saved', 40_000)
    await app.press('[role=tablist] button', 'Privacy')
    assert.equal(await app.page(`[...document.querySelectorAll('.settings li .dir')].some((each) => each.textContent.endsWith('/example'))`), true)
    // No forge is added yet, so no project has pull requests to review.
    await app.press('[role=tablist] button', 'Connections')
    assert.equal(await app.page(`document.querySelector('.settings .forges li').textContent`), 'None yet.')
    // A checkout never updates itself, and says so when asked.
    await app.press('[role=tablist] button', 'General')
    await app.press('.settings .updates button', 'Check now')
    await app.until(`document.querySelector('.settings .updates [role=status]')?.textContent === 'Run from a checkout, Mate does not update itself.'`, 'the update check, refused in a checkout')
    // An agent on another machine is not found on its own: the reader adds one, here by a host typed in, and it is kept in the app's own data.
    await app.press('[role=tablist] button', 'Agents')
    assert.equal(await app.page(`document.querySelector('.settings .agents .remote li').textContent`), 'None yet.')
    await app.page(`(() => {
      const input = document.querySelector('.settings .agents form input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'agent-host.example')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await app.press('.settings .agents form button', 'Add')
    await app.until(`document.querySelector('.settings .agents .remote li')?.textContent.startsWith('Hermes on agent-host.example')`, 'the agent, added')
    assert.deepEqual(JSON.parse(await readFile(path.join(app.userData, 'agents.json'), 'utf8')), [{ kind: 'hermes', host: 'agent-host.example' }])
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    await app.until(`!document.querySelector('.center .settings') && getComputedStyle(document.querySelector('.rail')).display !== 'none' && document.querySelector('.endpoint')?.textContent.includes('Your endpoint is llm.example.org')`, 'the Agent tab, with the endpoint')
    assert.deepEqual(await app.page(`[...document.querySelectorAll('.endpoint button')].map((each) => each.textContent)`), ['Allow your endpoint here…', 'Change the endpoint…'])
    assert.equal(JSON.parse(await readFile(path.join(app.userData, 'endpoint.json'), 'utf8')).url, 'https://llm.example.org/v1')

    // A script is not run in a context the reader has not trusted.
    await app.press('.margin .tabs button', 'workflow')
    await app.page(`document.querySelector('.margin .pane .run').click()`)
    await app.until(`document.querySelector('.error')?.textContent.includes('only in a context you trust')`, 'the reader is told why it did not run')
    assert.equal(await app.page(`document.querySelectorAll('.ran').length`), 0)

    // The palette lists what the window can go to or do. A file of the project is found by a part of its name, and opened.
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: ${mac}, ctrlKey: ${!mac}, bubbles: true }))`)
    await app.until(`document.querySelector('dialog.palette')?.open === true`, 'the palette')
    await app.page(`(() => {
      const input = document.querySelector('dialog.palette input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'princ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    // The file comes first. An action with the same word in its name, such as writing the principles, may follow.
    await app.until(`document.querySelector('dialog.palette .row span')?.textContent === 'principles.md'`, 'the file by that name')
    await app.page(`document.querySelector('dialog.palette input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
    await app.until(`document.querySelector('.center .bar').textContent.includes('principles.md')`, 'the file, open to be read')
    assert.equal(await app.page(`document.querySelector('dialog.palette').open`), false)

    // A project is started from the rail. It is in the folder with the two files that steer it, and it is open.
    await fromPalette(app, 'New project…')
    await app.page(`(() => {
      const input = document.querySelector('.project-new input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Next thing')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('.row.project.active')?.textContent === 'Next thing'`, 'the new project, open')
    assert.deepEqual(await app.page(names('.projects .row.project')), ['Next thing*', 'document-review', 'sibling'])
    // A new project has its dropbox, where uploads for an agent go, and the two files that steer it.
    assert.deepEqual(await app.page(names('.projects .tree .row')), ['intents.md', 'principles.md'])
    assert.deepEqual(await app.page(names('.projects .tree summary')), ['dropbox'])
    assert.deepEqual((await readdir(path.join(context, 'projects/Next thing'))).sort(), ['dropbox', 'intents.md', 'principles.md'])
    assert.equal(await app.page(`!!document.querySelector('.project-new input')`), false)

    // A folder in templates/ starts a whole project: its folders and files, its title filled in.
    await mkdir(path.join(context, 'templates/kit/decisions'), { recursive: true })
    await writeFile(path.join(context, 'templates/kit/README.md'), '# {{title}}\n')
    await writeFile(path.join(context, 'templates/kit/decisions/_template.md'), '# Decision\n')
    await fromPalette(app, 'New project…')
    await app.until(`document.querySelectorAll('.project-new select option').length === 2`, 'the project templates to choose from')
    assert.deepEqual(await app.page(names('.project-new select option')), ['Blank', 'kit'])
    await app.page(`(() => {
      const select = document.querySelector('.project-new select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'kit')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await app.page(`(() => {
      const input = document.querySelector('.project-new input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'From kit')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('.row.project.active')?.textContent === 'From kit'`, 'the project from the template, open')
    assert.equal(await readFile(path.join(context, 'projects/From kit/README.md'), 'utf8'), '# From kit\n')
    assert.equal(await readFile(path.join(context, 'projects/From kit/decisions/_template.md'), 'utf8'), '# Decision\n')

    // A project with no intents or principles of its own is steered by the context's. The rail says so, and opens them.
    await rm(path.join(context, 'projects/From kit/intents.md'))
    await rm(path.join(context, 'projects/From kit/principles.md'))
    await writeFile(path.join(context, 'intents.md'), '# The client\n\nConfidential work.\n')
    await app.press('.projects .row.project', 'document-review')
    await app.until(`document.querySelector('.row.project.active')?.textContent === 'document-review'`, 'the other project, open')
    await app.press('.projects .row.project', 'From kit')
    await app.until(`!!document.querySelector('.steering button[title*="of the context"]')`, "the context's intents in the rail")
    assert.equal(await app.page(`document.querySelectorAll('.steering:not(.pages) button').length`), 1)
    await app.press('.steering button', 'Intents')
    await app.until(`document.querySelector('.center .bar').textContent.includes('intents.md') && document.querySelector('.center').textContent.includes('Confidential work.')`, "the context's intents, open")
    // Nothing is made in the project by looking.
    assert.equal((await readdir(path.join(context, 'projects/From kit'))).includes('intents.md'), false)

    // The Sessions tab lists the conversations of every project. One of another project opens that project, and its chat.
    const keep = async (project: string, id: string, said: string) => {
      await mkdir(path.join(context, '.sessions', project, id), { recursive: true })
      await writeFile(
        path.join(context, '.sessions', project, id, 'session.json'),
        JSON.stringify({ id, project, agent: 'mcp', host: null, sent: {}, created: '2026-11-01T09:00:00.000Z', agentSession: null, planApproved: false, messages: [{ role: 'you', text: said, tools: [] }], queue: [], changes: [], held: [] })
      )
    }
    await keep('sibling', 'other-project-session', 'Compare this with the other project')
    await keep('From kit', 'this-project-session', 'Start from the template')
    await app.press('.margin .tabs button', 'Sessions')
    await app.until(`[...document.querySelectorAll('.session .title')].some((each) => each.textContent === 'Compare this with the other project')`, 'the session of the other project, in the list')
    // The open project first, then the others by the conversation last spoken in: sibling's was written just now.
    assert.deepEqual(await app.page(names('.session-project')), ['From kit · open', 'sibling', 'document-review'])
    await app.page(`[...document.querySelectorAll('.session')].find((each) => each.textContent.includes('Compare this with the other project')).click()`)
    await app.until(`document.querySelector('.row.project.active')?.textContent === 'sibling'`, 'the other project, open')
    await app.until(`[...document.querySelectorAll('.margin .said.you')].some((each) => each.textContent.trim() === 'Compare this with the other project')`, 'its session, open in the chat')
    assert.equal(await app.page(`document.querySelector('.margin .tabs button.active')?.textContent`), 'Chat')

    // The context is a context, and it is in no repository. The reader is asked about that, and git starts one.
    assert.deepEqual(await app.page(names('.rail .ask button')), ['Start a repository'])
    await app.press('.rail .ask button', 'Start a repository')
    await app.until(`document.querySelectorAll('.rail .ask').length === 0`, 'nothing left to ask')
    assert.equal(existsSync(path.join(context, '.git/HEAD')), true)

    // Committing starts what the repository names, so it is not done in a context the reader has not trusted.
    await app.press('.rail-foot button', 'Commit…')
    await app.until(`document.querySelector('.error')?.textContent.includes('commits only in a context you trust')`, 'the reader is told why nothing was committed')
    assert.equal(existsSync(path.join(context, '.git/index')), false)

    // The app kept its own data in the folder it was given, not in the reader's.
    assert.ok((await readdir(app.userData)).length > 0)
    assert.equal(existsSync(path.join(app.userData, 'trusted.json')), false)
  } finally {
    await app.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('with no context open, the window offers the contexts opened last, and opens one with a click', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-e2e-'))
  const context = path.join(root, 'example')
  await cp(path.resolve(import.meta.dirname, '../../../../contexts/_example'), context, { recursive: true })
  // As if the reader had opened these on an earlier day. The second folder is gone since.
  const app = await launch('', { 'recent.json': JSON.stringify([context, path.join(root, 'gone')]) })
  try {
    await app.until(`document.querySelectorAll('.welcome .recent .row').length === 1`, 'the context opened last, and not the one that is gone')
    assert.match(await app.page<string>(`document.querySelector('.welcome .meta').textContent`), /^Version \d+\.\d+\.\d+/)
    await app.press('.welcome .recent strong', 'example')
    await app.until(`document.querySelector('.rail h2')?.textContent === 'example'`, 'the context is open')
    // Switching goes back to that window, not to the file picker, and the context just left is in its list.
    await fromPalette(app, 'Switch context…')
    await app.until(`document.querySelectorAll('.welcome .recent .row').length === 1 && !document.querySelector('.rail')`, 'the window of the contexts opened last')
    await app.press('.welcome .recent strong', 'example')
    await app.until(`document.querySelector('.rail h2')?.textContent === 'example'`, 'the context is open again')
  } finally {
    await app.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('in a context the reader trusts, a script of the project runs from its button, with no agent', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-e2e-'))
  const context = path.join(root, 'example')
  await cp(path.resolve(import.meta.dirname, '../../../../contexts/_example'), context, { recursive: true })
  // A policy on the shelf as Word wrote it also checks reading its text.
  if (process.platform !== 'win32') {
    await writeFile(path.join(root, 'terms.txt'), 'Suppliers are reviewed every eighteen months.\n')
    if (mac) {
      execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', path.join(context, 'shelf/terms.docx'), path.join(root, 'terms.txt')])
    } else {
      execFileSync(
        'libreoffice',
        ['--headless', '--norestore', `-env:UserInstallation=file://${path.join(root, 'libreoffice-profile')}`, '--convert-to', 'docx', '--outdir', path.join(context, 'shelf'), path.join(root, 'terms.txt')],
        { stdio: 'ignore' }
      )
    }
  }
  // A commit says who made it. The test is nobody in particular, whoever runs it.
  Object.assign(process.env, { GIT_AUTHOR_NAME: 'Reader', GIT_AUTHOR_EMAIL: 'reader@example.com', GIT_COMMITTER_NAME: 'Reader', GIT_COMMITTER_EMAIL: 'reader@example.com' })
  // The reader trusted this folder on an earlier day: that is what the app finds in its data folder.
  const app = await launch(context, { 'trusted.json': JSON.stringify([await realpath(context)]) })
  try {
    await app.until(`document.querySelector('.rail h2')?.textContent === 'example'`, 'the context is open')
    await app.press('.rail .row', 'document-review')
    await app.until(`[...document.querySelectorAll('.margin .tabs button')].some((each) => each.textContent === 'workflow')`, 'the workflow pane')

    // The button reads the script and what it is given. Pressing it runs that, and shows what it printed.
    await app.press('.margin .tabs button', 'workflow')
    assert.equal(await app.page(`document.querySelector('.margin .pane .run').innerText`), 'scripts/count-words.py draft/document.md')
    await app.page(`document.querySelector('.margin .pane .run').click()`)
    await app.until(`!!document.querySelector('.margin .ran pre')`, 'what the script printed')
    assert.match(await app.page<string>(`document.querySelector('.margin .ran pre').textContent`), /^draft\/document\.md: \d+ words\n$/)
    assert.match(await app.page<string>(`document.querySelector('.margin .ran .meta span').textContent`), /^scripts\/count-words\.py draft\/document\.md: done, [\d.]+ s$/)

    // A line that leaves something open asks for it first, and offers the files of the project.
    await app.page(`document.querySelectorAll('.margin .pane .run')[1].click()`)
    await app.until(`!!document.querySelector('.margin .given input')`, 'the question before the run')
    assert.ok((await app.page<string[]>(`[...document.querySelectorAll('#project-files option')].map((each) => each.value)`)).includes('intents.md'))
    await app.page(`(() => {
      const input = document.querySelector('.margin .given input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'intents.md')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    })()`)
    await app.until(`document.querySelector('.margin .ran pre')?.textContent.startsWith('intents.md: ')`, 'what the script printed for the file that was given')

    // A script has a card of its own in the tree, and runs from there too, given nothing.
    await app.press('.projects .tree .row', 'count-words.py')
    await app.until(`document.querySelector('.source strong')?.textContent === 'count-words.py'`, 'the card of the script')
    await app.press('.source .acts button', 'Run it')
    await app.until(`!!document.querySelector('.source .ran pre')`, 'what the script printed, on its card')
    assert.match(await app.page<string>(`document.querySelector('.source .ran pre').textContent`), /^draft\/document\.md: \d+ words\n$/)

    if (process.platform !== 'win32') {
      // The Word file on the shelf is found by what it says, and read as its text, with a way to the file itself.
      await app.page(`(() => {
        const input = document.querySelector('.rail .search')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'eighteen months')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
      await app.until(`[...document.querySelectorAll('.rail .hit')].some((each) => each.textContent.includes('terms.docx'))`, 'the Word file among the hits')
      await app.page(`[...document.querySelectorAll('.rail .hit')].find((each) => each.textContent.includes('terms.docx')).click()`)
      await app.until(`document.querySelector('.center .bar').textContent.includes('Show the original')`, 'its text on the page')
      assert.match(await app.page<string>(`document.querySelector('.center .prose').textContent`), /Suppliers are reviewed every eighteen months/)
      // With LibreOffice, the same file is read as it is laid out, and back as its text.
      if (mac && existsSync('/Applications/LibreOffice.app')) {
        await app.press('.center .view-as button', 'Pages')
        await app.until(`document.querySelector('.center .sheet img')?.naturalWidth > 0`, 'the page of the Word file')
        await app.press('.center .view-as button', 'Text')
        await app.until(`!!document.querySelector('.center .prose.twin')`, 'its text again')
      }
      // Enter asks the whole context: the question takes the page, with the passages closest in meaning, or why there are none.
      // Esc gives the page back as it was.
      await app.page(`document.querySelector('.rail .search').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
      await app.until(`document.querySelector('.center .question h1')?.textContent === 'eighteen months'`, 'the question on the page')
      assert.equal(await app.page(`getComputedStyle([...document.querySelectorAll('.center > .scroll')].at(-1)).display`), 'none')
      await app.until(`!!document.querySelector('.center .question .passage, .center .question .summary, .center .question h1 + p.meta')`, 'the passages, or why there are none')
      await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
      await app.until(`!document.querySelector('.center .question')`, 'the question closed')
      assert.match(await app.page<string>(`document.querySelector('.center .bar').textContent`), /Show the original/)
      await app.page(`(() => {
        const input = document.querySelector('.rail .search')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
    }

    // Here the reader commits. A repository is started, and what is in the context goes into one commit, in their words.
    await app.press('.rail .ask button', 'Start a repository')
    await app.until(`!!document.querySelector('.rail-foot button')`, 'the way to commit')
    await app.press('.rail-foot button', 'Commit…')
    await app.until(`!!document.querySelector('.rail-foot input')`, 'the words of the commit are asked for')
    assert.match(await app.page<string>(`document.querySelector('.rail-foot input').placeholder`), /^What changed, in \d+ files$/)
    await app.page(`(() => {
      const input = document.querySelector('.rail-foot input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'The example, as it came')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.form.requestSubmit()
    })()`)
    await app.until(`/^Committed \\d+ files\\.$/.test(document.querySelector('.rail-foot .meta')?.textContent ?? '')`, 'the commit is made')
    assert.equal(await readFile(path.join(context, '.git/COMMIT_EDITMSG'), 'utf8'), 'The example, as it came\n')
    // With nothing changed since, there is nothing to commit, and the reader is told so.
    await app.press('.rail-foot button', 'Commit…')
    await app.until(`document.querySelector('.rail-foot .meta')?.textContent === 'Nothing has changed since the last commit.'`, 'nothing to commit')

    // The history of a draft: what changed since the last commit, and each commit, with what it changed.
    const draft = path.join(context, 'projects/document-review/draft/document.md')
    await writeFile(draft, (await readFile(draft, 'utf8')) + '\nA line after the commit.\n')
    await app.press('.projects .tree .row', 'document.md')
    await app.until(`[...document.querySelectorAll('.center .bar button')].some((each) => each.textContent === 'History')`, 'the History button, in a context the reader trusts')
    await app.press('.center .bar button', 'History')
    await app.until(`document.querySelectorAll('.history li .row').length === 2`, 'the change since the commit, and the commit')
    assert.deepEqual(await app.page(`[...document.querySelectorAll('.history li .row strong')].map((each) => each.textContent)`), ['Since the last commit', 'The example, as it came'])
    await app.press('.history li .row strong', 'Since the last commit')
    await app.until(`[...document.querySelectorAll('.history .diff .in')].some((each) => each.textContent === '+ A line after the commit.')`, 'the line added since')
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    await app.until(`!document.querySelector('.center .history')`, 'the draft again')

    // Pull requests are a project's that is a clone of a repository on a forge the reader added. This one is not, and the page says so.
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))`)
    await app.until(`!!document.querySelector('.palette')`, 'the palette')
    await app.press('.palette .row', 'Pull requestsShow')
    await app.until(`document.querySelector('.pulls .error')?.textContent.includes('not a git repository of its own')`, 'why there is no pull request')
    await app.page(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
    await app.until(`!document.querySelector('.center .pulls')`, 'the draft again')

    // The reader's editor opens the file at the line of the comment that is active: a marker line above it counts.
    // touch stands in for an editor: it makes a file named as the editor would be given it, FILE:LINE.
    await app.page(`window.mate.setEditor('/usr/bin/touch')`)
    await app.press('.margin .tabs button', 'Review')
    await app.until(`!!document.querySelector('.margin .thread')`, 'the comment in the margin')
    await app.page(`document.querySelector('.margin .thread').click()`)
    const line = (await readFile(draft, 'utf8')).split('\n').findIndex((each) => each.includes('The sentence being discussed.')) + 1
    await app.press('.center .bar button', 'Open in editor')
    for (let waited = 0; waited < 50 && !existsSync(`${await realpath(draft)}:${line}`); waited++) await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(existsSync(`${await realpath(draft)}:${line}`), true)
  } finally {
    await app.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('a document made from a Word file offers its comments for a copy of that file, private ones unticked', { skip: !mac }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-e2e-'))
  const context = path.join(root, 'example')
  await cp(path.resolve(import.meta.dirname, '../../../../contexts/_example'), context, { recursive: true })
  const project = path.join(context, 'projects/document-review')
  await writeFile(path.join(root, 'terms.txt'), 'Suppliers are reviewed every eighteen months.\n')
  execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', path.join(project, 'terms.docx'), path.join(root, 'terms.txt')])
  await writeFile(path.join(project, 'terms.md'), '---\nsource: terms.docx\n---\n\nSuppliers are reviewed every eighteen months.\n')
  const app = await launch(context)
  try {
    await app.until(`document.querySelector('.rail h2')?.textContent === 'example'`, 'the context is open')
    await app.press('.rail .row', 'document-review')
    await app.until(`document.querySelectorAll('.projects .tree .row').length > 0`, 'the project is open')
    await app.page(`window.mate.addComment('document-review', '/terms.md', 'eighteen months', 'Why so long?', 'you')`)
    await app.press('.projects .tree .row', 'terms.md')
    await app.until(`document.querySelector('.margin .thread blockquote')?.textContent === 'eighteen months'`, 'the comment in the margin')
    // The list is of what the copy would get. The dialog that says where it goes cannot be pressed from a test.
    await app.press('.margin button', 'Export comments to Word…')
    await app.until(`document.querySelector('dialog.wordout')?.open === true`, 'the list')
    assert.match(await app.page<string>(`document.querySelector('dialog.wordout').textContent`), /A copy of terms\.docx.*private.*Why so long\?/s)
    assert.deepEqual(await app.page(`[...document.querySelectorAll('dialog.wordout input[type=checkbox]')].map((each) => each.checked)`), [false, false])
    assert.equal(await app.page(`document.querySelector('dialog.wordout .primary').disabled`), true)
    await app.page(`document.querySelector('dialog.wordout input[type=checkbox]').click()`)
    await app.until(`!document.querySelector('dialog.wordout .primary').disabled && !!document.querySelector('dialog.wordout input[aria-label="Your name in Word"]')`, 'ticked, and the name asked for')
    await app.press('dialog.wordout button', 'Cancel')
    await app.until(`!document.querySelector('dialog.wordout')`, 'the list closed')
  } finally {
    await app.close()
    await rm(root, { recursive: true, force: true })
  }
})
