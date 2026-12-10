import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, safeStorage, shell, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { firecrawlView, keepFirecrawlIn, scrapePage, setFirecrawl } from './firecrawl'
import { endpointView, judgeOnEndpoint, keepEndpointIn, keyRefusal, linuxRelay, setEndpoint, stopRelay } from './endpoint'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { addReply, anchorComment, applySuggestion, editComment, fileLineOf, readDocument, removeComment, setCommentPrivate, setResolved } from '../shared/comments'
import { withTags } from '../shared/tags'
import { metaOf } from '../shared/meta'
import { addable, AGENTS, agentEnvironment, describeAgent, discoverAgents, type AgentKind } from './agents'
import { checkAssist, runAssist, type AssistTask } from './assist'
import { cleanUp, leftovers, markDone, offered } from './cleanup'
import { commitContext, historyOf, inRepository, startRepository, uncommitted, versionAt } from './git'
import { addForge, changeToCommit, commitToPull, commitToSend, forgesView, keepForgesIn, leavePull, listPulls, mergePull, mergeStyle, pullChanges, removeForge, reviewing, reviewToSend, sendReview, takePull, type Verdict } from './forge'
import { diffLines } from '../shared/diff'
import { forgetMeaning, meaningMissing, moveMeaning, ollamaEmbed, refreshMeaning, searchMeaning } from './meaning'
import { docxComments, docxNews, docxToMarkdown, docxWithComments, reflow, type OutComment } from './docx'
import { keep } from './sources'
import { keepRecentIn, moveRecent, recentContexts, rememberContext } from './recent'
import { extract, refreshTwins } from './twins'
import { isTwinned, twinOf } from '../shared/twin'
import {
  addComment,
  addDropbox,
  copyFolder,
  copyFile,
  copyPicture,
  intoDropbox,
  copySource,
  createContext,
  createDraft,
  listTemplates,
  listProjectTemplates,
  createFile,
  moveEntry,
  readIcons,
  readPins,
  setPin,
  setIcon,
  relinkDocuments,
  createPane,
  deletePane,
  renamePane,
  renameEntry,
  renamedTo,
  createProject,
  readSteeringFile,
  writeSteeringFile,
  importProject,
  makeFolder,
  readNote,
  realInside,
  renameContext,
  renameProject,
  moveProject,
  repositoriesOf,
  sendToProject,
  describeContext,
  draftFromSource,
  extractBeside,
  importComments,
  editDraft,
  listContextFiles,
  listShelf,
  noteSource,
  placeOnDisk,
  publish,
  putOnShelf,
  folderToShelf,
  pullIn,
  readContextFile,
  readPicture,
  readProject,
  shapeContext,
  shelfPath,
  takeDown,
  tickPane,
  lockPane,
  writePane,
  writeDraft,
  writeNote,
  writeSteering
} from './context'
import { graphOf, linkedFrom, refreshIndex, searchIndex, tagsInUse, type Hit } from './contextIndex'
import { startMcp, type Binding } from './mcp'
import { noticeFor, seenOf, type Seen } from '../shared/notice'
import { notify, notifying, setNotifying } from './notify'
import skill from '../../../../skills/mate/SKILL.md?raw'
import changelog from '../../../../CHANGELOG.md?raw'
import { markSeen, keepSeenIn, whatsNew } from './whatsnew'
import { keepCopiesIn } from './copies'
import { checkForUpdate, installUpdate, startUpdates, updateNow } from './update'
import { runScript, stopAllScripts, stopScript, wordsOf } from './scripts'
import { buildDocuments, newRecord } from './records'
import { propsInUse } from '../shared/props'
import { readTable, writeTable } from './tables'
import { copyTour } from './tour'
import { referenceNamed } from '../shared/references'
import { addReference, keepReferencesIn, referencesOf, removeReference } from './references'
import { choicesByKind, propsOf, recordOf, refsOf, withField } from '../shared/records'
import { approve, describe, instructionFiles, keepPinsIn, movePins, unapproved } from './pins'
import {
  PRIVATE,
  closeAllToEndpoint,
  isOpenedToEndpoint,
  isPrivate,
  isTrusted,
  keepOpenedIn,
  keepPrivacyIn,
  keepTrustIn,
  moveOpened,
  movePrivacy,
  moveTrust,
  moveParallel,
  keepParallelIn,
  isParallel,
  setParallel,
  allowsCommands,
  keepCommandingIn,
  moveCommanding,
  setCommanding,
  privacyAllows,
  privacyRefusal,
  privateContexts,
  trustedContexts,
  setOpenedToEndpoint,
  setPrivate,
  setTrusted
} from './trust'
import { dropPages, readPage } from './pages'
import { allowNoMore, answerAsk, attend, closeAgentsIn, compare, doors, gate, isBusy, listAllSessions, listModels, listSessions, loadSession, saveSession, pinSession, deleteSession, moveConversations, moveSessions, ownSession, pruneEmptySessions, revertChange, sendMessage, settleHeld, startSession, stopAllTurns, stopTurn, tuneSession, type Invited, type Session, whenIdle, working } from './sessions'

// The name in the menu bar, and of the folder the app keeps its own data in. Run from a checkout it
// has a name of its own: a checkout can be driven from outside, so it does not share the trusted
// contexts, the approved instruction files or the token of the app that is installed.
app.setName(app.isPackaged ? 'Mate' : 'Mate Dev')

/** The context each window has open, by the id of its page. A window knows nothing of another's. */
const contexts = new Map<number, string>()

// An app that was installed carries the helper in its resources. In a checkout it is where
// `pnpm build:assist` puts it. MATE_ASSIST names another one.
const assistHelper =
  process.env.MATE_ASSIST ?? (app.isPackaged ? path.join(process.resourcesPath, 'mate-assist') : path.join(__dirname, '../../assist/mate-assist'))
if (process.platform === 'linux') {
  linuxRelay.helper = process.env.MATE_LINUX_RELAY ?? (app.isPackaged ? path.join(process.resourcesPath, 'linux-relay.py') : path.join(__dirname, '../../assist/linux-relay.py'))
}

// An app that was installed is not driven from outside. The port the end-to-end test asks for is for a checkout.
if (app.isPackaged) app.commandLine.removeSwitch('remote-debugging-port')

/** The files the reader chose in the file dialog, by a number the window is given in place of the path. */
const chosen = new Map<string, string>()

/** A folder named on the command line is the context the first window opens: `mate <folder>`. */
function contextFromArgv(): string | undefined {
  // Before the folder come the program and, when it is not packaged, the app it runs.
  const named = process.argv.slice(app.isPackaged ? 1 : 2).find((each) => !each.startsWith('-') && existsSync(each) && statSync(each).isDirectory())
  return named && path.resolve(named)
}

/** A new window starts in the context of the window it was opened from, with no project open. */
function createWindow(from?: BrowserWindow | null, open?: string): void {
  // A window again while the app waited for an agent to finish: the reader is back, and can be asked.
  if (finishing) {
    finishing = false
    attend(true)
  }
  const beside = from?.getPosition()
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    // Not on top of the window it came from, or it looks as if nothing opened.
    ...(beside ? { x: beside[0] + 28, y: beside[1] + 28 } : {}),
    title: 'Mate',
    // On the Mac the window buttons sit in the rail's top bar. styles.css leaves room for them.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 20, y: 19 },
    // On the Mac the rail is the system's side bar material, which styles.css tints with paper. Elsewhere
    // the page colour from styles.css, so the window does not flash white before it loads.
    ...(process.platform === 'darwin'
      ? { vibrancy: 'sidebar' as const, backgroundColor: '#00000000' }
      : { backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f1e1b' : '#fbfaf7' }),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  // The window is one page and stays that page. A file dropped on it is taken as a source, and must
  // never be opened in its place. Nothing in it opens another window either.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })
  // A folder put into the context in Finder is seen by nothing else while Mate is open, so when the window
  // comes back to the front the files are looked at again, and a new PDF or Word file is read. Only a return:
  // the first focus of a window is its start, which reads the files already.
  let away = false
  window.on('blur', () => {
    away = true
  })
  window.on('focus', () => {
    if (!away) return
    away = false
    const dir = contexts.get(window.webContents.id)
    if (dir) readTwinsOnFocus(dir)
  })
  // A right click in a field, or on chosen words, gives what a Mac gives there. A row or a button with a
  // menu of its own asks for it with `menu:show`, and the page then keeps this one from showing.
  window.webContents.on('context-menu', (_event, params) => {
    const words = params.selectionText.trim()
    const items: MenuItemConstructorOptions[] = [
      ...params.dictionarySuggestions.slice(0, 5).map((word) => ({ label: word, click: () => window.webContents.replaceMisspelling(word) })),
      ...(params.misspelledWord ? [{ type: 'separator' as const }] : []),
      ...(words && process.platform === 'darwin'
        ? [{ label: `Look Up “${words.length > 24 ? `${words.slice(0, 24)}…` : words}”`, click: () => window.webContents.showDefinitionForSelection() }, { type: 'separator' as const }]
        : []),
      ...(params.isEditable
        ? [{ role: 'cut' as const }, { role: 'copy' as const }, { role: 'paste' as const }, { type: 'separator' as const }, { role: 'selectAll' as const }]
        : words
          ? [{ role: 'copy' as const }]
          : [])
    ]
    if (items.length > 0) Menu.buildFromTemplate(items).popup({ window })
  })

  const id = window.webContents.id
  const inherited = open ?? (from ? contexts.get(from.webContents.id) : undefined)
  if (inherited) contexts.set(id, inherited)
  if (open) void refreshIndex(open).catch(() => {})
  window.on('closed', () => contexts.delete(id))

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

/** What a session was the last time it was told: to notice that a turn ended, or that something now waits for the reader. */
const noticed = new Map<string, Seen>()

/** Tell the reader, outside the window, when an agent needs them. Only the kind of thing and where: nothing from a file. */
function notice(session: Session): void {
  if (session.agent === 'mcp') return
  const now = seenOf(session)
  const words = noticeFor(noticed.get(session.id), now, session.planApproved)
  noticed.set(session.id, now)
  if (words) notify(`${AGENTS[session.agent].label}${session.host ? ` on ${session.host}` : ''} · ${session.project}`, words)
}

/** Show a session's progress in every window that has its context open, and in no other. */
function tell(contextDir: string, session: Session): void {
  notice(session)
  for (const window of BrowserWindow.getAllWindows()) {
    if (contexts.get(window.webContents.id) === contextDir) window.webContents.send('session:update', session)
  }
}

/** The text of a PDF, Word file or the like: a Word file keeps its headings and tables, the others are what the twin holds. */
async function sourceText(contextDir: string, relative: string | null, full: string): Promise<string> {
  const lower = full.toLowerCase()
  const twin = relative ? await readFile(path.join(contextDir, twinOf(relative)), 'utf8').catch(() => null) : null
  const text = lower.endsWith('.docx') ? docxToMarkdown(await readFile(full)) : lower.endsWith('.pdf') ? reflow(twin ?? (await extract(full, assistHelper))) : (twin ?? (await extract(full, assistHelper)))
  if (!text.trim()) throw new Error('Mate found no text in that file. It may be locked, or hold pictures with no words in them.')
  return text
}

/** The comments a Word file carries, placed in the text taken out of it. A file of another kind carries none. */
async function sourceComments(full: string, text: string) {
  if (!full.toLowerCase().endsWith('.docx')) return []
  return docxComments(await readFile(full), text.trim())
}

// The Word file the reader chose for a document whose own is not in the context. Kept while Mate runs.
const originals = new Map<string, string>()

/**
 * The Word file a document was made from, as its front matter says: beside it, or a path of the project. One from
 * outside the context is asked for in a dialog of the system. Null when the reader leaves that dialog.
 */
async function wordOriginal(window: BrowserWindow | null, contextDir: string, project: string, draftsIn: string, file: string, source: string): Promise<string | null> {
  const doc = file.startsWith('/') ? file.slice(1) : `${draftsIn}${file}`
  // One saved beside a file in a dropbox left that file there when it was pulled in.
  for (const place of [path.posix.join(path.posix.dirname(doc), source), source, `dropbox/${path.posix.basename(source)}`]) {
    const found = await placeOnDisk(contextDir, `projects/${project}/${place}`).catch(() => null)
    if (found && existsSync(found) && statSync(found).isFile()) return found
  }
  const key = `${contextDir}\n${project}\n${file}`
  const before = originals.get(key)
  if (before && existsSync(before)) return before
  const options = {
    title: `Choose ${path.basename(source)}`,
    message: `The Word file this document was made from is not in the project. Choose ${path.basename(source)}.`,
    buttonLabel: 'Choose',
    properties: ['openFile' as const],
    filters: [{ name: 'Word', extensions: ['docx'] }]
  }
  const picked = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
  if (picked.canceled || !picked.filePaths[0]) return null
  originals.set(key, picked.filePaths[0])
  return picked.filePaths[0]
}

/** A document made from a Word file, its comments as they go back into one, and that file. Null when the reader chose none. */
async function wordCopy(window: BrowserWindow | null, contextDir: string, project: string, file: string) {
  const view = await readProject(contextDir, project, file)
  const source = propsOf(view.text).find((each) => each.key === 'source')?.value ?? ''
  if (!/\.docx$/i.test(source)) throw new Error('That document was not made from a Word file.')
  const original = await wordOriginal(window, contextDir, project, view.draftsIn, file, source)
  if (!original) return null
  if ((await stat(original)).size > 200 * 1024 * 1024) throw new Error('That file is too large to write comments into here.')
  // The lines that say where it came from are not in the Word file.
  const lead = metaOf(view.text)?.to ?? 0
  const markdown = view.text.slice(lead)
  const comments: OutComment[] = view.comments.map((each) => ({ ...each, from: each.start === null || each.start < lead ? null : each.start - lead }))
  return { original, bytes: await readFile(original), markdown, comments }
}

/** The text a proposed file gives the shelf. A session file may carry any path, so it is held to the project here. */
async function shelfText(contextDir: string, project: string, relative: string): Promise<Buffer> {
  if (!relative.startsWith(`projects/${project}/`)) throw new Error('That file is not in this project.')
  const full = await placeOnDisk(contextDir, relative)
  const info = await stat(full)
  if (!info.isFile() || info.size > 200 * 1024 * 1024) throw new Error('That is not a file to publish.')
  if (/\.(md|markdown|txt)$/i.test(full)) {
    const raw = await readFile(full, 'utf8')
    // A draft is published as the page shows it: its comments are not.
    return Buffer.from(/\.(md|markdown)$/i.test(full) ? readDocument(raw).text : raw)
  }
  if (!isTwinned(path.basename(full))) throw new Error('Mate takes the text out of a PDF, a Word file, a page or a table. That is not one.')
  return Buffer.from(await sourceText(contextDir, relative, full))
}

/** Say in a dialog of the system what a batch did. The page shows a line too, but a reader who looked away would not see it. */
async function reportBatch(window: BrowserWindow | null, done: number, failed: string[], skipped: string[] = []): Promise<void> {
  const options = {
    type: failed.length > 0 ? ('warning' as const) : ('info' as const),
    buttons: ['OK'],
    message: failed.length > 0 ? `Published ${done}. ${failed.length} did not go.` : `Published ${done} ${done === 1 ? 'document' : 'documents'} to the shelf.`,
    detail:
      (failed.length > 0 ? `Not published:\n${failed.slice(0, 8).join('\n')}${failed.length > 8 ? `\n… and ${failed.length - 8} more` : ''}\n\n` : '') +
      (skipped.length > 0 ? `Left out, because the shelf cannot take their names: ${skipped.length}.\n\n` : '') +
      'They are on the shelf now. Every project of this context reads them as true.'
  }
  await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
}

/** Tell every window of a context something on a channel of its own. */
function toContext(contextDir: string, channel: string, value: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (contexts.get(window.webContents.id) === contextDir) window.webContents.send(channel, value)
  }
}

/** The text twins being made, by context. One run at a time for a context. */
const reading = new Map<string, Promise<void>>()
/** The vectors for search by meaning being made, by context. One run at a time for a context. */
const minding = new Map<string, Promise<void>>()

/**
 * Give the passages of a context their vectors, in the background, after its twins: only where
 * Ollama with the model is on this computer. Its windows hear how many files are left.
 */
function learnMeaning(contextDir: string): void {
  if (minding.has(contextDir)) return
  const say = (left: number) => toContext(contextDir, 'context:minding', left)
  const run = (async () => {
    if (await meaningMissing()) return
    await refreshMeaning(contextDir, await refreshIndex(contextDir), ollamaEmbed, say)
  })()
    .catch(() => {})
    .finally(() => {
      minding.delete(contextDir)
      say(0)
    })
  minding.set(contextDir, run)
}

/** When the window last came to the front for a context, so that switching between apps does not walk the folder each time. */
const looked = new Map<string, number>()
// ponytail: a walk of the folder at most every 30 seconds. A folder with many thousands of files may want a longer gap, or a watcher.
function readTwinsOnFocus(contextDir: string): void {
  if (Date.now() - (looked.get(contextDir) ?? 0) < 30_000) return
  looked.set(contextDir, Date.now())
  readTwins(contextDir, true)
}

/**
 * Bring the text twins of a context up to date, in the background: nothing waits for it. Its
 * windows hear how many files are left to read, and the index takes in what was read.
 */
function readTwins(contextDir: string, onlyIfChanged = false): void {
  if (reading.has(contextDir)) return
  const say = (left: number) => toContext(contextDir, 'context:reading', left)
  let changed = 0
  const run = refreshTwins(contextDir, assistHelper, say)
    .then((count) => ((changed = count), count > 0 ? refreshIndex(contextDir).then(() => undefined) : undefined))
    .catch(() => {})
    .finally(() => {
      reading.delete(contextDir)
      say(0)
      // What was read is given its meaning next. Coming back to the window with nothing new asks nothing of Ollama.
      if (!onlyIfChanged || changed > 0) learnMeaning(contextDir)
    })
  reading.set(contextDir, run)
}

/**
 * The door for an agent the reader runs themselves. It is opened the first time the reader asks
 * for it, not before, and it leads to the one session the reader last opened for such an agent.
 */
let door: Promise<{ port: number }> | null = null
let bound: Binding | null = null

function doorToken(): string {
  const file = path.join(app.getPath('userData'), 'mcp-token')
  // Kept from one run to the next, so the reader sets their agent up once.
  if (!existsSync(file)) writeFileSync(file, randomBytes(24).toString('hex'), { mode: 0o600 })
  return readFileSync(file, 'utf8').trim()
}

/**
 * A token for each session of the reader's own agents, so more than one runs at once, each in its own session. They are
 * kept outside every context, like the one token before them, so an agent is set up once and still works after a restart.
 * The one token before them still leads to the session last opened.
 */
const ownTokens = new Map<string, Binding>()
let ownLoaded = false
const ownFile = () => path.join(app.getPath('userData'), 'mcp-sessions.json')
function ownTokensLoaded(): Map<string, Binding> {
  if (!ownLoaded) {
    ownLoaded = true
    try {
      const kept: unknown = JSON.parse(readFileSync(ownFile(), 'utf8'))
      for (const [token, at] of Object.entries(kept && typeof kept === 'object' ? kept : {})) {
        const { contextDir, project, id } = (at ?? {}) as Record<string, unknown>
        if (typeof contextDir === 'string' && typeof project === 'string' && typeof id === 'string') ownTokens.set(token, { contextDir, project, id })
      }
    } catch {
      // Nothing kept yet, or a damaged file: no session has a token until the reader opens it.
    }
  }
  return ownTokens
}

// ponytail: tokens of deleted sessions stay in the file. A token for a session that is gone leads nowhere. Prune them when the file is long.
function tokenFor(binding: Binding): string {
  const tokens = ownTokensLoaded()
  for (const [token, at] of tokens) if (at.contextDir === binding.contextDir && at.project === binding.project && at.id === binding.id) return token
  const token = randomBytes(24).toString('hex')
  tokens.set(token, binding)
  writeFileSync(ownFile(), JSON.stringify(Object.fromEntries(tokens), null, 2), { mode: 0o600 })
  return token
}

/**
 * Tokens of the doors that only read, each for the session of an agent Mate started. They last as
 * long as the app: a token reads only a context that whoever runs as the reader can read anyway.
 */
const guests = new Map<string, Binding>()

/** The door, started the first time something needs it. */
function startDoor(): Promise<{ port: number }> {
  door ??= startMcp({
    port: Number(process.env.MATE_MCP_PORT) || 41757,
    token: doorToken(),
    binding: () => bound,
    changed: (at, session) => tell(at.contextDir, session),
    guest: (token) => guests.get(token) ?? null,
    own: (token) => ownTokensLoaded().get(token) ?? null,
    version: app.getVersion()
  })
  // A start that failed is not kept, or every later ask would get the same failure.
  door.catch(() => (door = null))
  return door
}

async function openDoor(binding: Binding): Promise<{ url: string; token: string }> {
  bound = binding
  return { url: `http://127.0.0.1:${(await startDoor()).port}/mcp`, token: tokenFor(binding) }
}

// An agent that stays gets a door of its own, for its session, that only reads.
doors.forAgent = async (contextDir, project, id) => {
  const token = randomBytes(24).toString('hex')
  guests.set(token, { contextDir, project, id })
  return { url: `http://127.0.0.1:${(await startDoor()).port}/mcp`, token }
}

function requireContext(event: IpcMainInvokeEvent): string {
  const contextDir = contexts.get(event.sender.id)
  if (!contextDir) throw new Error('Open a context first.')
  return contextDir
}

/** Electron's own menu has no New Window. The rest is the standard set, which the Edit shortcuts need. */
function setMenu(): void {
  const mac = process.platform === 'darwin'
  const settings = {
    label: 'Settings…',
    accelerator: 'CmdOrCtrl+,',
    click: () => (BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0])?.webContents.send('settings:open')
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      // The app menu of a Mac, spelled out to hold Settings where a Mac keeps it.
      ...(mac
        ? [
            {
              label: app.name,
              submenu: [
                { role: 'about' as const },
                { type: 'separator' as const },
                settings,
                { type: 'separator' as const },
                { role: 'services' as const },
                { type: 'separator' as const },
                { role: 'hide' as const },
                { role: 'hideOthers' as const },
                { role: 'unhide' as const },
                { type: 'separator' as const },
                { role: 'quit' as const }
              ]
            }
          ]
        : []),
      {
        label: 'File',
        submenu: [
          ...(mac ? [] : [settings, { type: 'separator' as const }]),
          {
            id: 'new-window',
            label: 'New Window',
            accelerator: 'CmdOrCtrl+N',
            click: () => createWindow(BrowserWindow.getFocusedWindow())
          },
          { type: 'separator' },
          { role: mac ? 'close' : 'quit' }
        ]
      },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
      {
        role: 'help' as const,
        submenu: [{ label: 'Take the Tour…', click: () => (BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0])?.webContents.send('tour:open') }, { label: "What's New in Mate…", click: () => (BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0])?.webContents.send('news:open') }]
      }
    ])
  )
}

app.whenReady().then(() => {
  keepTrustIn(path.join(app.getPath('userData'), 'trusted.json'))
  keepPrivacyIn(path.join(app.getPath('userData'), 'private.json'))
  keepParallelIn(path.join(app.getPath('userData'), 'parallel.json'))
  keepCommandingIn(path.join(app.getPath('userData'), 'commanding.json'))
  keepReferencesIn(path.join(app.getPath('userData'), 'references.json'))
  keepCopiesIn(path.join(app.getPath('userData'), 'copies'))
  keepOpenedIn(path.join(app.getPath('userData'), 'opened.json'))
  keepRecentIn(path.join(app.getPath('userData'), 'recent.json'))
  const seal = {
    encrypt: (text: string) => {
      const refusal = keyRefusal(process.platform, safeStorage.isEncryptionAvailable(), process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : '')
      if (refusal) throw new Error(refusal)
      return safeStorage.encryptString(text)
    },
    decrypt: (sealed: Buffer) => safeStorage.decryptString(sealed)
  }
  keepEndpointIn(path.join(app.getPath('userData'), 'endpoint.json'), seal)
  keepForgesIn(path.join(app.getPath('userData'), 'forges.json'), seal, net.fetch as typeof fetch)
  keepFirecrawlIn(path.join(app.getPath('userData'), 'firecrawl.json'), seal)
  keepPinsIn(path.join(app.getPath('userData'), 'pins.json'))
  keepSeenIn(path.join(app.getPath('userData'), 'seen-version.json'))

  // Before an agent starts: has what the context tells it changed since the reader last saw it?
  // The reader answers for each file in a dialog of the system, which the page cannot press.
  gate.before = async (contextDir) => {
    const now = await instructionFiles(contextDir)
    const changes = unapproved(contextDir, now)
    const window = BrowserWindow.getAllWindows().find((each) => contexts.get(each.webContents.id) === contextDir)
    for (const [at, change] of changes.entries()) {
      const options = {
        type: 'warning' as const,
        buttons: ['Cancel', 'Approve'],
        defaultId: 0,
        cancelId: 0,
        message: 'This file changes what the agent is told to do',
        detail:
          `Instruction file ${at + 1} of ${changes.length}. ` +
          (change.is === null
            ? 'An agent read this file as its instructions. It was removed since you last approved it.'
            : 'An agent reads this file as its instructions. It is new or has changed since you last approved it.') +
          `\n\n${describe([change])}\n\nApprove this change only if you know what it means for the agent.`
      }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) throw new Error('The instruction files of this context are not approved. The agent was not started.')
      approve(contextDir, change)
    }
  }

  ipcMain.handle('context:open', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openDirectory' as const, 'createDirectory' as const] }
    const result = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
    if (result.canceled || result.filePaths.length === 0) return null
    const chosen = result.filePaths[0]
    if (!chosen) return null
    contexts.set(event.sender.id, chosen)
    rememberContext(chosen)
    // Built now so that it is there for whatever reads it next. A search brings it up to date again.
    void refreshIndex(chosen).catch(() => {})
    readTwins(chosen)
    return describeContext(chosen)
  })

  // A folder that was opened and is not a context yet is made one when the reader says so. What is in it stays.
  ipcMain.handle('context:shape', async (event) => {
    const contextDir = requireContext(event)
    await shapeContext(contextDir)
    return describeContext(contextDir)
  })

  // A repository where there is none. Git reads nothing of the context for that, so it is done in any context.
  ipcMain.handle('context:track', async (event) => {
    const contextDir = requireContext(event)
    // The guard would take the new files of the repository for the agent's, and put them back.
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Start the repository when it has finished.')
    if (!inRepository(contextDir)) await startRepository(contextDir, agentEnvironment())
    return describeContext(contextDir)
  })

  // Anything else git does starts what the repository names: its hooks, and what its config says.
  // That is a program from the context, so it is for a context the reader trusts, like a script.
  const mayUseGit = (contextDir: string): void => {
    if (!inRepository(contextDir)) throw new Error('This context is in no git repository.')
    if (!isTrusted(contextDir)) {
      throw new Error('Mate commits only in a context you trust: a repository can name programs that git then starts. Trust this context in the Agent tab, or commit in a terminal.')
    }
  }

  // The clean-up is a one-off for a context older versions made. Whether to offer it looks at names only.
  ipcMain.handle('cleanup:hint', (event) => offered(requireContext(event)))

  // Taking Mate's files out of the projects changes files of the reader's, in a repository too, so the reader says yes in a
  // dialog of the system that counts them. Every comment stays in the context. Nothing is committed.
  ipcMain.handle('cleanup:run', async (event) => {
    const contextDir = requireContext(event)
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Clean up when it has finished.')
    const found = await leftovers(contextDir, true)
    const written = found.written.reduce((count, each) => count + each.comments, 0)
    if (found.sidecars.length === 0 && found.notes.length === 0 && found.panes.length === 0 && written === 0) {
      await markDone(contextDir)
      return 'The projects hold nothing of Mate’s.'
    }
    const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', 'Clean Up'],
      defaultId: 0,
      cancelId: 0,
      message: 'Take Mate’s files out of the projects?',
      detail: [
        found.sidecars.length > 0 && `${plural(found.sidecars.length, 'file of comments', 'files of comments')} beside the files they belong to move into the context.`,
        found.notes.length > 0 && `${plural(found.notes.length, 'note', 'notes')} beside files move into the context.`,
        found.panes.length > 0 && `${plural(found.panes.length, 'pane', 'panes')} in the projects' panes/ folders move into the context.`,
        written > 0 &&
          `${plural(written, 'comment', 'comments')} written into ${plural(found.written.length, 'file', 'files')} of projects that are repositories are taken out of the files and kept in the context:\n${found.written.map((each) => `${each.project}/${each.file}`).join('\n')}`,
        'No comment is lost. In a repository, git then shows those files as changed or removed. Nothing is committed.'
      ].filter(Boolean).join('\n\n')
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    if (response !== 1) return null
    const done = await cleanUp(contextDir, found)
    await markDone(contextDir)
    const said = [
      done.moved > 0 && plural(done.moved, 'file of comments moved', 'files of comments moved'),
      done.notes > 0 && plural(done.notes, 'note moved', 'notes moved'),
      done.panes > 0 && plural(done.panes, 'pane moved', 'panes moved'),
      done.taken > 0 && `${plural(done.taken, 'comment', 'comments')} taken out of the files`,
      done.left > 0 && `${plural(done.left, 'file', 'files')} left, the context holding comments for ${done.left === 1 ? 'it' : 'them'} already`
    ].filter(Boolean)
    return `${said.join(', ')}.`
  })

  // How much there is to commit. Asked when the reader goes to commit, not kept.
  ipcMain.handle('context:changes', (event) => {
    const contextDir = requireContext(event)
    mayUseGit(contextDir)
    return uncommitted(contextDir, agentEnvironment())
  })

  ipcMain.handle('context:commit', (event, message: string) => {
    const contextDir = requireContext(event)
    mayUseGit(contextDir)
    // What an agent is in the middle of is not what the reader means to keep.
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Commit when it has finished.')
    return commitContext(contextDir, String(message), agentEnvironment())
  })

  // A context that is not there yet. The reader names it and says where in a dialog of the system:
  // the window never names a folder for main to make.
  ipcMain.handle('context:create', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { title: 'New context', buttonLabel: 'Create', nameFieldLabel: 'Name:', properties: ['createDirectory' as const] }
    const result = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options))
    if (result.canceled || !result.filePath) return null
    await createContext(result.filePath)
    contexts.set(event.sender.id, result.filePath)
    rememberContext(result.filePath)
    readTwins(result.filePath)
    return describeContext(result.filePath)
  })

  // The tour: a small context that is the tutorial, copied to where the reader says, and opened. The dialog is the reader's
  // act, as when a context is started, and the copy has no program in it.
  ipcMain.handle('tour:start', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: 'Take the tour',
      message: 'The tour is a small context. Choose where to put its folder.',
      buttonLabel: 'Copy the tour here',
      nameFieldLabel: 'Name:',
      defaultPath: path.join(app.getPath('documents'), 'Mate tour'),
      properties: ['createDirectory' as const]
    }
    const result = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options))
    if (result.canceled || !result.filePath) return null
    await copyTour(path.join(app.getAppPath(), 'tour'), result.filePath)
    contexts.set(event.sender.id, result.filePath)
    rememberContext(result.filePath)
    void refreshIndex(result.filePath).catch(() => {})
    readTwins(result.filePath)
    return describeContext(result.filePath)
  })

  // What a window has open when it starts: the context it inherited, or nothing.
  ipcMain.handle('context:current', async (event) => {
    const dir = contexts.get(event.sender.id)
    if (dir) (readTwins(dir), rememberContext(dir))
    return dir ? describeContext(dir) : null
  })

  // What the window shows while no context is open: the version, and the contexts opened last.
  ipcMain.handle('context:recent', () => {
    const home = app.getPath('home')
    return {
      version: app.getVersion(),
      recent: recentContexts().map((dir) => ({ name: path.basename(dir), dir, shown: dir.startsWith(`${home}/`) ? `~${dir.slice(home.length)}` : dir }))
    }
  })

  // One of the contexts opened last, opened again. The window names it from the list main gave it,
  // and main opens only what is on that list: the window never names a folder of its own.
  ipcMain.handle('context:reopen', async (event, dir: string) => {
    if (!recentContexts().includes(dir)) throw new Error('That context is not among the ones opened last.')
    contexts.set(event.sender.id, dir)
    rememberContext(dir)
    void refreshIndex(dir).catch(() => {})
    readTwins(dir)
    return describeContext(dir)
  })

  // The search is made with what is read so far. A file read since is found by the next one.
  ipcMain.handle('context:search', async (event, query: string) => {
    const contextDir = requireContext(event)
    readTwins(contextDir)
    return searchIndex(await refreshIndex(contextDir), query)
  })

  // The tags the documents name in their front matter. Read from the index, which the files can rebuild.
  ipcMain.handle('context:tags', async (event) => tagsInUse(await refreshIndex(requireContext(event))))
  // The tags of each file of a project, from the index: nothing is read that is not read already.
  ipcMain.handle('project:tags', async (event, project: string) => {
    const prefix = `projects/${String(project)}/`
    const files = (await refreshIndex(requireContext(event))).files
    return Object.fromEntries(files.filter((each) => each.path.startsWith(prefix) && each.tags.length > 0).map((each) => [each.path.slice(prefix.length), each.tags]))
  })

  // Every file of the context by its path, for [[name]] to find its file in any project or on the shelf. From the index.
  ipcMain.handle('context:paths', async (event) => (await refreshIndex(requireContext(event))).files.map((each) => each.path))

  // References: places outside the context that agents are told of and look at when asked. They are kept outside the context,
  // in Mate's own data, and the reader adds one by choosing the place in a dialog of the system: the page names no path.
  const referenceList = (contextDir: string) => referencesOf(contextDir).map((each) => ({ ...each, there: existsSync(each.path) }))
  ipcMain.handle('reference:list', (event) => referenceList(requireContext(event)))
  ipcMain.handle('reference:add', async (event, name: string, about: string) => {
    const contextDir = requireContext(event)
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openFile' as const, 'openDirectory' as const], message: 'Choose the folder or the file to refer to. Nothing is copied.' }
    const result = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
    if (result.canceled || !result.filePaths[0]) return null
    const place = result.filePaths[0]
    addReference(contextDir, String(name).trim() || path.basename(place).replace(/[^\p{L}\p{N} ._-]+/gu, '-'), place, String(about))
    return referenceList(contextDir)
  })
  ipcMain.handle('reference:remove', (event, name: string) => {
    const contextDir = requireContext(event)
    removeReference(contextDir, String(name))
    return referenceList(contextDir)
  })
  // Shown in the file manager, never opened. `inside` is a path under the reference, and it may not leave it.
  ipcMain.handle('reference:reveal', async (event, target: string) => {
    const named = referenceNamed(referencesOf(requireContext(event)), String(target))
    if (!named) throw new Error('That is not a reference.')
    const base = realpathSync(named.reference.path)
    const full = named.inside ? realpathSync(path.join(base, named.inside)) : base
    if (path.relative(base, full).startsWith('..')) throw new Error('That is outside the reference.')
    shell.showItemInFolder(full)
  })

  // The documents that link to one another, as a graph, read from the index.
  ipcMain.handle('context:graph', async (event) => graphOf(await refreshIndex(requireContext(event))))

  // The documents that link to a file with [[name]], read from the index.
  ipcMain.handle('file:linkedfrom', async (event, relative: string) => linkedFrom(await refreshIndex(requireContext(event)), String(relative)))

  // The records of a project (documents with an `id` in their front matter) and what each ID opens, from the index.
  ipcMain.handle('project:records', async (event, project: string) => {
    const prefix = `projects/${String(project)}/`
    const files = (await refreshIndex(requireContext(event))).files
      .filter((each) => each.path.startsWith(prefix) && each.path.toLowerCase().endsWith('.md'))
      .map((each) => ({ path: each.path.slice(prefix.length), text: each.text }))
    const records = files.flatMap((each) => recordOf(each.path, each.text) ?? [])
    return { records, refs: refsOf(files, records), kinds: choicesByKind(files) }
  })

  // The passages closest in meaning to the question, from what has its vectors so far.
  // The host of the reader's endpoint, when it may judge passages of this context: not in a private one that
  // is not opened to it. Null otherwise.
  ipcMain.handle('endpoint:judges', (event) => {
    const endpoint = endpointView()
    return endpoint && privacyAllows(requireContext(event), 'private', null) ? new URL(endpoint.url).host : null
  })

  // The reader's endpoint picks, of the thirty passages closest in meaning, those that answer the question,
  // under the bar too. Mate sends them itself, when the reader presses the button; no agent is involved.
  // `leave` is the passage that was asked about, for Near it: the judge must not see it, or it picks it first.
  ipcMain.handle('context:judge', async (event, question: string, leave?: { path: string; start: number; end: number }) => {
    const contextDir = requireContext(event)
    if (!privacyAllows(contextDir, 'private', null)) throw new Error(privacyRefusal(contextDir))
    const missing = await meaningMissing()
    if (missing) throw new Error(missing)
    const outside = (hit: Hit) =>
      !leave || hit.path !== String(leave.path) || hit.start === null || hit.start >= Number(leave.end) || hit.start + hit.length <= Number(leave.start)
    const candidates = (await searchMeaning(contextDir, await refreshIndex(contextDir), String(question), ollamaEmbed, 32, 0))
      .filter((hit) => hit.kind !== 'pane' && outside(hit))
      .slice(0, 30)
    const order = await judgeOnEndpoint(String(question), candidates.map((hit) => ({ title: hit.title, text: hit.passage ?? '' })))
    return { asked: candidates.length, hits: order.map((at) => candidates[at]) }
  })

  // The rail shows a few passages. A question on the page asks for more: up to 30.
  ipcMain.handle('context:meaning', async (event, query: string, limit?: number) => {
    const contextDir = requireContext(event)
    const missing = await meaningMissing()
    if (missing) return { missing, hits: [] }
    const many = Math.min(Math.max(Math.floor(Number(limit)) || 8, 1), 30)
    return { missing: null, hits: await searchMeaning(contextDir, await refreshIndex(contextDir), String(query), ollamaEmbed, many) }
  })

  ipcMain.handle('file:read', (event, relative: string) => readContextFile(requireContext(event), relative))

  // A page of a PDF or a Word file, as a picture.
  ipcMain.handle('page:read', (event, relative: string, number: number) => readPage(requireContext(event), String(relative), Number(number), assistHelper))

  // A markdown image is read by main, so the window never gets filesystem access. The path guard and size/type limits apply here.
  ipcMain.handle('picture:read', (event, relative: string) => readPicture(requireContext(event), String(relative)))

  // A file Mate cannot draw is shown where it lies, for the reader to open with what they have.
  // It is shown, never opened: opening a file from a context could run it.
  ipcMain.handle('file:reveal', async (event, relative: string) => shell.showItemInFolder(await placeOnDisk(requireContext(event), relative)))

  // A menu of the system, for a right click or a button with a menu: under the pointer, or at `at` in the
  // window, below the button. The page names the items and is told which one was chosen, or null when
  // none was. An item does nothing here: the page does what it says.
  ipcMain.handle('menu:show', (event, items: unknown, at?: { x: unknown; y: unknown }) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window || !Array.isArray(items)) return null
    const place = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: Math.round(Number(at.x)), y: Math.round(Number(at.y)) } : {}
    return new Promise<string | null>((resolve) => {
      const template = items.slice(0, 40).map((item): MenuItemConstructorOptions =>
        item && typeof item.id === 'string' && typeof item.label === 'string'
          ? { label: item.label.slice(0, 120), enabled: item.enabled !== false, click: () => resolve(item.id) }
          : { type: 'separator' }
      )
      // The item's click comes before the menu closes, so a choice is not undone by the close.
      Menu.buildFromTemplate(template).popup({ window, ...place, callback: () => resolve(null) })
    })
  })

  ipcMain.handle('project:open', (event, project: string, file?: string) =>
    readProject(requireContext(event), project, file)
  )

  // The reader writes the intents or the principles of a project, or of the context.
  ipcMain.handle('steeringfile:read', (event, scope: string, project: string | null, name: string) =>
    readSteeringFile(requireContext(event), scope === 'context' ? 'context' : 'project', project === null ? null : String(project), String(name))
  )
  ipcMain.handle('steeringfile:write', async (event, scope: string, project: string | null, name: string, base: string, text: string) => {
    const contextDir = requireContext(event)
    const kind = scope === 'context' ? 'context' : 'project'
    await writeSteeringFile(contextDir, kind, project === null ? null : String(project), String(name), String(base), String(text))
    // What steers every project of the context may have changed, so the open project is read again by the window.
    return true
  })

  ipcMain.handle('project:create', async (event, name: string, template = '') => {
    const contextDir = requireContext(event)
    const made = await createProject(contextDir, String(name), String(template))
    return { made, context: await describeContext(contextDir) }
  })

  // A folder is renamed only while nothing works in it: an agent, or Mate reading its files.
  const still = (contextDir: string): void => {
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Rename it when the agent has finished.')
    if (reading.has(contextDir) || minding.has(contextDir)) {
      throw new Error('Mate is still reading the files of this context. Rename it when the rail no longer says so.')
    }
  }

  // A folder the reader has, often a repository, is brought in as a project. It is moved, as it is,
  // after the reader has chosen it and said yes in dialogs of the system.
  ipcMain.handle('project:import', async (event) => {
    const contextDir = requireContext(event)
    still(contextDir)
    const window = BrowserWindow.fromWebContents(event.sender)
    const pick = { title: 'Bring in a project', buttonLabel: 'Bring In', properties: ['openDirectory' as const] }
    const picked = await (window ? dialog.showOpenDialog(window, pick) : dialog.showOpenDialog(pick))
    const from = picked.filePaths[0]
    if (picked.canceled || !from) return null
    const name = path.basename(from)
    const ask = {
      type: 'question' as const,
      message: `Move “${name}” into ${path.basename(contextDir)}?`,
      detail:
        `It is moved, not copied, to projects/${name}/ in this context, and is no longer at ${from}. ` +
        'Nothing in it is changed: its files stay where they are in it, and a git repository keeps its history and its remote. ' +
        'Its markdown files are its drafts.',
      buttons: ['Move It In', 'Cancel'],
      defaultId: 0,
      cancelId: 1
    }
    const { response } = await (window ? dialog.showMessageBox(window, ask) : dialog.showMessageBox(ask))
    if (response !== 0) return null
    const made = await importProject(contextDir, from)
    readTwins(contextDir)
    return { made, context: await describeContext(contextDir) }
  })

  ipcMain.handle('context:rename', async (event, name: string) => {
    const contextDir = requireContext(event)
    still(contextDir)
    const was = realpathSync(contextDir)
    await closeAgentsIn(contextDir)
    const moved = await renameContext(contextDir, String(name))
    if (moved === contextDir) return describeContext(contextDir)
    // Trust, privacy and the approved instruction files were given to this folder. They follow it to its new name.
    moveTrust(was, moved)
    moveParallel(was, moved)
    moveCommanding(was, moved)
    movePrivacy(was, moved)
    moveOpened(was, moved)
    movePins(was, moved)
    moveRecent(contextDir, moved)
    forgetMeaning(contextDir)
    for (const [id, dir] of contexts) if (dir === contextDir) contexts.set(id, moved)
    if (bound?.contextDir === contextDir) bound = { ...bound, contextDir: moved }
    const opened = await describeContext(moved)
    // Another window on the same context follows it too.
    toContext(moved, 'context:moved', opened)
    readTwins(moved)
    return opened
  })

  ipcMain.handle('project:dropbox', (event, project: string) => addDropbox(requireContext(event), String(project)))

  ipcMain.handle('project:rename', async (event, from: string, name: string) => {
    const contextDir = requireContext(event)
    still(contextDir)
    await closeAgentsIn(contextDir)
    const made = await renameProject(contextDir, String(from), String(name))
    await moveSessions(contextDir, String(from), made)
    await moveMeaning(contextDir, `projects/${from}/`, `projects/${made}/`)
    if (bound?.contextDir === contextDir && bound.project === from) bound = { ...bound, project: made }
    return { made, context: await describeContext(contextDir) }
  })

  // A project moved into another one of the context. Its repositories are removed with it, and the reader is asked first.
  ipcMain.handle('project:move', async (event, from: string, into: string) => {
    const contextDir = requireContext(event)
    still(contextDir)
    const { remote, inside } = await repositoriesOf(contextDir, String(from))
    const repositories = remote !== null || inside > 0
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', repositories ? 'Remove Repository and Move' : 'Move'],
      defaultId: 0,
      cancelId: 0,
      message: `Move ${from} into ${into}?`,
      detail: [
        `${from} stops being a project and becomes a folder of ${into}. Its files, its private comments, notes, panes and lock move with it. Its conversations move to ${into}.`,
        remote !== null && `Its repository is removed, with its history. Its remote (${remote}) is not touched: nothing is pushed, and nothing is deleted there.`,
        inside > 0 && `${inside} ${inside === 1 ? 'repository' : 'repositories'} inside it ${inside === 1 ? 'is' : 'are'} removed too.`
      ]
        .filter(Boolean)
        .join('\n\n')
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    if (response !== 1) return null
    await closeAgentsIn(contextDir)
    const moved = await moveProject(contextDir, String(from), String(into))
    await moveConversations(contextDir, String(from), String(into))
    await moveMeaning(contextDir, `projects/${from}/`, `projects/${moved.made}/`)
    if (bound?.contextDir === contextDir && bound.project === from) bound = null
    return { made: moved.made, into: String(into), removed: moved.removed, context: await describeContext(contextDir) }
  })

  ipcMain.handle(
    'comment:add',
    (
      event,
      project: string,
      file: string,
      anchor: string,
      text: string,
      author: string,
      from?: number,
      suggestion?: string
    ) => addComment(requireContext(event), project, file, anchor, text, author, from, suggestion)
  )

  ipcMain.handle('comment:reply', (event, project: string, file: string, id: string, text: string, author: string) =>
    editDraft(requireContext(event), project, file, (markdown) => addReply(markdown, id, text, author))
  )

  // The tags of a document, from the bar, into its front matter. They are cleaned as tags read from a file are.
  ipcMain.handle('draft:tags', (event, project: string, file: string, tags: unknown) =>
    editDraft(requireContext(event), project, file, (markdown) => withTags(markdown, Array.isArray(tags) ? tags.map(String) : []))
  )

  // One field of a document's front matter, set in the Properties row: a status, a due day. The reader's word, kept as
  // written. `null` takes the field out.
  ipcMain.handle('draft:field', (event, project: string, file: string, key: string, value: string | null) =>
    editDraft(requireContext(event), project, file, (markdown) => withField(markdown, String(key), value === null ? null : String(value)))
  )

  // The fields the markdown documents of the context use and the values most used for each, for the list of what can be added.
  ipcMain.handle('context:props', async (event) =>
    propsInUse((await refreshIndex(requireContext(event))).files.filter((each) => each.path.toLowerCase().endsWith('.md')).map((each) => each.text))
  )

  // Words, removal and closing of a comment are the reader's. No agent can reach these three.
  ipcMain.handle('comment:edit', (event, project: string, file: string, id: string, text: string, reply?: number) =>
    editDraft(requireContext(event), project, file, (markdown) => editComment(markdown, id, text, reply))
  )

  ipcMain.handle('comment:remove', (event, project: string, file: string, id: string, reply?: number) =>
    editDraft(requireContext(event), project, file, (markdown) => removeComment(markdown, id, reply))
  )

  ipcMain.handle('comment:resolve', (event, project: string, file: string, id: string, resolved: boolean) =>
    editDraft(requireContext(event), project, file, (markdown) => setResolved(markdown, id, resolved))
  )

  // Where a comment is kept is the reader's to say: in the context, or written into the file for whoever has it. No agent can reach this.
  ipcMain.handle('comment:private', (event, project: string, file: string, id: string, isPrivate: boolean) =>
    editDraft(requireContext(event), project, file, (markdown) => setCommentPrivate(markdown, id, Boolean(isPrivate)))
  )

  // The reader types in the open draft, or starts a new one. No agent can reach these two.
  ipcMain.handle('draft:write', (event, project: string, file: string, base: string, text: string) =>
    writeDraft(requireContext(event), project, file, String(base), String(text))
  )
  ipcMain.handle('context:templates', (event) => listTemplates(requireContext(event)))
  ipcMain.handle('context:projectTemplates', (event) => listProjectTemplates(requireContext(event)))
  ipcMain.handle('draft:create', (event, project: string, name: string, folder?: string, template?: string) =>
    createDraft(requireContext(event), project, String(name), typeof folder === 'string' ? folder : '', typeof template === 'string' ? template : '')
  )
  ipcMain.handle('file:create', (event, project: string, name: string, folder?: string) =>
    createFile(requireContext(event), project, String(name), typeof folder === 'string' ? folder : '')
  )
  // A request to another project. The reader is asked once, in a dialog of the system that names the project it goes to.
  ipcMain.handle('project:send', async (event, project: string, file: string, target: string, passage: string, note: string) => {
    const contextDir = requireContext(event)
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Send it when the agent has finished.')
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', `Send to ${String(target)}`],
      defaultId: 1,
      cancelId: 0,
      message: `Send this to ${String(target)}?`,
      detail: `One file goes into the dropbox of ${String(target)}: your note and the passage you selected. Nothing else in that project changes.`
    }
    const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
    if (response !== 1) return null
    return sendToProject(contextDir, String(project), String(file), String(target), String(passage), String(note))
  })

  // A file or a folder of a project goes into another folder of it, with its comments and its note.
  ipcMain.handle('file:move', async (event, project: string, from: string, to: string) => {
    const contextDir = requireContext(event)
    // Not while an agent works, whose turn would take the move for its own. Reading goes on: what it makes of a file that moved is made again.
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Move it when the agent has finished.')
    const moved = await moveEntry(contextDir, String(project), String(from), String(to))
    // What the index learned of the file goes with it: a file, with what is kept beside it, or a folder.
    await moveMeaning(contextDir, moved.folder ? `${moved.from}/` : moved.from, moved.folder ? `${moved.to}/` : moved.to)
    return readProject(contextDir, String(project))
  })

  // A table of a project for the table view: the rows of a CSV, a TSV or a workbook. A CSV or TSV is written back, as the file was
  // written, and not while an agent works, whose turn would take the change for its own.
  ipcMain.handle('table:read', (event, project: string, relative: string) => readTable(requireContext(event), String(project), String(relative)))
  ipcMain.handle('table:write', (event, project: string, relative: string, rows: unknown, stamp: string) => {
    const contextDir = requireContext(event)
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Save the table when the agent has finished.')
    return writeTable(contextDir, String(project), String(relative), rows, String(stamp))
  })

  // The icons the reader gave to the folders of a project, kept in the context's private folder, and one set or taken off.
  ipcMain.handle('icons:get', (event, project: string) => readIcons(requireContext(event), String(project)))
  ipcMain.handle('icons:set', (event, project: string, folder: string, icon: string | null) =>
    setIcon(requireContext(event), String(project), String(folder), icon === null ? null : String(icon))
  )

  // The folders the reader pinned to the top of a project's files, kept in the context's private folder like the icons.
  ipcMain.handle('pins:get', (event, project: string) => readPins(requireContext(event), String(project)))
  ipcMain.handle('pins:set', (event, project: string, folder: string, pinned: boolean) => setPin(requireContext(event), String(project), String(folder), pinned === true))

  // A file of a project gets another name. When documents link to it with [[name]], the reader is asked in a dialog of the
  // system whether they follow it: the documents they are, the shelf's among them, are changed only on that answer.
  ipcMain.handle('file:rename', async (event, project: string, from: string, typed: string) => {
    const contextDir = requireContext(event)
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Rename it when the agent has finished.')
    const old = `projects/${String(project)}/${String(from)}`
    const next = renamedTo(String(from), String(typed))
    const index = await refreshIndex(contextDir)
    // A pane or a note is named as a file of its project but lies in `.mate/`: it is not rewritten here.
    const linking = linkedFrom(index, old).filter((each) => existsSync(path.join(contextDir, each.path)))
    let update = false
    if (linking.length > 0) {
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'question' as const,
        buttons: ['Cancel', 'Rename and update the links', 'Rename only'],
        defaultId: 1,
        cancelId: 0,
        message: `Rename ${String(from).split('/').pop()} to ${next}?`,
        detail:
          `${linking.length === 1 ? 'One document links' : `${linking.length} documents link`} to it with [[name]]:\n` +
          linking.slice(0, 8).map((each) => `  ${each.path.replace(/^projects\//, '')}`).join('\n') +
          (linking.length > 8 ? `\n  and ${linking.length - 8} more` : '') +
          (linking.some((each) => each.path.startsWith('shelf/')) ? '\n\nA document of the shelf is among them. Its old text is kept as history.' : '') +
          '\n\nOnly the links change. Rename only leaves them, and they show as broken.'
      }
      const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
      if (response === 0) return null
      update = response === 1
    }
    const moved = await renameEntry(contextDir, String(project), String(from), String(typed))
    await moveMeaning(contextDir, moved.from, moved.to)
    const changed = update ? await relinkDocuments(contextDir, linking.map((each) => each.path), index.files.map((each) => each.path), moved.from, moved.to) : 0
    return { to: moved.to.slice(`projects/${String(project)}/`.length), changed, view: await readProject(contextDir, String(project)) }
  })

  ipcMain.handle('shelf:list', (event) => listShelf(requireContext(event)))
  ipcMain.handle('context:files', (event) => listContextFiles(requireContext(event)))

  // A shelf document is taken down into a project as a copy to work on. The shelf keeps its own.
  ipcMain.handle('shelf:take', (event, project: string, relative: string) => takeDown(requireContext(event), project, String(relative)))

  // A source comes in from outside the context. The reader picks it in the dialog of the system, and
  // the window is given a number for it, not the right to name any path it likes.
  // `near` is where the dialog opens: a file that was dropped on the window is shown there, to be chosen.
  ipcMain.handle('source:pick', async (event, near?: string) => {
    requireContext(event)
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      properties: ['openFile' as const, 'openDirectory' as const, 'multiSelections' as const],
      ...(typeof near === 'string' && path.isAbsolute(near) ? { defaultPath: near } : {})
    }
    const result = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
    return result.canceled ? [] : keep(chosen, result.filePaths)
  })

  // Files dropped on the window are known the same way. The preload takes each path from the file the system gave the
  // page, which only a real drop or a real pick can make, so the page cannot name a path of its own.
  ipcMain.handle('source:drop', (event, paths: unknown) => {
    requireContext(event)
    return keep(chosen, Array.isArray(paths) ? paths.slice(0, 200) : [])
  })

  // A picture the reader chooses is copied into the project's dropbox, so the agent can look at it. The dialog is the
  // reader's act; the page gets back only the place the copy has in the context.
  ipcMain.handle('picture:add', async (event, project: string) => {
    const contextDir = requireContext(event)
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openFile' as const], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] }
    const result = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
    if (result.canceled || !result.filePaths[0]) return null
    return copyPicture(contextDir, String(project), result.filePaths[0])
  })

  // A picture on the clipboard is saved into the project's dropbox, as a picture from the dialog is. The page asks;
  // it is never handed the picture's bytes, and the clipboard's picture is taken only when it is one.
  ipcMain.handle('picture:paste', async (event, project: string) => {
    const contextDir = requireContext(event)
    const image = clipboard.readImage()
    if (image.isEmpty()) return null
    const png = image.toPNG()
    if (png.length > 10 * 1024 * 1024) throw new Error('That picture is larger than 10 MB. Make it smaller first.')
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    return intoDropbox(contextDir, String(project), `pasted-${stamp}.png`, png)
  })

  // A text or PDF file the reader picks in the dialog is copied into the project's dropbox, as a picture is.
  ipcMain.handle('file:add', async (event, project: string) => {
    const contextDir = requireContext(event)
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openFile' as const], filters: [{ name: 'Text and PDF', extensions: ['md', 'markdown', 'txt', 'csv', 'pdf'] }] }
    const result = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options))
    if (result.canceled || !result.filePaths[0]) return null
    return copyFile(contextDir, String(project), result.filePaths[0])
  })

  // Only where the file lies is written down. The file is one the reader picked or dropped, known by its number: the page names no path.
  ipcMain.handle('source:note', (event, project: string, source: string) => {
    const picked = chosen.get(String(source))
    if (!picked) throw new Error('Choose the file with Add a source first.')
    return noteSource(requireContext(event), project, picked)
  })

  // The document itself is copied in, so only a file the reader chose in the dialog is.
  ipcMain.handle('source:pull', (event, project: string, id: string) => {
    const source = chosen.get(String(id))
    if (!source) throw new Error('Choose the file with Add a source first.')
    return copySource(requireContext(event), project, source)
  })

  // A folder is copied in whole, so only one the reader chose in the dialog is. While an agent works,
  // its files would be taken for the agent's.
  ipcMain.handle('source:copy', async (event, project: string, id: string) => {
    const contextDir = requireContext(event)
    const source = chosen.get(String(id))
    if (!source) throw new Error('Choose the folder with Add a source first.')
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Copy the folder in when it has finished.')
    const copied = await copyFolder(contextDir, project, source)
    readTwins(contextDir)
    return copied
  })

  // A web page becomes a draft, through the reader's Firecrawl. Only its address goes out, and not from a private
  // context: nothing of that leaves this computer.
  ipcMain.handle('source:link', async (event, project: string, link: string) => {
    const contextDir = requireContext(event)
    if (isPrivate(contextDir)) throw new Error(PRIVATE)
    const page = await scrapePage(String(link))
    return draftFromSource(contextDir, String(project), page.title, page.markdown, new URL(String(link).trim()).href)
  })

  // The text of a PDF, a Word file or the like becomes a draft, with no agent. A file of this project, or one the reader chose in
  // the dialog. A Word file keeps its headings, lists and tables, since it says which they are; the text of the others is what the twin holds.
  ipcMain.handle('source:extract', async (event, project: string, how: string, value: string) => {
    const contextDir = requireContext(event)
    let full: string
    let relative: string | null = null
    if (how === 'path') {
      relative = String(value)
      if (!relative.startsWith(`projects/${String(project)}/`)) throw new Error('That file is not in this project.')
      full = await placeOnDisk(contextDir, relative)
    } else {
      const picked = chosen.get(String(value))
      if (!picked) throw new Error('Choose the file with Add a source first.')
      full = picked
    }
    const name = path.basename(full)
    const info = await stat(full)
    if (!info.isFile() || !isTwinned(name)) throw new Error('Mate takes the text out of a PDF, a Word file, a page or a table. That is not one.')
    if (info.size > 200 * 1024 * 1024) throw new Error('That file is too large to take the text out of here.')
    const text = await sourceText(contextDir, relative, full)
    const found = await sourceComments(full, text)
    const made = await draftFromSource(contextDir, String(project), name, text, relative ? relative.slice(`projects/${String(project)}/`.length) : name)
    if (found.length === 0) return made
    await importComments(contextDir, String(project), `${made.draftsIn}${made.file}`, text, found)
    return readProject(contextDir, String(project), made.file!)
  })

  // The same text, beside the file in the project and not in draft/: a markdown file of the same name. Only a file of this project.
  ipcMain.handle('source:extractbeside', async (event, project: string, relative: string) => {
    const contextDir = requireContext(event)
    const lead = `projects/${String(project)}/`
    if (!String(relative).startsWith(lead)) throw new Error('That file is not in this project.')
    const full = await placeOnDisk(contextDir, String(relative))
    const name = path.basename(full)
    const info = await stat(full)
    if (!info.isFile() || !isTwinned(name)) throw new Error('Mate takes the text out of a PDF, a Word file, a page or a table. That is not one.')
    if (info.size > 200 * 1024 * 1024) throw new Error('That file is too large to take the text out of here.')
    const text = await sourceText(contextDir, String(relative), full)
    const found = await sourceComments(full, text)
    const made = await extractBeside(contextDir, String(project), String(relative).slice(lead.length), text)
    if (found.length > 0) await importComments(contextDir, String(project), made, text, found)
    return { made, view: await readProject(contextDir, String(project), `/${made}`), came: found.length }
  })

  // The comments of a document go back to Word in a copy of the file it was made from. First the window is told what
  // each would add, so that the reader picks. A private comment leaves only when they tick it.
  ipcMain.handle('word:news', async (event, project: string, file: string) => {
    const found = await wordCopy(BrowserWindow.fromWebContents(event.sender), requireContext(event), String(project), String(file))
    return found && { original: path.basename(found.original), news: docxNews(found.bytes, found.comments) }
  })

  // The reader says where the copy goes, in a dialog of the system. The file it was made from is not written over.
  ipcMain.handle('word:export', async (event, project: string, file: string, ids: unknown, name: string) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const found = await wordCopy(window, requireContext(event), String(project), String(file))
    if (!found) return null
    const picked = new Set(Array.isArray(ids) ? ids.map(String) : [])
    const made = docxWithComments(found.bytes, found.markdown, found.comments.filter((each) => picked.has(each.id)), String(name).trim().slice(0, 100) || 'unknown')
    const options = {
      title: 'Export comments to Word',
      buttonLabel: 'Export',
      defaultPath: found.original.replace(/(\.docx)?$/i, ' (comments).docx'),
      filters: [{ name: 'Word', extensions: ['docx'] }]
    }
    const result = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options))
    if (result.canceled || !result.filePath) return null
    if (existsSync(result.filePath) && realpathSync(result.filePath) === realpathSync(found.original)) throw new Error('That is the file the document was made from. It is not written over: give the copy another name.')
    await writeFile(result.filePath, made.file)
    return { name: path.basename(result.filePath), unplaced: made.unplaced }
  })

  // A document in a dropbox is pulled into the project's drafts. It leaves the dropbox.
  ipcMain.handle('dropbox:pull', (event, project: string, relative: string) => pullIn(requireContext(event), project, String(relative)))

  // Publishing is the reader's act, and no agent's. The shelf is what every project reads as true, so the
  // reader says yes in a dialog of the system, which the page cannot press. It names what is replaced.
  ipcMain.handle('draft:publish', async (event, project: string, file: string, name: string) => {
    const contextDir = requireContext(event)
    const reviewed = await readProject(contextDir, project, file)
    const draftsIn = reviewed.draftsIn
    const open = reviewed.comments.filter((each) => !each.resolved).length
    const target = shelfPath(String(name))
    const replaces = (await listShelf(contextDir)).includes(target.slice('shelf/'.length))
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', 'Publish'],
      defaultId: 0,
      cancelId: 0,
      message: `Publish ${file} to the shelf?`,
      detail:
        `projects/${project}/${draftsIn}${file}\nbecomes\n${target}\n\n` +
        (replaces
          ? 'It takes the place of the document that is there. That one is kept as history, and is no longer current.'
          : 'It is a new document on the shelf.') +
        (open > 0 ? `\n\n${open === 1 ? 'One comment on the document is' : `${open} comments on the document are`} still open. Comments are not published.` : '') +
        '\n\nEvery project of this context reads the shelf as what is true now.'
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    return response === 1 ? publish(contextDir, project, file, String(name)) : null
  })

  // A folder goes to the shelf in one go: every Markdown, text, PDF and Word file under it, a draft or material, under the
  // folder's own name. One dialog of the system names the count and what is replaced, so the reader decides once, not once
  // for each file of a big batch. A PDF or Word file gives the text Mate reads from it.
  ipcMain.handle('folder:publish', async (event, project: string, folder: string) => {
    const contextDir = requireContext(event)
    const window = BrowserWindow.fromWebContents(event.sender)
    const tell = async (message: string, detail: string) => {
      const options = { type: 'info' as const, buttons: ['OK'], message, detail }
      await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    }
    const { files, skipped } = await folderToShelf(contextDir, String(project), String(folder))
    if (files.length === 0) {
      await tell('Nothing in that folder can go to the shelf', 'Mate publishes Markdown, text, PDF and Word files. This folder has none, or only files whose names the shelf cannot take.')
      return null
    }
    const onShelf = new Set(await listShelf(contextDir))
    const replaced = files.filter((each) => onShelf.has(`${each.name}.md`)).length
    const converted = files.filter((each) => !/\.(md|markdown|txt)$/i.test(each.file)).length
    const shown = files.slice(0, 8).map((each) => `${each.file.split('/').pop()}\n   → shelf/${each.name}.md`).join('\n')
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', `Publish ${files.length}`],
      defaultId: 0,
      cancelId: 0,
      message: `Publish ${files.length} ${files.length === 1 ? 'document' : 'documents'} to the shelf?`,
      detail:
        `From projects/${project}/${String(folder).replace(/^\/+|\/+$/g, '')}/\n\n${shown}${files.length > 8 ? `\n… and ${files.length - 8} more` : ''}\n\n` +
        (replaced > 0 ? `${replaced} of them take the place of a document that is there. Those are kept as history. ` : 'All of them are new on the shelf. ') +
        (converted > 0 ? `${converted} ${converted === 1 ? 'is a PDF or Word file: its text is published, not the file. ' : 'are PDF or Word files: their text is published, not the files. '}` : '') +
        'Comments are not published.' +
        (skipped.length > 0 ? `\n\n${skipped.length} left out, because the shelf cannot take their names.` : '') +
        '\n\nEvery project of this context reads the shelf as what is true now.'
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    if (response !== 1) return null
    const failed: string[] = []
    let done = 0
    for (const each of files) {
      try {
        await putOnShelf(contextDir, each.name, await shelfText(contextDir, String(project), `projects/${String(project)}/${each.file}`))
        done += 1
      } catch (caught) {
        failed.push(`${each.file.split('/').pop()}: ${(caught as Error).message}`)
      }
    }
    await reportBatch(window, done, failed, skipped)
    return { done, failed, skipped }
  })

  // The reader ticks a task in a pane. One character of the pane's file changes, and no other file can.
  ipcMain.handle('pane:tick', (event, project: string, name: string, base: string, at: number, draft?: string) =>
    tickPane(requireContext(event), project, String(name), String(base), Number(at), draft)
  )

  // The reader types in a pane, or keeps agents from writing it. No agent can reach these two.
  ipcMain.handle('pane:write', (event, project: string, name: string, base: string, text: string, draft?: string) =>
    writePane(requireContext(event), project, String(name), String(base), String(text), draft)
  )
  ipcMain.handle('pane:lock', (event, project: string, name: string, locked: boolean, draft?: string) =>
    lockPane(requireContext(event), project, String(name), Boolean(locked), draft)
  )

  // The reader starts, renames or removes a pane. Not while an agent works: it may be writing the pane. Removing asks, in a dialog of the system.
  const idle = (contextDir: string) => {
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Change panes when the agent has finished.')
  }
  ipcMain.handle('pane:make', (event, project: string, name: string, draft?: string) => {
    const contextDir = requireContext(event)
    idle(contextDir)
    return createPane(contextDir, project, String(name), draft)
  })
  ipcMain.handle('pane:rename', (event, project: string, from: string, name: string, draft?: string) => {
    const contextDir = requireContext(event)
    idle(contextDir)
    return renamePane(contextDir, project, String(from), String(name), draft)
  })
  ipcMain.handle('pane:delete', async (event, project: string, name: string, draft?: string) => {
    const contextDir = requireContext(event)
    idle(contextDir)
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'warning' as const,
      buttons: ['Cancel', 'Move to the Trash'],
      defaultId: 0,
      cancelId: 0,
      message: `Remove the pane ${String(name)}?`,
      detail: 'Its file goes to the Trash. An agent can make it again.'
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    if (response !== 1) return null
    return deletePane(contextDir, project, String(name), (file) => shell.trashItem(file), draft)
  })

  ipcMain.handle('folder:make', (event, project: string, where: string) => makeFolder(requireContext(event), project, String(where)))

  // The note beside a file is the reader's own words. It is written from the window only.
  ipcMain.handle('note:read', (event, project: string, file: string) => readNote(requireContext(event), project, String(file)))
  ipcMain.handle('note:write', (event, project: string, file: string, base: string, text: string) =>
    writeNote(requireContext(event), project, String(file), String(base), String(text))
  )

  // The intents and the principles steer an agent, so they are written from the reader's window only.
  ipcMain.handle('steering:write', (event, project: string, name: string, base: string, text: string, draft?: string) =>
    writeSteering(requireContext(event), project, String(name), String(base), String(text), draft)
  )

  // The other handler that changes the prose. It runs when the reader presses Apply, never otherwise.
  ipcMain.handle('comment:apply', (event, project: string, file: string, id: string) =>
    editDraft(requireContext(event), project, file, (markdown) => applySuggestion(markdown, id))
  )

  ipcMain.handle('comment:anchor', (event, project: string, file: string, id: string, anchor: string, from?: number) =>
    editDraft(requireContext(event), project, file, (markdown) => anchorComment(markdown, id, anchor, from))
  )

  // Agents on this computer are found on the PATH. Agents on other machines are only the ones the reader added
  // in the settings, since inviting one sends text away. Your own agent is always there.
  const agentsFile = () => path.join(app.getPath('userData'), 'agents.json')
  const readRemote = (): { kind: AgentKind; host: string }[] => {
    try {
      const kept: unknown = JSON.parse(readFileSync(agentsFile(), 'utf8'))
      return Array.isArray(kept) ? kept.filter((each) => typeof each?.host === 'string' && addable(each.kind, each.host)) : []
    } catch {
      return []
    }
  }
  const remoteAgents = () => readRemote().map((each) => describeAgent(each.kind, each.host))
  const keepRemote = (list: { kind: AgentKind; host: string }[]) => {
    writeFileSync(agentsFile(), JSON.stringify(list, null, 2), { mode: 0o600 })
    return remoteAgents()
  }
  ipcMain.handle('agents:list', () => [
    ...discoverAgents('here'),
    ...remoteAgents(),
    { kind: 'mcp', label: 'Your own agent', found: true, host: null }
  ])
  ipcMain.handle('agents:discover', () => discoverAgents('ssh'))
  ipcMain.handle('agents:add', (_event, kind: unknown, host: unknown) => {
    if (typeof host !== 'string' || !addable(kind, host)) throw new Error('That agent cannot be added.')
    return keepRemote([...readRemote().filter((each) => !(each.kind === kind && each.host === host)), { kind: kind as AgentKind, host }])
  })
  ipcMain.handle('agents:remove', (_event, kind: unknown, host: unknown) =>
    keepRemote(readRemote().filter((each) => !(each.kind === kind && each.host === host)))
  )

  ipcMain.handle('mcp:bind', async (event, project: string, id: string) => {
    const contextDir = requireContext(event)
    if (isPrivate(contextDir)) throw new Error(PRIVATE)
    await ownSession(contextDir, project, id)
    return openDoor({ contextDir, project, id })
  })

  ipcMain.handle('session:list', (event, project: string) => listSessions(requireContext(event), project))
  ipcMain.handle('session:listAll', (event) => listAllSessions(requireContext(event)))

  ipcMain.handle('session:pin', (event, project: string, id: string, pinned: boolean) => pinSession(requireContext(event), String(project), String(id), Boolean(pinned)))

  // A conversation is deleted for good, so the system asks first, naming what it holds.
  ipcMain.handle('session:delete', async (event, project: string, id: string) => {
    const contextDir = requireContext(event)
    const session = await loadSession(contextDir, String(project), String(id))
    const first = session.messages.find((message) => message.role === 'you')?.text.replace(/\s+/g, ' ').slice(0, 80)
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'warning' as const,
      buttons: ['Cancel', 'Delete'],
      defaultId: 0,
      cancelId: 0,
      message: 'Delete this conversation?',
      detail: `${first ? `“${first}”\n` : ''}${session.messages.length} ${session.messages.length === 1 ? 'message' : 'messages'}.\n\nIt cannot be brought back, and Revert is gone with it. The files the agent changed stay as they are.`
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    if (response !== 1) return false
    await deleteSession(contextDir, String(project), String(id))
    return true
  })

  // Conversations nothing happened in are deleted. They hold nothing: no word, no change, no proposal.
  ipcMain.handle('session:prune', (event) => pruneEmptySessions(requireContext(event)))

  ipcMain.handle('session:start', (event, project: string, agent: Invited, host?: string, folder?: string, copy?: boolean) =>
    startSession(requireContext(event), project, agent, host ?? null, typeof folder === 'string' ? folder : '', copy === true)
  )

  // An approval is a message like any other. The answer arrives as 'session:update' events.
  ipcMain.handle('session:send', async (event, project: string, id: string, text: string, approve: boolean, wait?: boolean, attachments?: unknown, open?: unknown) => {
    const contextDir = requireContext(event)
    const turn = await sendMessage(
      contextDir,
      project,
      id,
      text,
      approve,
      (session) => tell(contextDir, session),
      wait === true,
      Array.isArray(attachments) ? attachments.map(String).slice(0, 5) : [],
      typeof open === 'string' ? open : ''
    )
    // Said from a pane or from a file's card, not from the conversation: the conversation shows it at once all the same.
    tell(contextDir, turn.started)
    return turn.started
  })

  ipcMain.handle('session:stop', (_event, id: string) => stopTurn(id))

  // The reader's yes or no to what an agent asked before it goes on. Yes is for that one thing, once,
  // unless the reader says it is for this kind of step, or for everything, in this conversation.
  ipcMain.handle('session:answer', (_event, id: string, ask: string, allow: boolean, choice?: string, scope?: string) =>
    answerAsk(String(id), String(ask), allow === true, typeof choice === 'string' ? choice : undefined, typeof scope === 'string' ? scope : undefined)
  )

  // From now on the agent asks again for what the reader let it do without asking.
  ipcMain.handle('session:allow-off', (event, project: string, id: string) => allowNoMore(requireContext(event), String(project), String(id)))

  // The reader opened the choice of model. The agent is asked what it offers, once for each run of the app.
  ipcMain.handle('session:models', (event, agent: 'hermes' | 'kimi' | 'claude') => (requireContext(event), listModels(agent)))

  ipcMain.handle('session:tune', async (event, project: string, id: string, model: unknown, effort: unknown) => {
    const contextDir = requireContext(event)
    const session = await tuneSession(contextDir, project, id, typeof model === 'string' ? model : null, typeof effort === 'string' ? effort : null)
    tell(contextDir, session)
    return session
  })

  ipcMain.handle('session:revert', (event, project: string, id: string, index: number) =>
    revertChange(requireContext(event), project, id, index)
  )

  ipcMain.handle('session:settle', (event, project: string, id: string, index: number, approve: boolean) =>
    settleHeld(requireContext(event), project, id, index, approve)
  )

  // The documents an agent proposed for the shelf are published in one go, or dropped. Publishing is the reader's act, so
  // the system asks once, naming the count and what is replaced. The agent only made the list.
  ipcMain.handle('session:shelve', async (event, project: string, id: string, approve: boolean) => {
    const contextDir = requireContext(event)
    const session = await loadSession(contextDir, String(project), String(id))
    const waiting = (session.shelve ?? []).filter((each) => each.state === 'waiting')
    if (waiting.length === 0) throw new Error('Nothing is waiting for the shelf.')
    if (!approve) {
      for (const each of waiting) each.state = 'discarded'
      await saveSession(contextDir, session)
      return session
    }
    const onShelf = new Set(await listShelf(contextDir))
    const names = waiting.map((each) => {
      try {
        return shelfPath(each.name).slice('shelf/'.length)
      } catch {
        return null
      }
    })
    const replaced = names.filter((each) => each !== null && onShelf.has(each)).length
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', `Publish ${waiting.length}`],
      defaultId: 0,
      cancelId: 0,
      message: `Publish ${waiting.length} ${waiting.length === 1 ? 'document' : 'documents'} to the shelf?`,
      detail:
        `The agent proposed these from projects/${project}/:\n\n${waiting.slice(0, 8).map((each, at) => `${each.path.split('/').slice(2).join('/')}\n   → ${names[at] ? `shelf/${names[at]}` : 'a name the shelf cannot take'}`).join('\n')}${waiting.length > 8 ? `\n… and ${waiting.length - 8} more` : ''}\n\n` +
        (replaced > 0 ? `${replaced} of them take the place of a document that is there. Those are kept as history. ` : 'None of them replaces a document. ') +
        'Mate takes the text out of PDF and Word files.\n\nEvery project of this context reads the shelf as what is true now.'
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    if (response !== 1) return session
    const failed: string[] = []
    for (const each of waiting) {
      try {
        await putOnShelf(contextDir, each.name, await shelfText(contextDir, String(project), each.path))
        each.state = 'published'
      } catch (caught) {
        failed.push(`${each.path}: ${(caught as Error).message}`)
      }
    }
    const done = waiting.length - failed.length
    session.messages.push({
      role: 'mate',
      text: `Published ${done} ${done === 1 ? 'document' : 'documents'} to the shelf.${failed.length > 0 ? ` ${failed.length} not published, and still waiting:\n${failed.slice(0, 5).join('\n')}` : ''}`,
      tools: []
    })
    await saveSession(contextDir, session)
    await reportBatch(window, done, failed.map((each) => each.split(':')[0]))
    return session
  })

  ipcMain.handle('trust:get', (event) => isTrusted(requireContext(event)))

  // Trust is given in a dialog of the system, which the page cannot press. Taking it away asks nothing.
  ipcMain.handle('trust:set', async (event, yes: boolean) => {
    const contextDir = requireContext(event)
    if (yes === true) {
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'warning' as const,
        buttons: ['Cancel', 'Trust This Context'],
        defaultId: 0,
        cancelId: 0,
        message: 'Trust this context?',
        detail:
          `${contextDir}\n\n` +
          'Hermes will run here as it does in your own terminal. It can run commands, use your connections, ' +
          'and change files outside this folder. Mate does not see what it does outside this folder.\n\n' +
          'Trust only a folder whose files you know.'
      }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) return false
    }
    setTrusted(contextDir, yes === true)
    return isTrusted(contextDir)
  })

  ipcMain.handle('parallel:get', (event) => isParallel(requireContext(event)))

  // Agents on different projects at once is allowed in a dialog of the system, which the page cannot press. It gives up one
  // guarantee: while two work, a change in a project is taken for the agent of that project, so one that writes in another
  // project's folder is not held. Turning it off asks nothing.
  ipcMain.handle('parallel:set', async (event, yes: boolean) => {
    const contextDir = requireContext(event)
    if (yes === true) {
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'warning' as const,
        buttons: ['Cancel', 'Allow'],
        defaultId: 0,
        cancelId: 0,
        message: 'Let agents work on different projects at the same time?',
        detail:
          `${contextDir}\n\n` +
          'Each agent works in its own project, and one project never has two. Mate rules on what each one changed in its project, and holds what it changed anywhere else, as it does now.\n\n' +
          'While two agents work, Mate cannot tell which of them wrote a file. If one writes into the folder of the project the other is working in, Mate takes it for that agent’s work: you see it there, with Diff and Revert, and it is not held. ' +
          'A file outside every working project is still held and put back.\n\n' +
          'Allow it only for agents you can tell to stay in their project.'
      }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) return false
    }
    setParallel(contextDir, yes === true)
    return isParallel(contextDir)
  })

  ipcMain.handle('commands:get', (event) => allowsCommands(requireContext(event)))

  // Agents running commands is a yes of its own, given in a dialog of the system, and only in a context the reader trusts.
  // Turning it off asks nothing.
  ipcMain.handle('commands:set', async (event, yes: boolean) => {
    const contextDir = requireContext(event)
    if (yes === true) {
      if (!isTrusted(contextDir)) throw new Error('Trust this context first: commands run only in a context you trust.')
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'warning' as const,
        buttons: ['Cancel', 'Allow Commands'],
        defaultId: 0,
        cancelId: 0,
        message: 'Let agents run commands in this context?',
        detail:
          `${contextDir}\n\n` +
          'Once you approve a plan, Claude and Codex may run commands here, and Kimi and Hermes run theirs without asking. ' +
          'A command runs with your rights and can change files outside this folder. Mate does not see what it changes outside it.\n\n' +
          'Hermes still runs its ordinary commands as it does now. This only lets it run the dangerous ones without asking you.\n\n' +
          'Allow it only for a folder whose agents you trust to run commands.'
      }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) return false
    }
    setCommanding(contextDir, yes === true)
    return allowsCommands(contextDir)
  })

  ipcMain.handle('privacy:get', (event) => isPrivate(requireContext(event)))

  // Keeping a context private asks nothing: it only takes away. The agents left idle in it are stopped. Letting
  // agents in again is asked in a dialog of the system, which the page cannot press, since its text may then leave.
  ipcMain.handle('privacy:set', async (event, yes: boolean) => {
    const contextDir = requireContext(event)
    if (yes === true) {
      if (isBusy(contextDir)) throw new Error('An agent is working in this context. Keep it private when the agent has finished.')
      await closeAgentsIn(contextDir)
    } else {
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'warning' as const,
        buttons: ['Cancel', 'Let Agents In'],
        defaultId: 0,
        cancelId: 0,
        message: 'Let agents work in this context again?',
        detail:
          `${contextDir}\n\n` +
          'An agent you invite sends what it reads here off this computer: to where its model runs, such as Anthropic, ' +
          'OpenAI or OpenRouter, or to another machine over SSH. ' +
          'Your own agent can come in through the door again.'
      }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) return true
    }
    setPrivate(contextDir, yes === true)
    // Made private again later, it starts closed to the endpoint too: the reader opens it again, by name.
    if (yes !== true) setOpenedToEndpoint(contextDir, false)
    return isPrivate(contextDir)
  })

  // The reader's Firecrawl: whether a key is saved and where it asks, never the key.
  ipcMain.handle('firecrawl:get', () => firecrawlView())
  ipcMain.handle('firecrawl:set', async (_event, key: string | undefined, base: string) => {
    const checked = await setFirecrawl(typeof key === 'string' && key ? key : undefined, String(base))
    return { ...firecrawlView(), checked }
  })

  // The reader's endpoint: what the window may know of it, never the key.
  ipcMain.handle('endpoint:get', () => endpointView())

  // A new host is not trusted with the contexts that were opened to the old one: each is opened again, by name.
  ipcMain.handle('endpoint:set', (_event, url: string, model: string, key?: string) => {
    if (setEndpoint(String(url), String(model), typeof key === 'string' && key ? key : undefined)) closeAllToEndpoint()
    return endpointView()
  })

  ipcMain.handle('privacy:opened', (event) => isOpenedToEndpoint(requireContext(event)))

  // The reader's editor, to open a file at a line. Without one, the system's own app for the file opens it.
  const editorFile = () => path.join(app.getPath('userData'), 'editor.json')
  const readEditor = (): string => {
    try {
      return String((JSON.parse(readFileSync(editorFile(), 'utf8')) as { command?: unknown }).command ?? '')
    } catch {
      return ''
    }
  }
  ipcMain.handle('notify:set', (_event, on: boolean) => setNotifying(on === true))
  ipcMain.handle('editor:get', () => readEditor())
  ipcMain.handle('editor:set', (_event, command: string) => {
    const kept = String(command).trim().slice(0, 300)
    writeFileSync(editorFile(), JSON.stringify({ command: kept }), { mode: 0o600 })
    return kept
  })
  // `visible` is a place in the text the page shows; for a draft its line counts the comment markers above it.
  // The editor is the reader's own program, started on their press, given the file and nothing else.
  ipcMain.handle('file:edit', async (event, relative: string, visible: number) => {
    const contextDir = requireContext(event)
    const parts = String(relative).split('/')
    if (parts.some((part) => part === '' || part.startsWith('.'))) throw new Error('That is not a file of this context.')
    const full = await realInside(contextDir, ...parts)
    const text = await readFile(full, 'utf8')
    const line = full.toLowerCase().endsWith('.md')
      ? fileLineOf(text, Number(visible))
      : (text.slice(0, Math.max(0, Number(visible) || 0)).match(/\n/g) ?? []).length + 1
    const command = readEditor()
    if (!command) {
      const failed = await shell.openPath(full)
      if (failed) throw new Error(failed)
      return
    }
    const [program, ...args] = wordsOf(command)
    const child = spawn(program, [...args, `${full}:${line}`], { env: agentEnvironment(), detached: true, stdio: 'ignore' })
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', () => reject(new Error(`Could not start ${program}. Check the editor in Settings.`)))
    })
    child.unref()
  })

  // The history of a file, and what changed in it. Git is asked only in a context the reader trusts, as for
  // a commit; Mate itself diffs the two versions, so no diff program of the repository runs.
  const historyFile = async (event: IpcMainInvokeEvent, relative: string) => {
    const contextDir = requireContext(event)
    if (!isTrusted(contextDir)) {
      throw new Error('The history of a file is shown in a context you trust: git runs what a repository names, so it is not asked elsewhere.')
    }
    const parts = String(relative).split('/')
    if (parts.some((part) => part === '' || part.startsWith('.'))) throw new Error('That is not a file of this context.')
    return realInside(contextDir, ...parts)
  }
  ipcMain.handle('file:history', async (event, relative: string) => {
    const full = await historyFile(event, relative)
    const env = agentEnvironment()
    const commits = await historyOf(full, env)
    const head = await versionAt(full, env, 'HEAD')
    return { repository: inRepository(full), commits, changed: head !== (await readFile(full, 'utf8')) }
  })
  // `hash` null: what changed since the last commit. A hash: what that commit changed in the file.
  ipcMain.handle('file:compare', async (event, relative: string, hash: string | null) => {
    const full = await historyFile(event, relative)
    const env = agentEnvironment()
    const [before, after] =
      hash === null
        ? [await versionAt(full, env, 'HEAD'), await readFile(full, 'utf8')]
        : [await versionAt(full, env, `${String(hash)}^`), await versionAt(full, env, String(hash))]
    return diffLines(before ?? '', after ?? '')
  })

  // A pull request on the reader's Gitea or GitHub, reviewed in a project that is a clone of its repository. The
  // list asks the forge when the reader opens it. Anything that runs git is for a context they trust, as a commit is, and
  // none of it while an agent works: the guard would take the files git changes for the agent's.
  const mayReview = (event: IpcMainInvokeEvent): string => {
    const contextDir = requireContext(event)
    if (!isTrusted(contextDir)) throw new Error('Mate reviews a pull request in a context you trust: git runs what a repository names. Trust this context in the Agent tab.')
    if (isBusy(contextDir)) throw new Error('An agent is working in this context. Do this when it has finished.')
    return contextDir
  }
  ipcMain.handle('forge:list', () => forgesView())
  // The token is tried on the forge before it is kept: a reader's press, to the address they typed.
  ipcMain.handle('forge:add', (_event, url: string, token: string) => addForge(String(url), String(token)))
  ipcMain.handle('forge:remove', (_event, url: string) => removeForge(String(url)))
  // Read from the repository's own folder. Nothing connects.
  ipcMain.handle('pulls:reviewing', (event, project: string) => reviewing(requireContext(event), String(project)))
  ipcMain.handle('pulls:list', (event, project: string) => {
    const contextDir = requireContext(event)
    return listPulls(contextDir, String(project), agentEnvironment(), isTrusted(contextDir))
  })
  ipcMain.handle('pulls:take', (event, project: string, number: number) => takePull(mayReview(event), String(project), Number(number), agentEnvironment()))
  ipcMain.handle('pulls:changes', (event, project: string, where: string) => pullChanges(mayReview(event), String(project), String(where), agentEnvironment()))
  ipcMain.handle('pulls:leave', (event, project: string) => leavePull(mayReview(event), String(project), agentEnvironment()))
  // What goes to the forge goes under the reader's name, so they say yes in a dialog of the system that names the host.
  ipcMain.handle('pulls:send', async (event, project: string, verdict: Verdict, body: string) => {
    const contextDir = mayReview(event)
    // A review quotes the document. Nothing of a private context leaves this computer.
    if (isPrivate(contextDir)) throw new Error('This context is private, so nothing of it leaves this computer. The review was not sent.')
    const env = agentEnvironment()
    const going = await reviewToSend(contextDir, String(project), env)
    const how = ({ COMMENT: 'Comment', REQUEST_CHANGES: 'Request changes', APPROVED: 'Approve' } as Record<string, string>)[String(verdict)]
    if (!how) throw new Error('A review comments, asks for changes, or approves.')
    const comments = going.comments === 0 ? 'no comment on a line' : going.comments === 1 ? 'one comment' : `${going.comments} comments`
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', how],
      defaultId: 0,
      cancelId: 0,
      message: `${how} on pull request #${going.number}?`,
      detail: `${going.title}\n\nYour review goes to ${going.host} under your name, with ${comments}${String(body).trim() ? ' and what you wrote for it' : ''}. ${going.forge} shows it as if you had written it there.`
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    return response === 1 ? sendReview(contextDir, String(project), verdict, String(body), env) : null
  })
  // The reader's change to the text goes to the pull request's branch as their commit. A push reaches everyone who
  // uses the repository, so the reader says yes in a dialog of the system that names the branch and the host.
  ipcMain.handle('pulls:commit', async (event, project: string, message: string) => {
    const contextDir = mayReview(event)
    if (isPrivate(contextDir)) throw new Error('This context is private, so nothing of it leaves this computer. Nothing was pushed.')
    if (!String(message).trim()) throw new Error('Say what you changed.')
    const going = await commitToSend(contextDir, String(project), agentEnvironment())
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', 'Commit and Push'],
      defaultId: 0,
      cancelId: 0,
      message: `Push your change to ${going.branch}?`,
      detail: `${going.files.join('\n')}\n\nOne commit of yours, “${String(message).trim()}”, goes to ${going.branch} on ${going.host}, the branch of pull request #${going.number}. Your comments are not in it. Nothing else is pushed.`
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    return response === 1 ? commitToPull(contextDir, String(project), String(message), agentEnvironment()) : null
  })
  // The on-device model words the commit from the reader's change. Nothing leaves this computer, and nothing is committed.
  ipcMain.handle('pulls:draft-commit', async (event, project: string) => {
    const said = await runAssist(assistHelper, 'commit', await changeToCommit(mayReview(event), String(project), agentEnvironment()), '')
    return said.split('\n').map((line) => line.trim()).find(Boolean)?.replace(/^["'`]+|["'`.]+$/g, '').slice(0, 120) ?? ''
  })
  // A merge changes the repository for everyone who uses it, so it is the reader's, in a dialog of the system.
  ipcMain.handle('pulls:merge', async (event, project: string) => {
    const contextDir = mayReview(event)
    const review = reviewing(contextDir, String(project))
    if (!review) throw new Error('This project is on no pull request.')
    const { host, style } = await mergeStyle(contextDir, String(project))
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      type: 'warning' as const,
      buttons: ['Cancel', 'Merge'],
      defaultId: 0,
      cancelId: 0,
      message: `Merge pull request #${review.number} into ${review.baseRef}?`,
      detail: `${review.title}\n\n${host} merges ${review.headRef} into ${review.baseRef}, as this repository merges (${style}), under your name. The project then goes back to ${review.back.length === 40 ? 'the commit it was on' : review.back}.`
    }
    const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
    return response === 1 ? mergePull(contextDir, String(project), style, agentEnvironment()) : null
  })

  // Everything the reader has set, in one place, and what this computer has. No key, ever.
  ipcMain.handle('settings:get', async () => ({
    folder: app.getPath('userData'),
    version: app.getVersion(),
    editor: readEditor(),
    notifications: notifying(),
    endpoint: endpointView(),
    forges: forgesView(),
    firecrawl: firecrawlView(),
    trusted: trustedContexts(),
    private: privateContexts().map((dir) => ({ dir, opened: isOpenedToEndpoint(dir) })),
    meaning: await meaningMissing(),
    assist: await checkAssist(assistHelper)
  }))

  // From the settings only what takes away, and only for a context on the list. A path the window names
  // is acted on only when main holds it already: nothing can be trusted or opened from here.
  ipcMain.handle('settings:untrust', (_event, dir: string) => {
    if (!trustedContexts().includes(String(dir))) throw new Error('That context is not trusted.')
    setTrusted(String(dir), false)
  })
  ipcMain.handle('settings:close', async (_event, dir: string) => {
    if (!privateContexts().includes(String(dir)) || !isOpenedToEndpoint(String(dir))) throw new Error('That context is not open to your endpoint.')
    if (isBusy(String(dir))) throw new Error('An agent is working in that context. Close it to the endpoint when the agent has finished.')
    setOpenedToEndpoint(String(dir), false)
    await closeAgentsIn(String(dir))
  })
  ipcMain.handle('settings:reveal', () => shell.openPath(app.getPath('userData')))

  // The text of a private context may go to the reader's endpoint only after they say so in a dialog of
  // the system, which names the host. Closing it again asks nothing.
  ipcMain.handle('privacy:open', async (event, yes: boolean) => {
    const contextDir = requireContext(event)
    if (!isPrivate(contextDir)) throw new Error('Keep this context private first.')
    if (yes === true) {
      const endpoint = endpointView()
      if (!endpoint) throw new Error('Set your endpoint first.')
      const host = new URL(endpoint.url).host
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'warning' as const,
        buttons: ['Cancel', `Allow ${host}`],
        defaultId: 0,
        cancelId: 0,
        message: `Let Hermes send this private context to ${host}?`,
        detail:
          `${contextDir}\n\n` +
          `What Hermes reads here goes to ${endpoint.url}, to the model ${endpoint.model}, and to nowhere else: ` +
          `Hermes runs in ${process.platform === 'darwin' ? 'the macOS sandbox' : 'Bubblewrap'} and reaches only Mate, which passes its requests to that address. ` +
          'Allow it only if you control that server, or trust who does.'
      }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) return false
    } else if (isBusy(contextDir)) {
      throw new Error('An agent is working in this context. Close it to the endpoint when the agent has finished.')
    }
    setOpenedToEndpoint(contextDir, yes === true)
    if (yes !== true) await closeAgentsIn(contextDir)
    return isOpenedToEndpoint(contextDir)
  })

  // What a kept or a held change is, as lines. It reads and writes nothing else.
  ipcMain.handle('session:compare', (event, project: string, id: string, which: string, index: number) =>
    compare(requireContext(event), project, id, which === 'held' ? 'held' : 'kept', Number(index))
  )

  // The reader presses a button, and a script of the project runs: no agent, and nothing off this computer.
  // scripts.ts checks that the reader trusts the context, and that the file is one of the project's scripts.
  ipcMain.handle('script:run', (event, project: string, line: string) => runScript(requireContext(event), project, String(line)))
  ipcMain.handle('script:stop', (event) => stopScript(requireContext(event)))
  // The tools of a repository made from the security architecture template. scripts.ts checks the trust, as for a script.
  ipcMain.handle('records:new', (event, project: string, kind: string, title: string, type?: string) =>
    newRecord(requireContext(event), String(project), kind, title, type)
  )
  ipcMain.handle('records:build', (event, project: string, target: string) => buildDocuments(requireContext(event), String(project), target))

  ipcMain.handle('assist:check', () => checkAssist(assistHelper))

  // The text goes back to the window for the reader to accept. This handler writes nothing.
  ipcMain.handle('assist:run', (_event, task: AssistTask, passage: string, note: string) =>
    runAssist(assistHelper, task, passage, note)
  )

  // The skill that tells an agent how to work with Mate is saved where the reader says: a skills folder of their agent.
  // The reader picks the folder in a dialog of the system. Mate writes one file in it, mate/SKILL.md, and nothing else.
  ipcMain.handle('skill:save', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const starts = path.join(os.homedir(), '.claude', 'skills')
    const picking = {
      title: "Save the Mate skill in your agent's skills folder",
      buttonLabel: 'Save Here',
      defaultPath: existsSync(starts) ? starts : os.homedir(),
      properties: ['openDirectory' as const, 'createDirectory' as const]
    }
    const picked = await (window ? dialog.showOpenDialog(window, picking) : dialog.showOpenDialog(picking))
    if (picked.canceled || !picked.filePaths[0]) return null
    const target = path.join(picked.filePaths[0], 'mate', 'SKILL.md')
    if (existsSync(target) && (await readFile(target, 'utf8').catch(() => '')) !== skill) {
      const options = { type: 'question' as const, buttons: ['Cancel', 'Replace'], defaultId: 0, cancelId: 0, message: 'Replace the Mate skill that is there?', detail: target }
      const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
      if (response !== 1) return null
    }
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, skill)
    return target
  })

  // What is new is shown once after an update, and again when the reader asks from the menu.
  ipcMain.handle('news:get', (_event, force: boolean) => whatsNew(changelog, app.getVersion(), force === true))
  ipcMain.handle('news:seen', () => markSeen(app.getVersion()))
  ipcMain.handle('update:get', () => updateNow())
  ipcMain.handle('update:check', () => checkForUpdate())
  // Restarting stops nothing an agent is doing: that is asked when Mate quits, and Squirrel puts the update in then too.
  ipcMain.handle('update:install', () => {
    if (working() > 0) throw new Error('An agent is working. The update is put in when Mate quits, or restart when the work is done.')
    installUpdate()
  })

  setMenu()
  createWindow(null, contextFromArgv())
  startUpdates()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quitting while an agent works is the reader's call: let it finish, or stop it.
// `leaving`: it is decided, and the app goes. `finishing`: the windows are closed, and the app
// waits for the agents. The app stays, since what an agent changes is checked from here.
let leaving = false
let finishing = false

app.on('will-quit', dropPages)

app.on('before-quit', (event) => {
  if (!leaving && working() > 0) {
    event.preventDefault()
    void askAboutAgents()
    return
  }
  stopAllScripts()
  stopRelay()
  stopAllTurns()
})

async function askAboutAgents(): Promise<void> {
  const window = BrowserWindow.getFocusedWindow()
  const options = {
    type: 'question' as const,
    message: working() === 1 ? 'An agent is still working.' : 'Agents are still working.',
    detail:
      'Let it finish: Mate closes its windows and quits by itself when the work is done. What the agent changes is checked as always. If it asks before it does something, the answer is no.\n\n' +
      'Stop it: the turn is cut off, and the session says so when you open it again.',
    buttons: ['Let It Finish, Then Quit', 'Stop It and Quit', 'Cancel'],
    defaultId: 0,
    cancelId: 2
  }
  const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
  if (response === 2) return
  if (response === 0) {
    finishing = true
    attend(false)
    for (const each of BrowserWindow.getAllWindows()) each.close()
    await whenIdle()
    // The reader opened a window again meanwhile: they are back, and nothing quits.
    if (!finishing) return
  }
  leaving = true
  app.quit()
}

app.on('window-all-closed', () => {
  // With its windows closed to let an agent finish, the app is not done yet.
  if (process.platform !== 'darwin' && !finishing) app.quit()
})
