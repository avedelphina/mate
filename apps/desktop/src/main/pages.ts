import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isPaged } from '../shared/twin'
import { realInside } from './context'

/**
 * A document as pictures of its pages. A PDF is drawn as it is; a Word file is first made into a PDF by
 * LibreOffice, when the reader has it. What is made is kept outside the context, for as long as the app
 * runs: a document can pull another file of the computer into itself, and that must not land where agents read.
 */
export type Page = { pages: number; data: string; mimeType: 'image/jpeg' }

const MAC_SOFFICE = '/Applications/LibreOffice.app/Contents/MacOS/soffice'
const NO_OFFICE = 'Pages of a Word file need LibreOffice. It is not installed.'

const run = (command: string, args: string[], input?: Buffer, seconds = 60) =>
  new Promise<string>((resolve, reject) => {
    const child = execFile(command, args, { timeout: seconds * 1000, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, (failed, out) =>
      failed ? reject(failed) : resolve(out)
    )
    child.stdin?.on('error', () => {})
    child.stdin?.end(input)
  })

let kept: Promise<string> | null = null
let keptDir = ''
const made = new Map<string, Promise<string>>()

/** On quit: the PDFs made of Word files are taken away. */
export function dropPages(): void {
  if (keptDir) rmSync(keptDir, { recursive: true, force: true })
}

async function convert(file: string, key: string): Promise<string> {
  kept ??= mkdtemp(path.join(tmpdir(), 'mate-pages-')).then((dir) => (keptDir = dir))
  const dir = path.join(await kept, key)
  await mkdir(dir, { recursive: true })
  const args = [
    '--headless', '--nologo', '--nodefault', '--nofirststartwizard', '--nolockcheck', '--norestore',
    `-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile')).href}`,
    '--convert-to', 'pdf', '--outdir', dir, file
  ]
  try {
    if (process.platform === 'darwin') {
      if (!existsSync(MAC_SOFFICE)) throw new Error(NO_OFFICE)
      // A document may name pictures on the network. LibreOffice is given none.
      await run('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network-outbound (remote ip))', MAC_SOFFICE, ...args], undefined, 120)
    } else {
      // ponytail: Linux converts with the network open, as the text twins do. Put both in Bubblewrap.
      await run('libreoffice', args, undefined, 120).catch((failed: NodeJS.ErrnoException) => {
        throw failed.code === 'ENOENT' ? new Error(NO_OFFICE) : failed
      })
    }
    const out = (await readdir(dir)).find((each) => each.toLowerCase().endsWith('.pdf'))
    if (!out) throw new Error('LibreOffice made no pages of this file.')
    await rename(path.join(dir, out), path.join(dir, 'pages.pdf'))
    return path.join(dir, 'pages.pdf')
  } finally {
    await rm(path.join(dir, 'profile'), { recursive: true, force: true })
  }
}

/** The PDF a file is drawn from. One conversion for each state of a file, however many pages ask at once. */
async function asPdf(file: string): Promise<string> {
  if (file.toLowerCase().endsWith('.pdf')) return file
  const info = await stat(file)
  const key = createHash('sha256').update(`${file}\0${info.mtimeMs}\0${info.size}`).digest('hex').slice(0, 24)
  let pdf = made.get(key)
  if (!pdf) {
    pdf = convert(file, key)
    made.set(key, pdf)
    pdf.catch(() => made.delete(key))
  }
  return pdf
}

/** Page `number`, from 1, of a document of the context. */
export async function readPage(contextDir: string, relative: string, number: number, helper: string): Promise<Page> {
  const parts = relative.split('/')
  if (!isPaged(relative) || parts.some((part) => part === '' || part.startsWith('.'))) throw new Error('That is not a document with pages.')
  if (!Number.isInteger(number) || number < 1) throw new Error('There is no such page.')
  const file = await realInside(contextDir, ...parts)
  if ((await stat(file)).size > 50 * 1024 * 1024) throw new Error('That file is larger than 50 MB.')
  const pdf = await asPdf(file)
  if (process.platform === 'darwin') {
    if (!existsSync(helper)) throw new Error('Pages need the Mac helper. Run pnpm build:assist.')
    // ponytail: the whole PDF is handed over for each page. Keep a helper running if long documents drag.
    const answer = JSON.parse(await run(helper, ['--page', String(number)], await readFile(pdf))) as { jpeg?: string; pages?: number; error?: string }
    if (!answer.jpeg || !answer.pages) throw new Error(answer.error ?? 'This page could not be drawn.')
    return { pages: answer.pages, data: answer.jpeg, mimeType: 'image/jpeg' }
  }
  const pages = Number(/^Pages:\s+(\d+)/m.exec(await run('pdfinfo', [pdf]))?.[1] ?? 0)
  if (number > pages) throw new Error('There is no such page.')
  const dir = await mkdtemp(path.join(tmpdir(), 'mate-page-'))
  try {
    const out = path.join(dir, 'page')
    await run('pdftoppm', ['-jpeg', '-r', '144', '-f', String(number), '-l', String(number), '-singlefile', pdf, out])
    return { pages, data: (await readFile(`${out}.jpg`)).toString('base64'), mimeType: 'image/jpeg' }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
