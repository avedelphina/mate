import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { dropPages, readPage } from '../src/main/pages.ts'

const HELPER = path.resolve(import.meta.dirname, '../assist/mate-assist')
const OFFICE = '/Applications/LibreOffice.app/Contents/MacOS/soffice'

test('a PDF and a Word file are drawn as pictures of their pages', { skip: process.platform !== 'darwin' || !existsSync(HELPER) }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-pages-test-'))
  const jpeg = (data: string) => Buffer.from(data, 'base64').subarray(0, 2).toString('hex')
  try {
    await mkdir(path.join(root, 'shelf'))
    await copyFile(path.join(import.meta.dirname, 'fixtures/classification.pdf'), path.join(root, 'shelf/classification.pdf'))
    const page = await readPage(root, 'shelf/classification.pdf', 1, HELPER)
    assert.ok(page.pages >= 1)
    assert.equal(jpeg(page.data), 'ffd8')
    await assert.rejects(readPage(root, 'shelf/classification.pdf', page.pages + 1, HELPER), /no such page/)
    await assert.rejects(readPage(root, '../outside.pdf', 1, HELPER))
    await assert.rejects(readPage(root, 'shelf/page.html', 1, HELPER), /not a document with pages/)

    await t.test('a Word file, through LibreOffice', { skip: !existsSync(OFFICE) }, async () => {
      await writeFile(path.join(root, 'terms.txt'), 'Suppliers are reviewed every eighteen months.\n')
      execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', path.join(root, 'shelf/terms.docx'), path.join(root, 'terms.txt')])
      const first = await readPage(root, 'shelf/terms.docx', 1, HELPER)
      assert.equal(first.pages, 1)
      assert.equal(jpeg(first.data), 'ffd8')
    })
  } finally {
    dropPages()
    await rm(root, { recursive: true, force: true })
  }
})
