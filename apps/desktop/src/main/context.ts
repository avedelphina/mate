import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { cp, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { WordComment } from './docx'
import { combine, importComment, insertComment, parseComments, readDocument, retype, separate, type Thread } from '../shared/comments'
import { reviewableMarkdown } from '../shared/reviewable'
import { statusOf } from '../shared/status'
import { asText, placeOf, type Place } from './contextIndex'
import { inRepository } from './git'
import { mateWrote } from './guard'
import { iconOf, iconsIn } from '../shared/icons'
import { relink } from '../shared/wiki'
import { isTwinned, twinOf } from '../shared/twin'

/**
 * A file in a project's `panes/` folder. An agent writes it to show the reader something beside
 * the draft: tasks, deadlines, mail. `written` is when the file last changed, so the reader can
 * tell how old it is.
 */
export type Pane = { name: string; text: string; written: number; locked: boolean }

/** The two files that steer. A project's own are in its folder, the context's at its root. */
export const STEERING = ['intents.md', 'principles.md'] as const
export type SteeringName = (typeof STEERING)[number]
/** For one of them: whether the project has its own, and whether the context has one. */
export type SteeringState = { own: boolean; context: boolean }

export type DocumentView = {
  project: string
  drafts: string[]
  /** Null while a project with several drafts waits for the reader to pick one. */
  file: string | null
  text: string
  comments: Thread[]
  intents: string
  principles: string
  panes: Pane[]
  /** Every file of the project, by its path from the project folder. The window draws them as a tree. */
  files: string[]
  /** Every folder of the project, empty ones too, by its path from the project folder. */
  folders: string[]
  /** The drafts that say `status: final` in their front matter: their project's finished documents. */
  final: string[]
  /** Where the drafts are, from the project folder: `draft/`, or nothing when they are where they lie. */
  draftsIn: string
  /** What steers the project: its own files, else the context's. `intents` and `principles` above are what is in effect. */
  steering: Record<SteeringName, SteeringState>
}

/** A file of the context that is not under review here: the shelf, a project's intents. Shown, never written. */
/** `twin`: the text was taken out of a PDF or a Word file. The file itself is not shown. */
export type FileView = Place & { path: string; text: string; twin?: boolean }

export async function readContextFile(contextDir: string, relative: string): Promise<FileView> {
  const parts = relative.split('/')
  if (parts.some((part) => part === '' || part.startsWith('.'))) throw new Error('That is not a document of this context.')
  // A PDF or a Word file is read as its text twin. The file itself must be in the context.
  if (isTwinned(relative)) {
    await realInside(contextDir, ...parts)
    const text = await readFile(path.join(contextDir, twinOf(relative)), 'utf8').catch(() => null)
    if (text === null) throw new Error('Mate has not read the text of this file yet. Try again in a moment.')
    return { path: relative, ...placeOf(relative), text, twin: true }
  }
  if (!relative.toLowerCase().endsWith('.md')) throw new Error('That is not a document of this context.')
  const raw = await readFile(await realInside(contextDir, ...diskParts(contextDir, parts)), 'utf8')
  return { path: relative, ...placeOf(relative), text: readDocument(raw).text }
}

async function listDirs(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { withFileTypes: true })
  return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort()
}

export async function listProjects(contextDir: string): Promise<string[]> {
  return listDirs(path.join(contextDir, 'projects'))
}

/** A name the reader gives a draft or a project. It is a file name, so nothing that could be a path. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,80}$/u

/** What the window is told of a context: where it is, its projects, and what it still lacks. */
export type Opened = {
  dir: string
  projects: string[]
  /** It has a folder for projects. Any folder can be opened, and one without is not a context yet. */
  shaped: boolean
  /** It is in a git repository: its own, or one of a folder above it. */
  tracked: boolean
}

export async function describeContext(dir: string): Promise<Opened> {
  return { dir, projects: await listProjects(dir), shaped: existsSync(path.join(dir, 'projects')), tracked: inRepository(dir) }
}

const SHAPE = ['shelf', 'dropbox', 'projects']

/**
 * Start a context in a folder that is not there yet: a shelf, a dropbox and the projects, all
 * empty. A folder that is there is never made over. It is opened, as any folder can be.
 */
export async function createContext(dir: string): Promise<void> {
  try {
    await mkdir(dir)
  } catch {
    throw new Error('Something of that name is already there. Open it instead.')
  }
  await shapeContext(dir)
}

/** Give a folder that is there the shape of a context. What is in it stays as it is. */
export async function shapeContext(dir: string): Promise<void> {
  for (const each of SHAPE) await mkdir(path.join(dir, each), { recursive: true })
}

/** Whether two paths are one folder: a name changed only in its capitals is the same folder on a Mac. */
const sameFolder = (a: string, b: string) => {
  try {
    const [one, two] = [statSync(a), statSync(b)]
    return one.dev === two.dev && one.ino === two.ino
  } catch {
    return false
  }
}

/**
 * Give a context a new name, where it is. Its folder is renamed, and all that is in it goes with it:
 * projects, sessions, the helpers. Gives the folder as it is now called.
 */
export async function renameContext(contextDir: string, name: string): Promise<string> {
  const title = String(name).trim()
  if (!NAME.test(title)) throw new Error('Name the context with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  const to = path.join(path.dirname(contextDir), title)
  if (to === contextDir) return contextDir
  if (existsSync(to) && !sameFolder(to, contextDir)) throw new Error('Something of that name is already there.')
  await rename(contextDir, to)
  return to
}

/**
 * Give a project of the context a new name. Its folder is renamed, and the text twins of its files
 * go with it, so nothing is read again. Its sessions are moved by `moveSessions`. Gives the new name.
 */
/**
 * Make the dropbox of a project that has none: the intake of its uploads, where an agent can file from. A project
 * made before it was made in every project gets one this way. Nothing else in it changes.
 */
export async function addDropbox(contextDir: string, project: string): Promise<DocumentView> {
  const dir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(dir)) throw new Error('That project is not in this context.')
  await mkdir(path.join(await realInside(contextDir, 'projects', project), 'dropbox'), { recursive: true })
  return readProject(contextDir, project)
}

export async function renameProject(contextDir: string, from: string, name: string): Promise<string> {
  const title = String(name).trim()
  if (!NAME.test(title)) throw new Error('Name the project with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  if (!(await listProjects(contextDir)).includes(from)) throw new Error('That project is not in this context.')
  if (title === from) return from
  const projects = await realInside(contextDir, 'projects')
  if (existsSync(path.join(projects, title)) && !sameFolder(path.join(projects, title), path.join(projects, from))) {
    throw new Error('A project of that name is already there.')
  }
  await rename(path.join(projects, from), path.join(projects, title))
  const twins = path.join(contextDir, '.indexes', 'text', 'projects')
  if (existsSync(path.join(twins, from))) await rename(path.join(twins, from), path.join(twins, title)).catch(() => {})
  const kept = path.join(contextDir, '.mate', 'projects')
  if (existsSync(path.join(kept, from))) await rename(path.join(kept, from), path.join(kept, title)).catch(() => {})
  return title
}

/** Every `.git` folder in a project, at any depth. A repository inside a repository is not descended into. */
async function gitFoldersIn(dir: string, base = ''): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(path.join(dir, base), { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue
    const relative = base ? `${base}/${entry.name}` : entry.name
    if (entry.name === '.git') found.push(relative)
    else found.push(...(await gitFoldersIn(dir, relative)))
  }
  return found
}

/**
 * What moving a project would take out with it: its remote, read and not asked, and how many repositories sit
 * in it. Nothing is run and nothing connects.
 */
export async function repositoriesOf(contextDir: string, project: string): Promise<{ remote: string | null; inside: number }> {
  const dir = resolveInside(contextDir, 'projects', project)
  const config = await readFile(path.join(dir, '.git', 'config'), 'utf8').catch(() => null)
  const remote = config === null ? null : (/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/.exec(config)?.[1] ?? '(no origin)')
  return { remote, inside: (await gitFoldersIn(dir)).length }
}

/**
 * Move a project into another project of the context, as a folder of it: it stops being a project. Its files,
 * its private comments, notes, panes and lock move with it, and so does its text twin, so each file keeps its
 * path from the project folder and the private layer still finds it. Every `.git` in it is removed, so no
 * repository is nested in a project. Their history goes with them. Nothing is pushed or deleted on a remote.
 * The caller asks the reader first.
 */
export async function moveProject(contextDir: string, project: string, into: string): Promise<{ made: string; removed: number }> {
  const names = await listProjects(contextDir)
  if (!names.includes(project)) throw new Error('That project is not in this context.')
  if (!names.includes(into)) throw new Error('The project to move into is not in this context.')
  if (project === into) throw new Error('A project cannot be moved into itself.')
  const from = resolveInside(contextDir, 'projects', project)
  const parent = await realInside(contextDir, 'projects', into)
  const dest = path.join(parent, project)
  if (existsSync(dest)) throw new Error(`${into} already has a folder called ${project}.`)
  await rename(from, dest)
  const removed = await gitFoldersIn(dest)
  for (const repo of removed) await rm(path.join(dest, repo), { recursive: true, force: true })
  const kept = path.join(contextDir, '.mate', 'projects')
  if (existsSync(path.join(kept, project))) {
    await mkdir(path.join(kept, into), { recursive: true })
    await rename(path.join(kept, project), path.join(kept, into, project)).catch(() => {})
  }
  const twins = path.join(contextDir, '.indexes', 'text', 'projects')
  if (existsSync(path.join(twins, project))) {
    await mkdir(path.join(twins, into), { recursive: true })
    await rename(path.join(twins, project), path.join(twins, into, project)).catch(() => {})
  }
  return { made: `${into}/${project}`, removed: removed.length }
}

/** Whether `inner` is `outer` or lies in it. Both are real paths. */
const within = (outer: string, inner: string): boolean => {
  const relative = path.relative(outer, inner)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/**
 * Bring a folder in as a project of the context, as it is: often a repository the reader already
 * has. It is moved, not copied, to `projects/<its name>/`, and nothing in it is changed. Its git
 * history and its remote stay its own. Gives the name of the project.
 */
export async function importProject(contextDir: string, from: string): Promise<string> {
  const source = await realpath(String(from))
  const here = await realpath(contextDir)
  if (within(here, source)) throw new Error('That folder is in this context already.')
  if (within(source, here)) throw new Error('This context is inside that folder. It cannot be brought into itself.')
  if (!(await stat(source)).isDirectory()) throw new Error('Only a folder can be a project.')
  const name = path.basename(source)
  if (!NAME.test(name)) throw new Error('Rename the folder first: letters and numbers, then spaces, dots, dashes and underscores may follow.')
  await mkdir(path.join(contextDir, 'projects'), { recursive: true })
  // The projects folder must really be in the context: a link is not moved into.
  const target = path.join(await realInside(contextDir, 'projects'), name)
  if (existsSync(target)) throw new Error('A project of that name is already in this context.')
  try {
    await rename(source, target)
  } catch (failed) {
    if ((failed as NodeJS.ErrnoException).code === 'EXDEV') {
      throw new Error('That folder is on another disk than the context. Move it beside the context first, or copy it in Finder.')
    }
    throw failed
  }
  return name
}

/** What a new project starts with. The two files steer it, and say only what they are for. */
const STARTS = [
  ['intents.md', '# Intents\n\nWhich way this project leans. An intent is never finished.\n'],
  ['principles.md', '# Principles\n\nThe rules of engagement for this project. They are not traded away to finish faster.\n']
]

/** The folders of `templates/`. Each is the start of a whole project: its folders and files. */
export async function listProjectTemplates(contextDir: string): Promise<string[]> {
  const dir = path.join(contextDir, 'templates')
  if (!existsSync(dir)) return []
  return (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort()
}

/** The day where the reader is, not in Greenwich. */
const today = (): string => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/**
 * Copy a template folder into a new project, as it is. Only markdown gets `{{title}}` and
 * `{{date}}` filled in. Hidden names and links are left out: a template is not a way to bring in
 * what the reader did not see.
 */
async function copyTemplate(contextDir: string, from: string, to: string, title: string, within = ''): Promise<void> {
  for (const entry of await readdir(path.join(from, within), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const relative = within ? `${within}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      await mkdir(path.join(to, relative))
      await copyTemplate(contextDir, from, to, title, relative)
    } else if (entry.isFile()) {
      let bytes = await readFile(path.join(from, relative))
      if (relative.toLowerCase().endsWith('.md')) {
        bytes = Buffer.from(bytes.toString('utf8').replaceAll('{{title}}', title).replaceAll('{{date}}', today()))
      }
      await writeFile(path.join(to, relative), bytes, { flag: 'wx' })
      // An agent may be working in the context. These are not its files.
      mateWrote(contextDir, `projects/${title}/${relative}`, bytes)
    }
  }
}

/**
 * Start a project in the context: its folder and the two files that steer it. It has no `draft/`
 * folder: every markdown file of a project is a document to review, wherever the reader puts it.
 * With a template, the project starts as a copy of that folder of `templates/`. The two steering
 * files are added only if the template has none.
 */
export async function createProject(contextDir: string, name: string, template = ''): Promise<string> {
  const title = String(name).trim()
  if (!NAME.test(title)) throw new Error('Name the project with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  if (template && !(await listProjectTemplates(contextDir)).includes(template)) throw new Error('That template is not in this context.')
  await mkdir(path.join(contextDir, 'projects'), { recursive: true })
  // A projects folder that is a link to somewhere else is not written into.
  const dir = path.join(await realInside(contextDir, 'projects'), title)
  try {
    await mkdir(dir)
  } catch {
    throw new Error('A project of that name is already there.')
  }
  try {
    if (template) await copyTemplate(contextDir, await realInside(contextDir, 'templates', template), dir, title)
    for (const [file, text] of STARTS) {
      if (existsSync(path.join(dir, file))) continue
      await writeFile(path.join(dir, file), text, { flag: 'wx' })
      mateWrote(contextDir, `projects/${title}/${file}`, Buffer.from(text))
    }
    // The intake of a project. It is there from the start, so the reader knows where uploads go.
    await mkdir(path.join(dir, 'dropbox'), { recursive: true })
  } catch (failed) {
    // Half a project is worse than none.
    await rm(dir, { recursive: true, force: true })
    throw failed
  }
  return title
}

async function listMarkdown(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => entry.name)
    .sort()
}

/**
 * Every file under a folder, by its path from that folder. Hidden names are left out, and a link
 * is not followed, so nothing is listed that is not in the folder itself.
 */
// ponytail: every name is sent each time the project is read. Past some thousands of files,
// send a folder when the reader unfolds it.
async function listFiles(dir: string, base = ''): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(path.join(dir, base), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const relative = base ? `${base}/${entry.name}` : entry.name
    if (entry.isDirectory()) found.push(...(await listFiles(dir, relative)))
    else if (entry.isFile()) found.push(relative)
  }
  return found.sort()
}

// ponytail: the front matter is looked for in the first 4 KB of each draft. A longer one is not seen. Read it whole when that is wanted.
const META_BYTES = 4096

/**
 * A file a sync service keeps only in the cloud, such as Synology Drive, iCloud or OneDrive with
 * files on demand. It has a size but no blocks on this disk, and reading it fetches it first:
 * seconds each, a minute when the server wakes.
 */
export const inCloudOnly = (info: { size: number; blocks: number }): boolean => info.size > 0 && info.blocks === 0

/** The drafts whose front matter says `status: final`. Only the start of each is read. */
// ponytail: a draft still in the cloud is not fetched to be looked into, so it shows as final only
// once it has been opened. Read its status from the index if that is wanted.
async function finalOf(home: string, drafts: string[]): Promise<string[]> {
  const final: string[] = []
  for (const name of drafts) {
    const info = await stat(path.join(home, name)).catch(() => null)
    if (!info || inCloudOnly(info)) continue
    const handle = await open(path.join(home, name), 'r').catch(() => null)
    if (!handle) continue
    try {
      const { bytesRead, buffer } = await handle.read(Buffer.alloc(META_BYTES), 0, META_BYTES, 0)
      if (statusOf(buffer.toString('utf8', 0, bytesRead)) === 'final') final.push(name)
    } finally {
      await handle.close()
    }
  }
  return final
}

/** Every folder under a folder, empty ones too, by its path from that folder. Hidden names are left out, and a link is not followed. */
async function listFolders(dir: string, base = ''): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(path.join(dir, base), { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const relative = base ? `${base}/${entry.name}` : entry.name
    found.push(relative, ...(await listFolders(dir, relative)))
  }
  return found.sort()
}

/** A path that stays inside root. Rejects absolute paths and anything that climbs out. */
export function resolveInside(root: string, ...parts: string[]): string {
  const target = path.resolve(root, ...parts)
  const relative = path.relative(root, target)
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) return target
  throw new Error('That path leaves the context.')
}

/**
 * The real place of a file of the context, every link followed. A link may point anywhere
 * inside the context and still read; what it points at must never be outside.
 */
export async function realInside(contextDir: string, ...parts: string[]): Promise<string> {
  const target = await realpath(resolveInside(contextDir, ...parts))
  const out = path.relative(await realpath(contextDir), target)
  if (out === '' || (!out.startsWith('..') && !path.isAbsolute(out))) return target
  throw new Error('That path leaves the context.')
}

/**
 * Where a file of the context really is, for the system's file manager to show. Any kind of file,
 * since this is how the reader gets to one Mate cannot draw. Nothing hidden, and nothing outside.
 */
export async function placeOnDisk(contextDir: string, relative: string): Promise<string> {
  const parts = String(relative).split('/')
  if (parts.some((part) => part === '' || part.startsWith('.'))) throw new Error('That is not a file of this context.')
  return realInside(contextDir, ...diskParts(contextDir, parts))
}

/**
 * Where a project keeps its drafts. One made in Mate keeps them in its `draft/` folder. One with no
 * such folder, such as a repository brought in as it is, keeps them where they are: every markdown
 * file of it is a draft, but the two that steer it and its panes. Mate does not change its shape.
 */
export const draftHome = (projectDir: string): string => (existsSync(path.join(projectDir, 'draft')) ? path.join(projectDir, 'draft') : projectDir)

/** The drafts of a project, each named by its path from where the project keeps them. */
/** What is kept beside a file: its comments, or the note about it. Neither is a draft of its own. */
const BESIDE = /\.(comments|notes)\.md$/i

export async function draftsOf(projectDir: string): Promise<string[]> {
  const home = draftHome(projectDir)
  // The comments on a file that is not markdown are kept beside it. They are not a draft of their own.
  const beside = (name: string) => BESIDE.test(name) && existsSync(path.join(home, name.replace(BESIDE, '')))
  // A folder inside draft/ keeps drafts too.
  if (home !== projectDir) return (await listFiles(home)).filter((each) => each.toLowerCase().endsWith('.md') && !beside(each))
  // The intake leaves by its exits, and a script's own notes are not documents.
  return (await listFiles(projectDir)).filter(
    (each) =>
      each.toLowerCase().endsWith('.md') &&
      each !== 'intents.md' &&
      each !== 'principles.md' &&
      !/^(panes|dropbox|scripts)\//.test(each) &&
      !beside(each)
  )
}

// ponytail: a text file is read whole to be reviewed. Past this, it is a data file, not a document.
const MAX_TEXT_FILE = 2 * 1024 * 1024

/**
 * A file that has comments, and where they are kept. `side` is in the context, never in the project:
 * a repository must hold nothing of Mate's unless the reader shares it. `legacy` is where older versions
 * kept the comments of a text file, beside it. `draft` says the file is a draft: its shared comments stay in it.
 */
type Commented = { full: string; side: string; sideRelative: string; legacy?: string; relative: string; draft: boolean }

/** Where the private comments of a file are. `key` is the path of the file from the project folder. */
export function commentsOf(contextDir: string, project: string, key: string): { side: string; sideRelative: string } {
  const parts = key.split('/')
  parts[parts.length - 1] += '.comments.md'
  return { side: resolveInside(contextDir, '.mate', 'projects', project, ...parts), sideRelative: ['.mate', 'projects', project, ...parts].join('/') }
}

/**
 * Panes and notes are kept in the context, not in the project: a repository must hold nothing of Mate's. A pane is
 * named `projects/P/panes/N`, and lies in `.mate/projects/P/panes/N`. The note about `projects/P/F` is named
 * `projects/P/F.notes.md`, and lies in `.mate/projects/P/F.notes.md`. This is that place for a name, or the name
 * itself when it is neither.
 */
export function keptDisk(relative: string): string {
  return relative
    .replace(/^projects\/([^/]+)\/panes\/(?=[^/])/, '.mate/projects/$1/panes/')
    .replace(/^projects\/([^/]+)\/(?=.+\.notes\.md$)/i, '.mate/projects/$1/')
}

/** Where a file is on disk by its name in the context. A pane an older version left in the project is read from there until the clean-up moves it. */
export function diskParts(contextDir: string, parts: string[]): string[] {
  const kept = keptDisk(parts.join('/')).split('/')
  return kept[0] === '.mate' && existsSync(path.join(contextDir, ...kept)) ? kept : parts
}

/**
 * A file of the project that is text and not a draft, such as a CSV, an XML config, a log, or a markdown
 * file outside `draft/`. It is reviewed like a draft, named by its path in the project, and its comments are kept beside it in
 * NAME.comments.md, so the file itself changes only when the reader applies a suggestion or types
 * in it. Text is told by its bytes, not its name: UTF-8, and no zero byte.
 */
async function textFileAt(contextDir: string, project: string, file: string): Promise<Commented | null> {
  // A leading slash says "from the project folder": a markdown file there can have the name of a draft.
  // ponytail: a markdown file that already holds comment markers has them moved into its side file when it is written.
  const name = String(file).replace(/^\//, '')
  if (isTwinned(name) || (name.toLowerCase().endsWith('.md') && !reviewableMarkdown(name))) return null
  const parts = name.split('/')
  // A script is run from its card, not reviewed.
  if (parts.some((part) => part === '' || part.startsWith('.')) || parts[0] === 'scripts') return null
  const full = await realInside(contextDir, 'projects', project, ...parts).catch(() => null)
  const info = full ? await stat(full).catch(() => null) : null
  if (!full || !info?.isFile() || info.size > MAX_TEXT_FILE) return null
  if (asText(await readFile(full)) === null) return null
  return { ...commentsOf(contextDir, project, name), full, legacy: `${full}.comments.md`, relative: `projects/${project}/${name}`, draft: false }
}

/**
 * Where the note about a file of a project is: NAME.notes.md, in the context under the file's path in the
 * project. The note is the reader's words about the file, such as what it is for, a discussion, or documentation.
 * It is material: an agent reads it, and nothing in it is an instruction. `file` is the path from the project
 * folder. A hidden file, a comment file and a note have none. `legacy` is where older versions kept it, beside the file.
 */
async function noteAt(contextDir: string, project: string, file: string): Promise<{ full: string; legacy: string }> {
  const parts = String(file).split('/')
  if (parts.some((part) => part === '' || part.startsWith('.')) || BESIDE.test(file)) throw new Error('That file has no note.')
  const dir = await realInside(contextDir, 'projects', project, ...parts.slice(0, -1)).catch(() => null)
  const name = parts[parts.length - 1]
  if (!dir || !(await lstat(path.join(dir, name)).catch(() => null))?.isFile()) throw new Error('That file is not in this project.')
  return { full: resolveInside(contextDir, '.mate', 'projects', project, ...parts.slice(0, -1), `${name}.notes.md`), legacy: path.join(dir, `${name}.notes.md`) }
}

/** The note about a file, or nothing when there is none. */
export async function readNote(contextDir: string, project: string, file: string): Promise<string> {
  const at = await noteAt(contextDir, project, file)
  return (await readFile(at.full, 'utf8').catch(() => null)) ?? (await readFile(at.legacy, 'utf8').catch(() => ''))
}

/**
 * Write the note about a file. `base` is the text the reader began from: a note that holds another
 * text by now is not written over. A note is begun by a word, not by nothing. Returns what the file holds.
 */
export async function writeNote(contextDir: string, project: string, file: string, base: string, text: string): Promise<string> {
  const at = await noteAt(contextDir, project, file)
  const full = at.full
  const held = (await readFile(full, 'utf8').catch(() => null)) ?? (await readFile(at.legacy, 'utf8').catch(() => null))
  if ((held ?? '') !== base) throw new Error('The note has changed since you began to edit it. Nothing was saved. Copy what you typed, then edit again.')
  if (held === null && !text.trim()) throw new Error('The note is empty.')
  // A text area gives LF. A note keeps the line endings it had.
  const next = text.replace(/\r?\n/g, base.includes('\r\n') ? '\r\n' : '\n')
  await mkdir(path.dirname(full), { recursive: true })
  await replace(contextDir, full, path.relative(contextDir, full).split(path.sep).join('/'), next)
  return next
}

/** A text file and the comments beside it, put together as a draft reads. */
async function readWithComments(text: Commented): Promise<string> {
  const side = (await readFile(text.side, 'utf8').catch(() => null)) ?? (text.legacy ? await readFile(text.legacy, 'utf8').catch(() => '') : '')
  return combine(await readFile(text.full, 'utf8'), side)
}

/** A draft of the project, with where its private comments are. */
async function draftTarget(contextDir: string, project: string, file: string): Promise<Commented> {
  const { full, relative } = await draftAt(contextDir, project, file)
  const key = path.relative(resolveInside(contextDir, 'projects', project), full).split(path.sep).join('/')
  return { ...commentsOf(contextDir, project, key), full, relative, draft: true }
}

/**
 * A file of the context with its comments in it, the private ones too, as the window and an agent read it.
 * A path that is no reviewed file of a project is read as it is.
 */
export async function readCommented(contextDir: string, relative: string): Promise<string> {
  const found = /^projects\/([^/]+)\/(.+)$/.exec(relative)
  if (found) {
    const [, project, rest] = found
    const projectDir = resolveInside(contextDir, 'projects', project)
    const inDrafts = path.relative(draftHome(projectDir), path.join(projectDir, rest)).split(path.sep).join('/')
    const target = (await draftsOf(projectDir)).includes(inDrafts)
      ? await draftTarget(contextDir, project, inDrafts)
      : await textFileAt(contextDir, project, `/${rest}`)
    if (target) return readWithComments(target)
  }
  return readFile(await realInside(contextDir, ...diskParts(contextDir, relative.split('/'))), 'utf8')
}

/** The place of a draft, checked: it must be one the project has. */
async function draftAt(contextDir: string, project: string, file: string): Promise<{ full: string; relative: string }> {
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!(await draftsOf(projectDir)).includes(file)) throw new Error('That document is not in this project.')
  const full = path.join(draftHome(projectDir), file)
  return { full, relative: path.relative(contextDir, full).split(path.sep).join('/') }
}

/** Write a new draft where the project keeps its drafts. A file of that name is never written over. */
async function putDraft(contextDir: string, project: string, file: string, text: string | Buffer, clash: string): Promise<void> {
  const home = draftHome(resolveInside(contextDir, 'projects', project))
  await mkdir(home, { recursive: true })
  try {
    await writeFile(path.join(home, file), text, { flag: 'wx' })
  } catch {
    throw new Error(clash)
  }
  mateWrote(contextDir, path.relative(contextDir, path.join(home, file)).split(path.sep).join('/'), Buffer.from(text))
}

/** A steering file as text, or null when there is none. A link out of the context is not read through. */
async function steeringText(contextDir: string, project: string | null, name: SteeringName): Promise<string | null> {
  const parts = project === null ? [name] : ['projects', project, name]
  try {
    return await readFile(await realInside(contextDir, ...parts), 'utf8')
  } catch {
    return null
  }
}

/** What steers a project, for each of the two files: its own, else the context's, else nothing. */
async function steeringOf(contextDir: string, project: string): Promise<{ text: Record<SteeringName, string>; state: Record<SteeringName, SteeringState> }> {
  const text = { 'intents.md': '', 'principles.md': '' }
  const state = { 'intents.md': { own: false, context: false }, 'principles.md': { own: false, context: false } }
  // Side by side: a file still in the cloud is fetched first, and fetches wait less together.
  await Promise.all(
    STEERING.map(async (name) => {
      const [own, context] = await Promise.all([steeringText(contextDir, project, name), steeringText(contextDir, null, name)])
      state[name] = { own: own !== null, context: context !== null }
      text[name] = own ?? context ?? ''
    })
  )
  return { text, state }
}

/** Where a steering file is edited, for the window: its text now, or '' when there is none yet. */
export async function readSteeringFile(contextDir: string, scope: 'project' | 'context', project: string | null, name: string): Promise<string> {
  if (!(STEERING as readonly string[]).includes(name)) throw new Error('That is not a file that steers.')
  if (scope === 'project' && !(project !== null && (await listProjects(contextDir)).includes(project))) throw new Error('That project is not in this context.')
  return (await steeringText(contextDir, scope === 'project' ? project : null, name as SteeringName)) ?? ''
}

/**
 * The reader writes a steering file: a project's own, or the context's. `base` is the text the
 * reader began from, and a file that has changed since is not written over. The file is made when
 * there is none. Only the reader reaches this: an agent's change to one is held like any other.
 */
export async function writeSteeringFile(contextDir: string, scope: 'project' | 'context', project: string | null, name: string, base: string, text: string): Promise<void> {
  const now = await readSteeringFile(contextDir, scope, project, name)
  if (now !== base) throw new Error('This file changed since you began. Nothing was saved. Your text is still in the field.')
  const parts = scope === 'project' ? ['projects', project!, name] : [name]
  const target = resolveInside(contextDir, ...parts)
  // A file that is there must really be in the context: a link is not written through.
  if (existsSync(target)) await realInside(contextDir, ...parts)
  const temporary = path.join(path.dirname(target), `.${name}.${randomUUID()}.tmp`)
  await writeFile(temporary, text)
  await rename(temporary, target)
  mateWrote(contextDir, parts.join('/'), Buffer.from(text))
}

/**
 * The panes of a project, each with where it lies. They are in the context; one an older version made is in the
 * project until the clean-up moves it, and one of the same name in the context wins.
 */
async function panesOf(contextDir: string, project: string): Promise<{ name: string; parts: string[] }[]> {
  const found = new Map<string, string[]>()
  for (const base of [['projects', project, 'panes'], ['.mate', 'projects', project, 'panes']]) {
    for (const name of await listMarkdown(path.join(contextDir, ...base))) {
      if (!name.startsWith('.')) found.set(name, [...base, name])
    }
  }
  return [...found].map(([name, parts]) => ({ name, parts })).sort((a, b) => a.name.localeCompare(b.name))
}

const lockFile = (contextDir: string, project: string) => resolveInside(contextDir, '.mate', 'projects', project, 'panes', '.locked')

/**
 * The panes the reader keeps to themselves: an agent's write to one is held for them. One name a line, in the
 * context beside the panes, so a lock goes where the panes go and no file of a project says it.
 */
async function lockedPanes(contextDir: string, project: string): Promise<Set<string>> {
  const text = await readFile(lockFile(contextDir, project), 'utf8').catch(() => '')
  return new Set(text.split('\n').map((line) => line.trim()).filter(Boolean))
}

/**
 * Whether a change an agent made to this path must wait for the reader: the path is a pane the reader locked, in the
 * context or in the project where an older version left it, or it is the list of locks itself.
 */
export async function paneIsLocked(contextDir: string, project: string, relative: string): Promise<boolean> {
  const found = /^(?:\.mate\/)?projects\/([^/]+)\/panes\/([^/]+)$/.exec(relative)
  if (!found || found[1] !== project) return false
  return found[2] === '.locked' || (await lockedPanes(contextDir, project)).has(found[2])
}

/** Lock a pane against agents, or let them write it again. Only the reader's window asks for this. */
export async function lockPane(contextDir: string, project: string, name: string, locked: boolean, draft?: string): Promise<DocumentView> {
  if (!(await panesOf(contextDir, project)).some((each) => each.name === name)) throw new Error('That pane is not in this project.')
  const now = await lockedPanes(contextDir, project)
  if (locked) now.add(name)
  else now.delete(name)
  await keepLocks(contextDir, project, now)
  return readProject(contextDir, project, draft)
}

async function keepLocks(contextDir: string, project: string, now: Set<string>): Promise<void> {
  const file = lockFile(contextDir, project)
  if (now.size === 0) await rm(file, { force: true })
  else {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, `${[...now].sort().join('\n')}\n`)
  }
}

/** A pane's name as typed: `.md` is added, and it must be a name Mate keeps files by. */
function paneName(typed: string): string {
  const name = /\.md$/i.test(String(typed).trim()) ? String(typed).trim() : `${String(typed).trim()}.md`
  if (!NAME.test(name) || BESIDE.test(name)) throw new Error('Name the pane with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  return name
}

const paneFolder = (contextDir: string, project: string) => resolveInside(contextDir, '.mate', 'projects', project, 'panes')

/** Start a pane of the reader's own, with a heading. It is in the context like any pane, and an agent may write it. */
export async function createPane(contextDir: string, project: string, typed: string, draft?: string): Promise<DocumentView> {
  const name = paneName(typed)
  if ((await panesOf(contextDir, project)).some((each) => each.name.toLowerCase() === name.toLowerCase())) throw new Error('A pane of that name is already there.')
  const dir = paneFolder(contextDir, project)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, name), `# ${name.replace(/\.md$/i, '')}\n`, { flag: 'wx' })
  return readProject(contextDir, project, draft)
}

/** Give a pane another name, where it lies. Its lock goes with it. */
export async function renamePane(contextDir: string, project: string, from: string, typed: string, draft?: string): Promise<DocumentView> {
  const here = (await panesOf(contextDir, project)).find((each) => each.name === from)
  if (!here) throw new Error('That pane is not in this project.')
  const name = paneName(typed)
  if (name === from) throw new Error('It has that name already.')
  const taken = (await panesOf(contextDir, project)).some((each) => each.name.toLowerCase() === name.toLowerCase() && each.name !== from)
  if (taken) throw new Error('A pane of that name is already there.')
  const old = await realInside(contextDir, ...here.parts)
  await rename(old, path.join(path.dirname(old), name))
  const locks = await lockedPanes(contextDir, project)
  if (locks.delete(from)) await keepLocks(contextDir, project, locks.add(name))
  return readProject(contextDir, project, draft)
}

/** Take a pane away. The file goes to the system's Trash, by `trash`, and its lock is lifted. */
export async function deletePane(contextDir: string, project: string, name: string, trash: (file: string) => Promise<void>, draft?: string): Promise<DocumentView> {
  const here = (await panesOf(contextDir, project)).find((each) => each.name === name)
  if (!here) throw new Error('That pane is not in this project.')
  await trash(await realInside(contextDir, ...here.parts))
  const locks = await lockedPanes(contextDir, project)
  if (locks.delete(name)) await keepLocks(contextDir, project, locks)
  return readProject(contextDir, project, draft)
}

/**
 * Give a pane the text the reader typed. `base` is the text the reader began from: a pane an agent has written since
 * is not written over. The pane stays where it lies.
 */
export async function writePane(contextDir: string, project: string, name: string, base: string, text: string, draft?: string): Promise<DocumentView> {
  const here = name.startsWith('.') ? undefined : (await panesOf(contextDir, project)).find((each) => each.name === name)
  if (!here) throw new Error('That pane is not in this project.')
  const raw = await readFile(await realInside(contextDir, ...here.parts), 'utf8')
  if (readDocument(raw).text !== base) throw new Error('The pane has changed since you began to edit it. Nothing was saved. Copy what you typed, then edit again.')
  if (!text.trim()) throw new Error('The pane is empty.')
  const next = Buffer.from(retype(raw, text.replace(/\r?\n/g, raw.includes('\r\n') ? '\r\n' : '\n')))
  await replace(contextDir, path.join(contextDir, ...here.parts), here.parts.join('/'), next.toString())
  return readProject(contextDir, project, draft)
}

export async function readProject(contextDir: string, project: string, file?: string): Promise<DocumentView> {
  const projectDir = resolveInside(contextDir, 'projects', project)
  // A project with no draft still opens: its other files are there to be read.
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  const draftDir = draftHome(projectDir)
  const drafts = await draftsOf(projectDir)
  const text = file !== undefined && !drafts.includes(file) ? await textFileAt(contextDir, project, file) : null
  if (file !== undefined && !drafts.includes(file) && !text) throw new Error('That document is not in this project.')
  // With several drafts the reader picks. Opening the first sorted name would be a guess.
  const chosen = file ?? (drafts.length === 1 ? drafts[0] : null)
  // A pane is read like any file that is not reviewed, so it passes the same path check.
  const kept = await panesOf(contextDir, project)
  const locked = await lockedPanes(contextDir, project)
  // Read side by side: a file still in the cloud is fetched first, and fetches wait less together.
  const [document, steered, panes, files, folders, final] = await Promise.all([
    chosen === null
      ? { text: '', comments: [] }
      : (text ? readWithComments(text) : draftTarget(contextDir, project, chosen).then(readWithComments)).then(readDocument),
    steeringOf(contextDir, project),
    Promise.all(
      kept.map(async ({ name, parts }) => ({
        name,
        text: readDocument(await readFile(await realInside(contextDir, ...parts), 'utf8')).text,
        written: (await stat(path.join(contextDir, ...parts))).mtimeMs,
        locked: locked.has(name)
      }))
    ),
    listFiles(projectDir),
    listFolders(projectDir),
    finalOf(draftDir, drafts)
  ])
  const draftsIn = draftDir === projectDir ? '' : 'draft/'
  const [intents, principles] = [steered.text['intents.md'], steered.text['principles.md']]
  return { project, drafts, draftsIn, file: chosen, ...document, intents, principles, steering: steered.state, panes, files, folders, final }
}

/** Read the draft, change it, and put it back whole. */
/** Write a file of the context by a temporary file and a rename, never in place. */
async function replace(contextDir: string, full: string, relative: string, text: string): Promise<void> {
  const temporary = path.join(path.dirname(full), `.${path.basename(full)}.${randomUUID()}.tmp`)
  await writeFile(temporary, text)
  await rename(temporary, full)
  mateWrote(contextDir, relative, Buffer.from(text))
}

export async function editDraft(
  contextDir: string,
  project: string,
  file: string,
  change: (markdown: string) => string
): Promise<DocumentView> {
  const projectDir = resolveInside(contextDir, 'projects', project)
  const text = (await draftsOf(projectDir)).includes(file) ? await draftTarget(contextDir, project, file) : await textFileAt(contextDir, project, file)
  if (!text) throw new Error('That document is not in this project.')
  const combined = await readWithComments(text)
  const next = change(combined)
  const name = path.basename(text.full)
  // A draft keeps the comments the reader shared and sends the rest to the context. A text file keeps none.
  const before = separate(combined, name, text.draft)
  const after = separate(next, name, text.draft)
  // A comment changes only the file beside it. A text file is written when what it says changed.
  const changed = text.draft ? after.body !== before.body : readDocument(next).text !== readDocument(combined).text
  if (changed) await replace(contextDir, text.full, text.relative, after.body)
  // An older version's file beside a text file is left for the cleanup the reader is offered. While it is there,
  // a side file in the context, even an empty one, says the comments are read from there.
  const shadows = text.legacy !== undefined && existsSync(text.legacy)
  if (after.count > 0 || shadows) {
    await mkdir(path.dirname(text.side), { recursive: true })
    await replace(contextDir, text.side, text.sideRelative, after.side)
  } else if (existsSync(text.side)) {
    await rm(text.side)
    mateWrote(contextDir, text.sideRelative, null)
  }
  return readProject(contextDir, project, file)
}

/**
 * Give a file made from a Word file the comments of that file. `made` is the new file from the project
 * folder, `text` what was taken out of the Word file, and `found` places each comment in it. They go to
 * the context, as private comments do, wherever the file is: one made in a dropbox is not reviewed yet.
 */
export async function importComments(contextDir: string, project: string, made: string, text: string, found: WordComment[]): Promise<void> {
  const full = await realInside(contextDir, 'projects', project, ...made.split('/'))
  const where = commentsOf(contextDir, project, made)
  // Comments an earlier file of this name left behind are kept.
  const combined = combine(await readFile(full, 'utf8'), await readFile(where.side, 'utf8').catch(() => ''))
  // Under the lines that say where it came from.
  const start = readDocument(combined).text.indexOf(text.trim())
  const marked = found.reduce((out, each) => importComment(out, { ...each, from: each.from === null || start < 0 ? null : start + each.from }), combined)
  await mkdir(path.dirname(where.side), { recursive: true })
  await replace(contextDir, where.side, where.sideRelative, separate(marked, path.basename(full), true).side)
}

export function addComment(
  contextDir: string,
  project: string,
  file: string,
  anchor: string,
  text: string,
  author: string,
  from?: number,
  suggestion?: string
): Promise<DocumentView> {
  return editDraft(contextDir, project, file, (markdown) =>
    insertComment(markdown, anchor, text, author, from, suggestion)
  )
}

/**
 * Give a draft the text the reader typed. `base` is the text the reader began from: when the file
 * holds another text by now, someone else has written it, and nothing is saved over that.
 */
export function writeDraft(contextDir: string, project: string, file: string, base: string, text: string): Promise<DocumentView> {
  return editDraft(contextDir, project, file, (markdown) => {
    if (readDocument(markdown).text !== base) {
      throw new Error('The file has changed since you began to edit it. Nothing was saved. Copy what you typed, then open the document again.')
    }
    return retype(markdown, text)
  })
}

/**
 * Make a folder in a project. `where` is its path from the project folder, and only its last name is
 * new: the folders before it are there already. The folders a project keeps for itself are not made
 * here, but a folder inside draft/ is, since drafts may lie in folders.
 */
export async function makeFolder(contextDir: string, project: string, where: string): Promise<DocumentView> {
  const parts = String(where).split('/').map((part) => part.trim()).filter(Boolean)
  if (parts.length === 0 || !parts.every((part) => NAME.test(part))) {
    throw new Error('Name the folder with letters and numbers. Spaces, dots, dashes and underscores may follow. A path goes from the project, with a slash between folders.')
  }
  if (KEPT.has(parts[0]) && !(parts[0] === 'draft' && parts.length > 1)) {
    throw new Error(`A project keeps ${parts[0]}/ for itself. Name the folder otherwise.`)
  }
  const parent = await realInside(contextDir, 'projects', project, ...parts.slice(0, -1)).catch(() => {
    throw new Error('The folder to put it in is not in this project.')
  })
  if (!(await stat(parent)).isDirectory()) throw new Error('The folder to put it in is not in this project.')
  try {
    await mkdir(path.join(parent, parts[parts.length - 1]))
  } catch {
    throw new Error('A file or folder of that name is already there.')
  }
  return readProject(contextDir, project)
}

/**
 * Write the text taken out of a file as a new draft of the project, with where it came from at the top.
 * A draft of that name is never written over. `from` is how the file is told of: a path of the project, or its name.
 */
export async function draftFromSource(contextDir: string, project: string, name: string, text: string, from: string): Promise<DocumentView> {
  const stem = String(name).replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]+/gu, '-').replace(/^[^\p{L}\p{N}]+/u, '').trim().slice(0, 80) || 'extract'
  const file = `${stem}.md`
  const body = `---\nsource: ${String(from).replace(/[\r\n]+/g, ' ')}\nextracted: ${new Date().toISOString().slice(0, 10)}\n---\n\n${text.trim()}\n`
  await putDraft(contextDir, project, file, body, 'A document of that name is already in this project.')
  return readProject(contextDir, project, file)
}

/**
 * Write the text taken out of a file of the project next to it, as a markdown file of the same name, with where it came
 * from at the top. The file stays where it is. One of that name is never written over. `relative` is the file's path from
 * the project folder. Gives the new file's path from the project.
 */
export async function extractBeside(contextDir: string, project: string, relative: string, text: string): Promise<string> {
  const parts = String(relative).split('/')
  const name = parts.pop() ?? ''
  if (parts.some((part) => part === '' || part.startsWith('.')) || name === '' || name.startsWith('.')) throw new Error('That is not a file of this project.')
  const folder = await realInside(contextDir, 'projects', project, ...parts)
  const made = `${name.replace(/\.[^.]+$/, '') || 'extract'}.md`
  const body = `---\nsource: ${name.replace(/[\r\n]+/g, ' ')}\nextracted: ${new Date().toISOString().slice(0, 10)}\n---\n\n${text.trim()}\n`
  try {
    await writeFile(path.join(folder, made), body, { flag: 'wx' })
  } catch {
    throw new Error(`${made} is already beside it.`)
  }
  mateWrote(contextDir, path.relative(contextDir, path.join(folder, made)).split(path.sep).join('/'), Buffer.from(body))
  return [...parts, made].join('/')
}

/** Start a new draft in a project: a file with its title and nothing else. An existing file is never written over. */
/** The templates of a context: the markdown files in its `templates/` folder. A new draft can start as one. */
export async function listTemplates(contextDir: string): Promise<string[]> {
  return (await listMarkdown(path.join(contextDir, 'templates'))).filter((name) => !name.startsWith('.'))
}

/** A new draft as a template has it, with {{title}} and {{date}} filled in. Only a template the context has. */
async function fromTemplate(contextDir: string, template: string, title: string): Promise<string> {
  if (!(await listTemplates(contextDir)).includes(template)) throw new Error('That template is not in this context.')
  const text = await readFile(await realInside(contextDir, 'templates', template), 'utf8')
  return text.replaceAll('{{title}}', title).replaceAll('{{date}}', today())
}

export async function createDraft(contextDir: string, project: string, name: string, folder = '', template = ''): Promise<DocumentView> {
  const title = String(name).trim().replace(/\.md$/i, '')
  if (!NAME.test(title)) throw new Error('Name the document with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  // In a folder that is there already, inside the place the project keeps its drafts.
  const inside = String(folder).split('/').filter(Boolean)
  if (inside.length > 0) {
    if (!inside.every((part) => NAME.test(part))) throw new Error('That is not a folder of the drafts.')
    const dir = await realInside(contextDir, path.relative(contextDir, draftHome(projectDir)), ...inside).catch(() => null)
    if (!dir || !(await stat(dir)).isDirectory()) throw new Error('That folder is not in the drafts of this project.')
  }
  const file = [...inside, `${title}.md`].join('/')
  const text = template ? await fromTemplate(contextDir, template, title) : `# ${title}\n`
  await putDraft(contextDir, project, file, text, 'A document of that name is already there.')
  return readProject(contextDir, project, file)
}

/**
 * Start a file in any folder of a project, such as notes or material. `folder` is from the project folder,
 * empty for the project itself. A name with no known ending is a markdown file. It opens as any text file
 * does, for review. An existing file is never written over. The intake, the panes and the scripts keep
 * their own files, and so does the project's steering, so none is made here.
 */
export async function createFile(contextDir: string, project: string, name: string, folder = ''): Promise<DocumentView> {
  const given = String(name).trim()
  const file = /\.(md|txt|json|xml|ya?ml|toml|log)$/i.test(given) ? given : `${given}.md`
  const inside = String(folder).split('/').filter(Boolean)
  if (!NAME.test(file) || BESIDE.test(file)) throw new Error('Name the file with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  if (!inside.every((part) => NAME.test(part)) || ['dropbox', 'panes', 'scripts'].includes(inside[0])) throw new Error('A file cannot be started in that folder.')
  if (inside.length === 0 && ['intents.md', 'principles.md'].includes(file)) throw new Error('A project keeps that file for itself.')
  const dir = await realInside(contextDir, 'projects', project, ...inside).catch(() => null)
  if (!dir || !(await stat(dir)).isDirectory()) throw new Error('That folder is not in this project.')
  const text = /\.md$/i.test(file) ? `# ${file.replace(/\.md$/i, '')}\n` : ''
  try {
    await writeFile(path.join(dir, file), text, { flag: 'wx' })
  } catch {
    throw new Error('A file of that name is already there.')
  }
  const where = [...inside, file].join('/')
  mateWrote(contextDir, `projects/${project}/${where}`, Buffer.from(text))
  return readProject(contextDir, project, `/${where}`)
}

/**
 * Move a file or a folder of a project into another folder of the same project. `from` and `to` are
 * paths from the project folder, and `to` is a folder that is there already: empty for the project's
 * own. The comments beside a file and its note go with it. It is the reader's act, so nothing asks the
 * agent, and `still` in the handler has checked that none works here. Nothing moves into or out of the
 * folders a project keeps for itself (panes and scripts), or the two files that steer it, and nothing
 * leaves the project, so the shelf is only ever reached by publishing.
 */
export async function moveEntry(contextDir: string, project: string, from: string, to: string): Promise<{ from: string; to: string; folder: boolean }> {
  const source = String(from).split('/')
  const target = String(to).split('/').filter(Boolean)
  const bad = (parts: string[]) => parts.length === 0 || parts.some((part) => part === '' || part.startsWith('.') || part === 'node_modules')
  if (bad(source) || (target.length > 0 && bad(target))) throw new Error('That cannot be moved there.')
  const name = source[source.length - 1]
  if (source.length === 1 && (KEPT.has(name) || name === 'intents.md' || name === 'principles.md')) {
    throw new Error(`${name} stays where it is: a project keeps it for itself.`)
  }
  if (source[0] === 'panes' || source[0] === 'scripts' || target[0] === 'panes' || target[0] === 'scripts') {
    throw new Error('Nothing moves into or out of panes/ or scripts/: a pane is shown and a script is run from there.')
  }
  if (BESIDE.test(name)) throw new Error('Move the file the comments or the note belong to. They go with it.')

  const dir = await realInside(contextDir, 'projects', project)
  const real = (parts: string[]) => path.join(dir, ...parts)
  const info = await lstat(real(source)).catch(() => null)
  if (!info || !(info.isFile() || info.isDirectory())) throw new Error('That is not in this project.')
  const into = await realInside(contextDir, 'projects', project, ...target).catch(() => null)
  if (!into || !(await stat(into)).isDirectory()) throw new Error('That folder is not in this project.')
  if (info.isDirectory() && (within(real(source), into))) throw new Error('A folder cannot be moved into itself.')
  if (target.join('/') === source.slice(0, -1).join('/')) throw new Error('It is in that folder already.')

  // A file takes what is kept beside it. None of it may meet a file already there.
  const names = info.isFile() ? [name, `${name}.comments.md`, `${name}.notes.md`] : [name]
  const there = names.filter((each) => existsSync(path.join(real(source.slice(0, -1)), each)))
  if (there.some((each) => existsSync(path.join(into, each)))) throw new Error('A file or folder of that name is already there.')
  for (const each of there) await rename(path.join(real(source.slice(0, -1)), each), path.join(into, each))

  // What the context keeps about a file, or about every file in a folder, goes with it: it is named by the path in the project.
  const privateAt = (parts: string[]) => path.join(contextDir, '.mate', 'projects', project, ...parts)
  for (const [from, to] of info.isFile()
    ? ['.comments.md', '.notes.md'].map((suffix) => [`${privateAt(source)}${suffix}`, `${privateAt([...target, name])}${suffix}`])
    : [[privateAt(source), privateAt([...target, name])]]) {
    if (!existsSync(from)) continue
    await mkdir(path.dirname(to), { recursive: true })
    await rename(from, to).catch(() => {})
  }

  // What was read of the file stays with it, so nothing is read again. A twin is the text of a PDF or a Word file.
  const old = `projects/${project}/${source.join('/')}`
  const now = `projects/${project}/${[...target, name].join('/')}`
  const kept = path.join(contextDir, '.indexes', 'text', info.isFile() ? `${old}.txt` : old)
  if (existsSync(kept)) {
    const moved = path.join(contextDir, '.indexes', 'text', info.isFile() ? `${now}.txt` : now)
    await mkdir(path.dirname(moved), { recursive: true })
    await rename(kept, moved).catch(() => {})
  }
  if (info.isDirectory()) {
    await moveIcons(contextDir, project, source.join('/'), [...target, name].join('/'))
    await movePins(contextDir, project, source.join('/'), [...target, name].join('/'))
  }
  return { from: old, to: now, folder: info.isDirectory() }
}

/** Where a project's folder icons are kept: in the context's private folder, never in the project. */
const iconFile = (contextDir: string, project: string) => path.join(contextDir, '.mate', 'projects', project, 'icons.json')

/** The icons of a project's folders, each for a path from the project. Only what is an icon is given back. */
export async function readIcons(contextDir: string, project: string): Promise<Record<string, string>> {
  try {
    return iconsIn(JSON.parse(await readFile(iconFile(contextDir, String(project)), 'utf8')))
  } catch {
    return {}
  }
}

/** What the context keeps about a project, in its private folder: written as JSON, or the file taken away when nothing is left. */
async function writeKept(contextDir: string, full: string, value: unknown): Promise<void> {
  const relative = path.relative(contextDir, full).split(path.sep).join('/')
  if (value === null) {
    await rm(full, { force: true })
    mateWrote(contextDir, relative, null)
    return
  }
  await mkdir(path.dirname(full), { recursive: true })
  await replace(contextDir, full, relative, `${JSON.stringify(value, null, 2)}\n`)
}

/** Mark a folder of the project with an icon, or with `null` take the mark off. Only a folder that is there, and an icon that is one. */
export async function setIcon(contextDir: string, project: string, folder: string, value: string | null): Promise<Record<string, string>> {
  const parts = String(folder).split('/')
  if (parts.some((part) => part === '' || part.startsWith('.') || part === 'node_modules')) throw new Error('That is not a folder of this project.')
  const there = await realInside(contextDir, 'projects', project, ...parts).then((full) => stat(full)).catch(() => null)
  if (!there?.isDirectory()) throw new Error('That is not a folder of this project.')
  const icon = value === null ? null : iconOf(value)
  if (value !== null && !icon) throw new Error('An icon is one of the pictures in the list, or one emoji.')
  const icons = await readIcons(contextDir, project)
  if (icon) icons[parts.join('/')] = icon
  else delete icons[parts.join('/')]
  await writeKept(contextDir, iconFile(contextDir, project), Object.keys(icons).length === 0 ? null : icons)
  return icons
}

/** A folder moved: the icons of it and of the folders in it follow. */
async function moveIcons(contextDir: string, project: string, from: string, to: string): Promise<void> {
  const icons = await readIcons(contextDir, project)
  const moved = Object.entries(icons).filter(([folder]) => folder === from || folder.startsWith(`${from}/`))
  if (moved.length === 0) return
  for (const [folder, icon] of moved) {
    delete icons[folder]
    icons[`${to}${folder.slice(from.length)}`] = icon
  }
  await writeKept(contextDir, iconFile(contextDir, project), icons)
}

const pinFile = (contextDir: string, project: string) => path.join(contextDir, '.mate', 'projects', project, 'pins.json')
const PINS_MOST = 30

/** The folders of a project the reader pinned to the top of its files, each by its path from the project. */
export async function readPins(contextDir: string, project: string): Promise<string[]> {
  try {
    const found: unknown = JSON.parse(await readFile(pinFile(contextDir, String(project)), 'utf8'))
    if (!Array.isArray(found)) return []
    const folder = (each: unknown): each is string => typeof each === 'string' && each !== '' && !each.split('/').some((part) => part === '' || part === '..' || part.startsWith('.'))
    return found.filter(folder).slice(0, PINS_MOST)
  } catch {
    return []
  }
}

/** Pin a folder, or take its pin off. Only a folder that is there is pinned; a pin on one that has gone can always be taken off. */
export async function setPin(contextDir: string, project: string, folder: string, pinned: boolean): Promise<string[]> {
  const parts = String(folder).split('/')
  const key = parts.join('/')
  const pins = (await readPins(contextDir, project)).filter((each) => each !== key)
  if (pinned) {
    if (parts.some((part) => part === '' || part.startsWith('.') || part === 'node_modules')) throw new Error('That is not a folder of this project.')
    const there = await realInside(contextDir, 'projects', project, ...parts).then((full) => stat(full)).catch(() => null)
    if (!there?.isDirectory()) throw new Error('That is not a folder of this project.')
    if (pins.length >= PINS_MOST) throw new Error(`Pin at most ${PINS_MOST} folders. Take one off first.`)
    pins.push(key)
  }
  await writeKept(contextDir, pinFile(contextDir, project), pins.length === 0 ? null : pins)
  return pins
}

/** A folder moved: its pin, and the pins of folders in it, follow. */
async function movePins(contextDir: string, project: string, from: string, to: string): Promise<void> {
  const pins = await readPins(contextDir, project)
  if (!pins.some((each) => each === from || each.startsWith(`${from}/`))) return
  await writeKept(contextDir, pinFile(contextDir, project), pins.map((each) => (each === from || each.startsWith(`${from}/`) ? `${to}${each.slice(from.length)}` : each)))
}

/** What a file is called after a rename: the name typed, with the file's own extension when the typed one has none. */
export function renamedTo(from: string, typed: string): string {
  const name = String(from).split('/').pop() ?? ''
  const given = String(typed).trim()
  return /\.[A-Za-z0-9]{1,8}$/.test(given) ? given : `${given}${/\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0] ?? ''}`
}

/**
 * Give a file of a project another name, in the folder it is in. What is kept for it goes with it: its
 * comments, its note, what was read of it. The reader's act, like a move, so nothing asks the agent, and
 * `still` in the handler has checked that none works here. A folder is not renamed here, and nothing the
 * project keeps for itself.
 */
export async function renameEntry(contextDir: string, project: string, from: string, typed: string): Promise<{ from: string; to: string }> {
  const source = String(from).split('/')
  const name = source.pop() ?? ''
  const next = renamedTo(from, typed)
  if (source.concat(name).some((part) => part === '' || part.startsWith('.') || part === 'node_modules')) throw new Error('That cannot be renamed.')
  if (source.length === 0 && (KEPT.has(name) || name === 'intents.md' || name === 'principles.md')) throw new Error(`${name} keeps its name: a project keeps it for itself.`)
  if (source[0] === 'panes' || source[0] === 'scripts' || BESIDE.test(name)) throw new Error('A pane, a script, the comments and a note keep their names. Rename the file they belong to.')
  if (!NAME.test(next) || next.startsWith('.') || BESIDE.test(next)) throw new Error('Name the file with letters and numbers. Spaces, dots, dashes and underscores may follow.')
  if (next === name) throw new Error('It has that name already.')
  if (source.length === 0 && ['intents.md', 'principles.md'].includes(next)) throw new Error('A project keeps that name for itself.')

  const dir = await realInside(contextDir, 'projects', project, ...source)
  const info = await lstat(path.join(dir, name)).catch(() => null)
  if (!info || !info.isFile()) throw new Error('That is not a file of this project.')
  const sets = [name, `${name}.comments.md`, `${name}.notes.md`].map((each) => [each, each.replace(name, next)])
  if (existsSync(path.join(dir, next))) throw new Error('A file of that name is already there.')
  for (const [was, now] of sets) if (existsSync(path.join(dir, was))) await rename(path.join(dir, was), path.join(dir, now))

  const privateAt = (file: string) => path.join(contextDir, '.mate', 'projects', project, ...source, file)
  for (const [was, now] of sets.slice(1)) if (existsSync(privateAt(was))) await rename(privateAt(was), privateAt(now)).catch(() => {})

  const old = `projects/${project}/${[...source, name].join('/')}`
  const now = `projects/${project}/${[...source, next].join('/')}`
  const kept = path.join(contextDir, '.indexes', 'text', `${old}.txt`)
  if (existsSync(kept)) await rename(kept, path.join(contextDir, '.indexes', 'text', `${now}.txt`)).catch(() => {})
  return { from: old, to: now }
}

/**
 * Make the links in these documents of the context mean the file at its new path. `before` is every path of the
 * context before the file moved. A document of the shelf is written as the shelf is, with what it was kept as
 * history; any other is written by a temporary file and a rename. Gives how many were changed.
 */
export async function relinkDocuments(contextDir: string, documents: string[], before: string[], oldPath: string, newPath: string): Promise<number> {
  const after = before.map((each) => (each === oldPath ? newPath : each))
  let changed = 0
  for (const document of documents) {
    if (!document.toLowerCase().endsWith('.md')) continue
    const full = await realInside(contextDir, ...document.split('/')).catch(() => null)
    if (!full) continue
    const raw = await readFile(full, 'utf8')
    const project = /^projects\/([^/]+)\//.exec(document)?.[1] ?? null
    const next = relink(raw, project, before, after, oldPath, newPath)
    if (next === raw) continue
    if (document.startsWith('shelf/')) await putOnShelf(contextDir, document.slice('shelf/'.length), Buffer.from(next))
    else await replace(contextDir, full, document, next)
    changed += 1
  }
  return changed
}

// ponytail: a passage and a note are text for a person to read. Past this it is a file, to be brought in as a source.
const MAX_REQUEST = 20_000

/**
 * A request to another project of the context: the reader's note and the passage they selected, as one
 * file in that project's dropbox. Nothing else in the other project changes, a file there is never
 * written over, and the other project deals with it by the exits of a dropbox. The sender keeps a line
 * in the note beside the file it came from. `file` is the path of that file from the sender's folder,
 * or empty when it can have no note. Only the reader's window asks for this, after the system has asked
 * them, and the handler has seen that no agent works in the context.
 */
export async function sendToProject(
  contextDir: string,
  project: string,
  file: string,
  target: string,
  passage: string,
  note: string
): Promise<string> {
  const projects = await listProjects(contextDir)
  if (!projects.includes(project) || !projects.includes(target)) throw new Error('That project is not in this context.')
  if (target === project) throw new Error('Send it to another project. This is the one it is from.')
  const quoted = String(passage).trim()
  const words = String(note).trim()
  if (!quoted) throw new Error('Select the passage to send.')
  if (quoted.length > MAX_REQUEST || words.length > MAX_REQUEST) throw new Error('That is too long to send as a request. Bring it in as a source instead.')

  const now = new Date()
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
  const sent = now.toISOString().slice(0, 10)
  const from = file ? `${project}/${file}` : project
  const body = [
    '---',
    `from: ${from.replace(/\n/g, ' ')}`,
    `sent: ${now.toISOString()}`,
    '---',
    `# Request from ${project}`,
    '',
    words,
    '',
    ...quoted.split('\n').map((line) => `> ${line}`.trimEnd()),
    '',
    `From ${file ? `\`${file}\` in ` : ''}${project}, ${sent}.`,
    ''
  ].join('\n')

  const dropbox = path.join(await realInside(contextDir, 'projects', target), 'dropbox')
  await mkdir(dropbox, { recursive: true })
  const into = await realInside(contextDir, 'projects', target, 'dropbox')
  const base = `from-${project.replace(/\s+/g, '-')}-${stamp}`
  for (let tries = 0; ; tries += 1) {
    const name = `${base}${tries ? `-${tries + 1}` : ''}.md`
    try {
      await writeFile(path.join(into, name), body, { flag: 'wx' })
      const relative = `projects/${target}/dropbox/${name}`
      mateWrote(contextDir, relative, Buffer.from(body))
      // The sender remembers it, beside the file. A file that can have no note, or a note that cannot be written, does not undo the sending.
      if (file) {
        const kept = await readNote(contextDir, project, file).catch(() => null)
        if (kept !== null) {
          const line = `Sent to ${target} on ${sent}${words ? `: ${words.replace(/\s+/g, ' ').slice(0, 100)}` : ''}\n`
          await writeNote(contextDir, project, file, kept, kept && !kept.endsWith('\n') ? `${kept}\n${line}` : kept + line).catch(() => {})
        }
      }
      return relative
    } catch (failed) {
      if ((failed as NodeJS.ErrnoException).code !== 'EEXIST' || tries > 20) throw failed
    }
  }
}

/** The picture types an agent is shown. Anything else is not sent to one. */
export const PICTURE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
}

/** Read a local image for the markdown renderer. The path must stay in the context and the payload is bounded. */
export async function readPicture(contextDir: string, relative: string): Promise<{ mimeType: string; data: string }> {
  const raw = String(relative)
  if (raw.includes('\\')) throw new Error('That is not a picture of this context.')
  const parts = raw.split('/')
  if (parts.some((part) => part === '' || part === '.' || part === '..' || part.startsWith('.'))) throw new Error('That is not a picture of this context.')
  const mimeType = PICTURE_TYPES[path.extname(parts.at(-1) ?? '').toLowerCase()]
  if (!mimeType) throw new Error('Mate draws PNG, JPEG, GIF or WebP pictures.')
  const full = await realInside(contextDir, ...parts)
  const info = await stat(full)
  if (!info.isFile()) throw new Error('That is not a picture of this context.')
  if (info.size > 10 * 1024 * 1024) throw new Error('That picture is larger than 10 MB.')
  return { mimeType, data: (await readFile(full)).toString('base64') }
}

/** Text and PDF files the reader may add to a project. Only these are copied in by the file dialog. */
export const FILE_TYPES: Record<string, string> = {
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf'
}
const PICTURE_LIMIT = 10 * 1024 * 1024
const FILE_LIMIT = 20 * 1024 * 1024

/**
 * Writes bytes into a project's dropbox under a plain name, so an agent can read them from inside the context.
 * A file of that name is never written over: a number is added. Returns the file's place in the context.
 */
export async function intoDropbox(contextDir: string, project: string, name: string, body: Buffer): Promise<string> {
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  await mkdir(path.join(projectDir, 'dropbox'), { recursive: true })
  const into = await realInside(contextDir, 'projects', project, 'dropbox')
  const stem = path.basename(name, path.extname(name))
  const ext = path.extname(name)
  for (let tries = 0; ; tries += 1) {
    const file = `${stem}${tries ? `-${tries + 1}` : ''}${ext}`
    const relative = `projects/${project}/dropbox/${file}`
    try {
      await writeFile(path.join(into, file), body, { flag: 'wx' })
      mateWrote(contextDir, relative, body)
      return relative
    } catch (failed) {
      if ((failed as NodeJS.ErrnoException).code !== 'EEXIST' || tries > 20) throw failed
    }
  }
}

/** A file the reader chose in the dialog: its plain name, and its bytes, when it is one of `types` and not too large. */
async function fromDisk(source: string, types: Record<string, string>, limit: number, refuse: string): Promise<{ name: string; body: Buffer }> {
  const name = path.basename(String(source)).replace(/^\.+/, '')
  if (!path.isAbsolute(String(source)) || !types[path.extname(name).toLowerCase()]) throw new Error(refuse)
  const info = await stat(source).catch(() => null)
  if (!info?.isFile()) throw new Error('That is not a file on this computer.')
  if (info.size > limit) throw new Error(`That file is larger than ${limit / 1024 / 1024} MB.`)
  return { name, body: await readFile(source) }
}

/**
 * A picture the reader chose in the dialog is copied into the project's dropbox, so an agent can look at it
 * from inside the context. The original stays where it lies.
 */
export async function copyPicture(contextDir: string, project: string, source: string): Promise<string> {
  const { name, body } = await fromDisk(source, PICTURE_TYPES, PICTURE_LIMIT, 'Mate shows an agent a PNG, JPEG, GIF or WebP picture.')
  return intoDropbox(contextDir, project, name, body)
}

/** A text or PDF file the reader chose in the dialog, copied into the project's dropbox. The original stays where it lies. */
export async function copyFile(contextDir: string, project: string, source: string): Promise<string> {
  const { name, body } = await fromDisk(source, FILE_TYPES, FILE_LIMIT, 'Mate adds a Markdown, text, CSV or PDF file.')
  return intoDropbox(contextDir, project, name, body)
}

/**
 * Tick a task box in a pane, or clear it. `at` is where the box is in the text the reader was
 * shown, and `base` is that text: a pane an agent has written since is not changed. The one
 * character is all that changes in the file.
 */
export async function tickPane(contextDir: string, project: string, name: string, base: string, at: number, draft?: string): Promise<DocumentView> {
  const here = name.startsWith('.') ? undefined : (await panesOf(contextDir, project)).find((each) => each.name === name)
  if (!here) throw new Error('That pane is not in this project.')
  const dir = path.dirname(path.join(contextDir, ...here.parts))
  const raw = await readFile(await realInside(contextDir, ...here.parts), 'utf8')
  const text = readDocument(raw).text
  if (text !== base) throw new Error('The pane has changed since it was shown. Nothing was ticked.')
  // A box is `[ ]` or `[x]` at the start of a list item, and nothing else is.
  const box = text.slice(at, at + 3)
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at)
  if (!Number.isInteger(at) || !/^\[[ xX]\]$/.test(box) || !/^[\s>]*(?:[-*+]|\d+[.)])\s+$/.test(line)) throw new Error('That is not a task box.')
  const next = Buffer.from(retype(raw, text.slice(0, at + 1) + (box[1] === ' ' ? 'x' : ' ') + text.slice(at + 2)))
  const temporary = path.join(dir, `.${name}.${randomUUID()}.tmp`)
  await writeFile(temporary, next)
  await rename(temporary, path.join(dir, name))
  mateWrote(contextDir, here.parts.join('/'), next)
  return readProject(contextDir, project, draft)
}

/**
 * Give a project's intents or principles the text the reader typed. They are the only files that
 * steer an agent, so only the reader's window asks for this and no agent has a way to. `base` is the
 * text the reader began from: a file that holds another text by now is not written over.
 */
export async function writeSteering(contextDir: string, project: string, name: string, base: string, text: string, draft?: string): Promise<DocumentView> {
  if (name !== 'intents' && name !== 'principles') throw new Error('Only the intents and the principles are written here.')
  const full = resolveInside(contextDir, 'projects', project, `${name}.md`)
  if ((await readFile(full, 'utf8').catch(() => null)) !== base) {
    throw new Error('The file has changed since you began to edit it. Nothing was saved. Copy what you typed, then edit again.')
  }
  // A text area gives LF. The file keeps the line endings it had.
  const eol = base.includes('\r\n') ? '\r\n' : '\n'
  await replace(contextDir, full, `projects/${project}/${name}.md`, text.replace(/\r?\n/g, eol))
  return readProject(contextDir, project, draft)
}

/** The documents of the shelf, by their path from the shelf folder. What is true now, for every project. */
export async function listShelf(contextDir: string): Promise<string[]> {
  const shelf = path.join(contextDir, 'shelf')
  if (!existsSync(shelf)) return []
  return (await listFiles(shelf)).filter((each) => each.toLowerCase().endsWith('.md') || isTwinned(each))
}

/**
 * The files of the context that are neither on the shelf nor in a project: its dropbox, and whatever
 * else lies in it. Hidden names are left out, and a link is not followed.
 */
export async function listContextFiles(contextDir: string): Promise<string[]> {
  return (await listFiles(contextDir)).filter((each) => !each.startsWith('projects/') && !each.startsWith('shelf/'))
}

/** Where a name puts a document on the shelf, from the context folder. It throws on a name that is not one. */
export const shelfPath = (name: string) => ['shelf', ...shelfName(name)].join('/')

/** A name on the shelf, as its parts. Folders may be named. Nothing hidden, and nothing that climbs out. */
function shelfName(name: string): string[] {
  const parts = String(name).trim().replace(/\.md$/i, '').split('/')
  if (parts.some((part) => !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,80}$/u.test(part))) {
    throw new Error('Name the shelf document with letters and numbers. Spaces, dots, dashes and underscores may follow, and a folder before a slash.')
  }
  parts[parts.length - 1] += '.md'
  return parts
}

/**
 * Publish a draft: its text becomes the named document on the shelf, which every project reads as
 * what is true now. Only the reader does this. Saving a draft never does, and no agent can.
 *
 * The comments are not published: the shelf gets the text the page shows. The draft is not changed,
 * and is a proposal again. A document that was on the shelf under that name is kept beside it, in
 * `shelf/.history/`, as what was true before. It is hidden there, so nothing reads it as current.
 */
export async function publish(contextDir: string, project: string, file: string, name: string): Promise<{ path: string; replaced: boolean }> {
  const raw = await readFile((await draftAt(contextDir, project, file)).full, 'utf8')
  return putOnShelf(contextDir, name, Buffer.from(readDocument(raw).text.replace(/\n/g, raw.includes('\r\n') ? '\r\n' : '\n')))
}

/** The text as a named document of the shelf. What was there is kept as history. Only the reader's act reaches this. */
export async function putOnShelf(contextDir: string, name: string, text: Buffer): Promise<{ path: string; replaced: boolean }> {
  const parts = shelfName(name)
  const relative = ['shelf', ...parts].join('/')

  // The folder the document goes into is made, and must really be inside the context: a link is not written through.
  await mkdir(resolveInside(contextDir, 'shelf', ...parts.slice(0, -1)), { recursive: true })
  const dir = await realInside(contextDir, 'shelf', ...parts.slice(0, -1))
  const target = path.join(dir, parts[parts.length - 1])
  const there = await lstat(target).catch(() => null)
  if (there && !there.isFile()) throw new Error('That name on the shelf is not a document. Nothing was published.')

  if (there) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const kept = ['shelf', '.history', parts.join('__'), `${stamp}.md`]
    await mkdir(resolveInside(contextDir, ...kept.slice(0, -1)), { recursive: true })
    const before = await readFile(target)
    await writeFile(path.join(await realInside(contextDir, ...kept.slice(0, -1)), kept[kept.length - 1]), before, { flag: 'wx' })
    mateWrote(contextDir, kept.join('/'), before)
  }
  const temporary = path.join(dir, `.${parts[parts.length - 1]}.${randomUUID()}.tmp`)
  await writeFile(temporary, text)
  await rename(temporary, target)
  mateWrote(contextDir, relative, text)
  return { path: relative, replaced: there !== null }
}

/** The kinds of file whose text can be the shelf's: written text, and what Mate reads as text. In the order one is preferred. */
const SHELVABLE = ['md', 'markdown', 'docx', 'doc', 'odt', 'rtf', 'pdf', 'txt']

/** A part of a name made fit for the shelf: letters, numbers, spaces, dots, dashes and underscores, at most 80. */
function shelfSafe(part: string): string {
  return part
    .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .slice(0, 80)
    .trim()
}

/**
 * The files under a folder of the project that can go to the shelf, each with the name it would take: the folder
 * itself, then the path inside it, without the ending. A file may be a draft or material: the reader chose the folder.
 * A name the shelf would refuse is made fit. When a document is there in two forms, such as a Word file and its PDF,
 * the better form is taken. `skipped` are the files left out. Nothing is written.
 */
export async function folderToShelf(contextDir: string, project: string, folder: string): Promise<{ files: { file: string; name: string }[]; skipped: string[] }> {
  const prefix = String(folder).replace(/^\/+|\/+$/g, '')
  if (!prefix || prefix.split('/').some((part) => part === '..' || part.startsWith('.'))) throw new Error('Choose a folder of the project.')
  const projectDir = resolveInside(contextDir, 'projects', project)
  const parent = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/') + 1) : ''
  const chosen = new Map<string, { file: string; rank: number }>()
  const skipped: string[] = []
  for (const file of await listFiles(projectDir)) {
    const here = file.split('/')
    if (!file.startsWith(`${prefix}/`) || BESIDE.test(file) || here.some((part) => part.startsWith('_'))) continue
    const ending = /\.([^./]+)$/.exec(file)?.[1].toLowerCase() ?? ''
    if (!SHELVABLE.includes(ending)) continue
    const stem = file.replace(/\.[^./]+$/, '')
    const rank = SHELVABLE.indexOf(ending)
    const had = chosen.get(stem)
    if (!had || rank < had.rank) chosen.set(stem, { file, rank })
  }
  const taken = new Set<string>()
  const files: { file: string; name: string }[] = []
  for (const [stem, { file }] of [...chosen].sort(([a], [b]) => a.localeCompare(b))) {
    const parts = stem.slice(parent.length).split('/').map(shelfSafe)
    if (parts.some((part) => part === '')) {
      skipped.push(file)
      continue
    }
    // Two files that come to one name: the second is numbered, and neither is lost.
    let name = parts.join('/')
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${parts.join('/')} ${n}`
    taken.add(name.toLowerCase())
    files.push({ file, name })
  }
  return { files, skipped }
}

/**
 * Take a document of the shelf down into a project, to work on. It is a copy the project owns:
 * the shelf keeps its own, and stays what is true until the copy is published back.
 */
export async function takeDown(contextDir: string, project: string, relative: string): Promise<DocumentView> {
  const parts = String(relative).split('/')
  if (parts[0] !== 'shelf' || parts.length < 2) throw new Error('Only a document of the shelf is taken down this way.')
  const text = await readFile(await placeOnDisk(contextDir, relative))
  if (!relative.toLowerCase().endsWith('.md')) throw new Error('That is not a document of this context.')
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  const file = parts[parts.length - 1]
  await putDraft(contextDir, project, file, text, 'A document of that name is already in this project. It was not written over.')
  return readProject(contextDir, project, file)
}

/** Whether a file lies in a dropbox this project may pull from: its own, or the one of the whole context. */
export const inDropbox = (project: string, relative: string) =>
  relative.startsWith('dropbox/') || relative.startsWith(`projects/${project}/dropbox/`)

/**
 * Pull a document out of a dropbox into the project's drafts. It is one of the exits of a dropbox:
 * the file leaves it, and is from then on a draft the project works on. A draft of that name is
 * never written over.
 */
export async function pullIn(contextDir: string, project: string, relative: string): Promise<DocumentView> {
  if (!inDropbox(project, String(relative))) throw new Error('Only a file of a dropbox is pulled in this way.')
  if (!relative.toLowerCase().endsWith('.md')) throw new Error('That is not a document Mate can open.')
  if (relative.endsWith('.source.md')) throw new Error('That is a note about a file that was left outside. It stays in the dropbox.')
  const source = await placeOnDisk(contextDir, relative)
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  const file = relative.split('/').pop()!
  const text = await readFile(source)
  await putDraft(contextDir, project, file, text, 'A document of that name is already in this project. The file was left in the dropbox.')
  // Comments that waited with it go with it.
  if (relative.startsWith(`projects/${project}/`)) {
    const was = commentsOf(contextDir, project, relative.slice(`projects/${project}/`.length)).side
    const home = path.relative(projectDir, path.join(draftHome(projectDir), file)).split(path.sep).join('/')
    const now = commentsOf(contextDir, project, home).side
    if (existsSync(was) && !existsSync(now)) {
      await mkdir(path.dirname(now), { recursive: true })
      await rename(was, now)
    }
  }
  // It has left the dropbox only once the draft is written.
  await rm(source)
  mateWrote(contextDir, relative, null)
  return readProject(contextDir, project, file)
}

const sized = (bytes: number) => (bytes < 1024 ? `${bytes} bytes` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

/**
 * Note a file that is not in the context: where it lies on this computer, and nothing of what is
 * in it. It is one of the exits of a dropbox. The file stays outside, and the context knows of it:
 * the note is a document, so a search finds it and an agent is told of it.
 */
export async function noteSource(contextDir: string, project: string, source: string): Promise<string> {
  const info = path.isAbsolute(String(source)) ? await stat(source).catch(() => null) : null
  const name = path.basename(String(source)).replace(/^\.+/, '')
  if (!info?.isFile() || !name) throw new Error('That is not a file on this computer.')
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  const note = `${name}.source.md`
  const day = (date: Date) => date.toISOString().slice(0, 10)
  const text = Buffer.from(
    [
      `# ${name}`,
      '',
      'This file is not in the context. It was left where it lies, on this computer:',
      '',
      `\`${source}\``,
      '',
      `${sized(info.size)}, last changed ${day(info.mtime)}. Noted ${day(new Date())}.`,
      ''
    ].join('\n')
  )
  await mkdir(path.join(projectDir, 'dropbox'), { recursive: true })
  try {
    await writeFile(path.join(projectDir, 'dropbox', note), text, { flag: 'wx' })
  } catch {
    throw new Error('That file is already noted in this dropbox.')
  }
  const relative = `projects/${project}/dropbox/${note}`
  mateWrote(contextDir, relative, text)
  return relative
}

/**
 * Copy a document from outside the context into a project's drafts. The path is one the reader
 * chose in the file dialog of the system, never one the window made up.
 */
export async function copySource(contextDir: string, project: string, source: string): Promise<DocumentView> {
  const file = path.basename(String(source)).replace(/^\.+/, '')
  if (!path.isAbsolute(String(source)) || !file.toLowerCase().endsWith('.md')) throw new Error('That is not a document Mate can open.')
  const projectDir = resolveInside(contextDir, 'projects', project)
  if (!existsSync(projectDir)) throw new Error('That project is not in this context.')
  const text = await readFile(source)
  await putDraft(contextDir, project, file, text, 'A document of that name is already in this project. It was not written over.')
  return readProject(contextDir, project, file)
}

/** The folders a project keeps for itself. A folder copied in does not take one of their names. */
const KEPT = new Set(['draft', 'dropbox', 'panes', 'scripts'])

/**
 * Copy a folder from outside the context into a project, as it is: all its files and folders, as
 * material of the project. The text twins and search by meaning then read it. The path is one the
 * reader chose in the file dialog of the system. Hidden files and links are left out: a link could
 * lead out of the context, and what is under a `.git` folder is never kept for an agent.
 */
export async function copyFolder(contextDir: string, project: string, source: string): Promise<string> {
  const from = path.isAbsolute(String(source)) ? await realpath(source).catch(() => '') : ''
  if (!from || !(await stat(from)).isDirectory()) throw new Error('That is not a folder on this computer.')
  const here = await realpath(contextDir)
  if (within(here, from)) throw new Error('That folder is in this context already.')
  if (within(from, here)) throw new Error('This context is inside that folder. It cannot be copied into itself.')
  const name = path.basename(from)
  if (name.startsWith('.')) throw new Error('That folder is hidden. Mate leaves hidden files out.')
  if (KEPT.has(name)) throw new Error(`Rename the folder first. A project keeps ${name}/ for itself.`)
  const target = path.join(await realInside(contextDir, 'projects', project), name)
  if (existsSync(target)) throw new Error('A file or folder of that name is already in this project.')
  await cp(from, target, {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter: async (each) => {
      if (each !== from && path.basename(each).startsWith('.')) return false
      const info = await lstat(each)
      return info.isDirectory() || info.isFile()
    }
  })
  return `projects/${project}/${name}`
}
