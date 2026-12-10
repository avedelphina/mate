import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { Agent } from './Agent'
import { BarButton } from './BarButton'
import { Boundary } from './Boundary'
import { Editor } from './Editor'
import { Palette, type Act } from './Palette'
import { propsOf } from '../../shared/records'
import { WordExport, type WordList } from './WordExport'
import { WhatsNew, type News } from './News'
import { sendKey, sends, useEnterSends } from './keys'
import { fileNamed } from '../../shared/named'
import { reviewableMarkdown } from '../../shared/reviewable'
import type { RecordRow } from '../../shared/records'
import { statusOf } from '../../shared/status'
import { tagPaths, tagsOf } from '../../shared/tags'
import { isPaged, isTwinned } from '../../shared/twin'
import { Pages } from './Pages'
import type { AssistState, DocumentView, FileView, Hit, Kind, Opened, Pane, Ran, Review } from './env'
import { History } from './History'
import { PullRequests } from './Pull'
import { hasProps, Properties } from './Properties'
import type { PropUse } from '../../shared/props'
import { Graph } from './Graph'
import { applyMeasure } from './measure'
import { applyTextSize } from './textSize'
import { Table } from './Table'
import { FOLDER_ICONS, isBuiltIn } from '../../shared/icons'
import { References } from './References'
import { referenceNamed, type Reference } from '../../shared/references'
import { Records } from './Records'
import { Question, type Judged } from './Question'
import { Rendered, type Passage } from './Rendered'
import { Settings, UpdateNotice } from './Settings'
import { Notes } from './Notes'
import { useTyping } from './Steering'
import { dropOn, fileIcon, folderPicture, Tree } from './Tree'
import { Tabs } from './Tabs'
import { Icon } from './Icon'
import { PaneBar } from './PaneBar'
import { Welcome } from './Welcome'
import { dropMenu, onRightClick, popMenu, type Item } from './menu'
import { resolveWiki } from '../../shared/wiki'
import { asked, filled } from '../../shared/run'
import './styles.css'

/** Electron wraps what a handler throws. The reader gets the sentence the handler wrote. */
function reason(caught: unknown, fallback: string): string {
  if (!(caught instanceof Error)) return fallback
  return caught.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
}

// ponytail: a fixed list. Make it a setting when someone wants their own.
const QUICK_NOTES = [
  { label: 'Unclear', text: 'This is unclear. Say it more plainly.' },
  { label: 'Source?', text: 'What is the source for this?' },
  { label: 'Example', text: 'Give an example.' },
  { label: 'Why?', text: 'Why this, and not the alternative?' }
]

const POPOVER_WIDTH = 360

/** A file or folder of a project that can be moved. What a project keeps for itself stays where it is. */
/** A file the table view shows: a CSV, a TSV or an Excel workbook. */
const isTable = (name: string) => /\.(csv|tsv|xlsx)$/i.test(name)

const movable = (path: string) =>
  !/^(draft|dropbox|panes|scripts|intents\.md|principles\.md)$/.test(path) && !/^(panes|scripts)\//.test(path) && !/\.(comments|notes)\.md$/i.test(path)

/** What a search hit is called, and what the margin says of a file that is only read. */
const KINDS: Record<Kind, { label: string; note: string }> = {
  shelf: { label: 'Shelf', note: 'The shelf: what is true now. It is read here. It changes only when a project publishes.' },
  draft: { label: 'Proposal', note: '' },
  project: { label: 'Steers', note: 'A file that steers: a project'+"'"+'s own, or the context'+"'"+'s, for every project that has none. It is read here, not reviewed.' },
  material: { label: 'Material', note: 'A file of its project that is not under review: what came in for the work, or was made in it. It is read here.' },
  context: { label: 'Context', note: 'A file of the whole context. It is read here, not reviewed.' },
  pane: { label: 'Pane', note: 'A pane of its project: what an agent gathered to show beside the document. It is not a source.' }
}

/**
 * A file that is not a document on the page: one that comes in from outside the context, or one of
 * the project that Mate cannot draw. `id` stands for a path the reader chose in the system dialog.
 * `inContext` is its path from the context folder, when it is in it.
 */
type Source = { name: string; where: string; id?: string; inContext?: string; markdown: boolean; folder?: boolean }

// How wide the rail and the margin may be. styles.css keeps the page at 320px or more, whatever these say.
const COLUMNS = {
  rail: { key: 'mate.rail', start: 240, min: 180, max: 480 },
  margin: { key: 'mate.margin', start: 360, min: 280, max: 1600 }
}

/**
 * The width of one column, as the reader left it. It is kept on this computer and belongs to the
 * window, not to a context: nothing in a folder says how wide a column is.
 */
function useColumn(which: keyof typeof COLUMNS) {
  const { key, start, min, max } = COLUMNS[which]
  const [width, setWidth] = useState(() => {
    const kept = Number(localStorage.getItem(key))
    return kept >= min && kept <= max ? kept : start
  })
  const set = (next: number) => {
    const fitted = Math.round(Math.min(max, Math.max(min, next)))
    setWidth(fitted)
    localStorage.setItem(key, String(fitted))
  }
  return [width, set] as const
}

/** The edge of a column. Drag it, or move it with the arrow keys. A double click puts the column back. */
function Divider(props: { which: keyof typeof COLUMNS; width: number; set: (width: number) => void }) {
  const { which, width, set } = props
  // The rail grows to the right, the margin to the left.
  const grow = which === 'rail' ? 1 : -1
  return (
    <div
      className="divider"
      role="separator"
      aria-orientation="vertical"
      aria-label={which === 'rail' ? 'Width of the list on the left' : 'Width of the margin on the right'}
      aria-valuenow={width}
      aria-valuemin={COLUMNS[which].min}
      aria-valuemax={COLUMNS[which].max}
      tabIndex={0}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) set(which === 'rail' ? event.clientX : window.innerWidth - event.clientX)
      }}
      onDoubleClick={() => set(COLUMNS[which].start)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') set(width + 16 * grow)
        if (event.key === 'ArrowLeft') set(width - 16 * grow)
      }}
    />
  )
}

function imagePath(documentPath: string, source: string): string | null {
  if (!source || source.startsWith('/') || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(source)) return null
  const encoded = source.split(/[?#]/, 1)[0]
  let clean: string
  try {
    clean = decodeURIComponent(encoded)
  } catch {
    return null
  }
  if (!clean || clean.includes('\\') || clean.includes('\0')) return null
  const base = documentPath.split('/').slice(0, -1)
  for (const part of clean.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (base.length === 0) return null
      base.pop()
    } else {
      base.push(part)
    }
  }
  return base.join('/')
}

export function App() {
  const [rail, setRail] = useColumn('rail')
  const [margin, setMargin] = useColumn('margin')
  const [contextDir, setContextDir] = useState<string | null>(null)
  const [projects, setProjects] = useState<string[]>([])
  const [view, setView] = useState<DocumentView | null>(null)
  const [anchor, setAnchor] = useState('')
  // Where the passage was selected, so a sentence that occurs twice is commented where it was picked.
  const [from, setFrom] = useState(0)
  const [text, setText] = useState('')
  // Null until the reader asks to suggest a replacement. Empty after that means: remove the passage.
  const [suggestion, setSuggestion] = useState<string | null>(null)
  // Where the menu sits, just under the selection, counted inside the scrolling page. Null when closed.
  const [popover, setPopover] = useState<{ left: number; top: number } | null>(null)
  // Null while the menu shows. Then what the reader picked from it, and the form is open.
  const [mode, setMode] = useState<'comment' | 'rewrite' | 'remove' | 'send' | null>(null)
  // The project a request goes to, while the reader writes it.
  const [sendTo, setSendTo] = useState('')
  const composing = mode !== null
  // The on-device model, on the machines that have one. See docs/architecture.md.
  const [assist, setAssist] = useState<AssistState | null>(null)
  const [drafting, setDrafting] = useState(false)
  // Counts the forms opened so far, so text the model wrote for a form that has closed is dropped.
  const form = useRef(0)
  const [active, setActive] = useState<string | null>(null)
  // The comment (and reply, by its place in the thread) whose words are being changed.
  const [editing, setEditing] = useState<{ id: string; reply?: number } | null>(null)
  const [query, setQuery] = useState('')
  // The tags the documents of the context name, with how many name each. Read from the index.
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([])
  // The tags each file of the open project names, and whether the tree shows the files under them.
  const [tagged, setTagged] = useState<Record<string, string[]>>({})
  const [byTag, setByTag] = useState(false)
  // The row of the tag view last pressed: a file is under each of its tags, and the one pressed is the one lit.
  const [tagRow, setTagRow] = useState<string | null>(null)
  // Null while nothing is being searched for, and the rail lists the projects.
  const [hits, setHits] = useState<Hit[] | null>(null)
  // A file that is not a draft, opened from the tree or from a search. It takes the page, and cannot
  // be commented. The project that is open stays open beside it.
  const [reading, setReading] = useState<FileView | null>(null)
  // A PDF or a Word file is read as its pages or as its text. The last choice is kept.
  const [paged, setPaged] = useState(() => localStorage.getItem('mate.pages') === '1')
  // A Word file of a context that is not trusted goes to LibreOffice only on a press for that file.
  const [askedPages, setAskedPages] = useState<string | null>(null)
  // Where the search matched in the open page.
  const [found, setFound] = useState<{ start: number; end: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Something that went well and is worth a line: a draft was published.
  const [notice, setNotice] = useState<string | null>(null)
  // The documents of the shelf, by their path from the shelf folder.
  const [shelf, setShelf] = useState<string[]>([])
  const [shelfOpen, setShelfOpen] = useState(false)
  // The name a draft is being published under, while the reader is choosing it. Null when they are not.
  const [publishing, setPublishing] = useState<string | null>(null)
  const [wordList, setWordList] = useState<WordList | null>(null)
  // The tags of the open document as the reader types them in the bar, comma between.
  const [tagging, setTagging] = useState<string | null>(null)
  // The file whose Properties menu is open, and what the context's documents use as fields, asked when it opens.
  const [propsOpen, setPropsOpen] = useState<string | null>(null)
  const [vocab, setVocab] = useState<PropUse[] | null>(null)
  // The margin shows the threads of the draft, the agent invited into the project, or one of its panes.
  const [tab, setTab] = useState('review')
  // A session that is not about a draft is a conversation, and the conversation may have the page.
  // Then the margin is free for a pane beside it.
  const [agentOnPage, setAgentOnPage] = useState(false)
  // Where the agent is drawn. Each is there only while its place is on show.
  const [pageSlot, setPageSlot] = useState<HTMLElement | null>(null)
  const [marginSlot, setMarginSlot] = useState<HTMLElement | null>(null)
  const [listSlot, setListSlot] = useState<HTMLElement | null>(null)
  // A session the reader picked from the list while another project was open. The agent opens it once that project is read.
  const [wantedSession, setWantedSession] = useState<string | null>(null)
  // The script that was last run, where its button is, and what it came to. `result` is null while it runs.
  const [ran, setRan] = useState<{ at: string; line: string; result: Ran | null } | null>(null)
  // A run button whose line leaves something open, such as {file}: what the reader is giving for each name.
  const [asking, setAsking] = useState<{ at: string; line: string; given: Record<string, string> } | null>(null)
  // Files the reader is deciding about: each leaves by one of the exits, or is let be.
  const [sources, setSources] = useState<Source[]>([])
  // The session that is open with the agent, when there is one. A pane can say something to it.
  const [sessionOpen, setSessionOpen] = useState<string | null>(null)
  // What a pane last said to the agent, shown on that pane until it is written again.
  const [said, setSaid] = useState<{ pane: string; words: string } | null>(null)
  // The draft as the reader is typing it. Null while the page is read and not written.
  const [typing, setTyping] = useState<string | null>(null)
  // The text the reader began from. A save is refused when the file holds another text by now.
  const based = useRef('')
  // A save that has not come back yet, and whether it went through. Whatever opens next waits for it.
  const saving = useRef<Promise<boolean>>(Promise.resolve(true))
  // The name of a new draft, while the reader is typing it in the rail. Null when they are not.
  const [naming, setNaming] = useState<string | null>(null)
  // The folder of the drafts a new draft goes into, while it is named. Empty for the place the project keeps its drafts.
  // With a slash first, a file of the project rather than a draft, and the folder counts from the project folder.
  const [namingIn, setNamingIn] = useState('')
  // A file the reader is moving by typing where, in the rail, from the palette. Null when they are not.
  const [moving, setMoving] = useState<{ from: string; to: string } | null>(null)
  // The pictures given to the folders of the open project, and the folder whose picture is being chosen with what is typed so far.
  const [folderIcons, setFolderIcons] = useState<Record<string, string>>({})
  const [iconing, setIconing] = useState<{ folder: string; value: string } | null>(null)
  // The folders the reader pinned above the files of the project.
  const [pins, setPins] = useState<string[]>([])
  // "Chat about this file" was pressed: the Agent tab starts a session and clears this.
  const [freshChat, setFreshChat] = useState(false)
  useEffect(() => {
    applyMeasure()
    applyTextSize()
  }, [])
  // The file being given another name in the tree, and the name typed so far.
  const [renamingFile, setRenamingFile] = useState<{ from: string; name: string } | null>(null)
  // The name or path of a new folder, while the reader is typing it in the rail. Null when they are not.
  const [making, setMaking] = useState<string | null>(null)
  // The address of a page while it is typed, and whether Firecrawl has it yet. Null when no one is adding a link.
  const [linking, setLinking] = useState<{ link: string; busy: boolean } | null>(null)
  // What is being opened, once it takes long enough to say so.
  const [opening, setOpening] = useState<string | null>(null)
  // The templates of the context, read when a draft is being named, and the one chosen. None is a blank draft.
  const [templates, setTemplates] = useState<string[]>([])
  const [projectTemplates, setProjectTemplates] = useState<string[]>([])
  const [projectTemplate, setProjectTemplate] = useState('')
  const [template, setTemplate] = useState('')
  // The name of a project that is being started, while the reader types it.
  const [founding, setFounding] = useState<string | null>(null)
  // The context or the open project being given a new name, while the reader types it.
  const [renaming, setRenaming] = useState<{ what: 'context' | 'project'; name: string } | null>(null)
  // The project the open one is to be moved into, while the reader chooses. Null when they are not moving it.
  const [moveProjectInto, setMoveProjectInto] = useState<{ into: string } | null>(null)
  // A context renamed in another window is followed here.
  useEffect(() => window.mate.onMoved((opened) => take(opened)), [])
  // The files of the context outside the shelf and the projects: its dropbox, and whatever else is in it.
  const [loose, setLoose] = useState<string[]>([])
  // How many PDF and Word files are still to be read, so that search finds them. A search is made again when they are.
  const [readingLeft, setReadingLeft] = useState(0)
  useEffect(() => window.mate.onReading(setReadingLeft), [])
  // The passages closest in meaning to the search, and how many files are still to be given their meaning.
  const [close, setClose] = useState<{ missing: string | null; hits: Hit[] } | null>(null)
  // A question on the page: the passages closest to it in meaning, whole. `found` is null while they are looked for.
  // `query` is what is searched for, `keep` what of the passages may be shown: the heading may say it otherwise.
  const [inquiry, setInquiry] = useState<{
    question: string
    query: string
    keep: (hit: Hit) => boolean
    leave?: { path: string; start: number; end: number }
    found: { missing: string | null; hits: Hit[] } | null
  } | null>(null)
  useEffect(() => setInquiry(null), [contextDir])
  useEffect(() => {
    setTidied(null)
    if (!contextDir) return setTidy(false)
    window.mate.cleanupHint().then(setTidy, () => setTidy(false))
  }, [contextDir])
  // What the reader's endpoint picked of the passages, for the question on the page, and whether it may be asked here.
  const [judged, setJudged] = useState<(Judged & { for: string }) | null>(null)
  const [judgeHost, setJudgeHost] = useState<string | null>(null)
  // The settings page, in the center like a question. Settings… in the app menu opens it.
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openSettings = () => {
    setInquiry(null)
    setHistoryPath(null)
    setPullsOpen(false)
    setRecordsOpen(false)
    setSettingsOpen(true)
  }
  // The history of the open file, in the center like the settings. Its path from the context.
  const [historyPath, setHistoryPath] = useState<string | null>(null)
  // The pull requests of the open project, in the center like the history, and the one it is checked out on.
  const [pullsOpen, setPullsOpen] = useState(false)
  // The records of the open project (documents that name an id), in the center like the pull requests, and what each ID in a text opens.
  // What takes the middle of the window in place of a document: the records of the project, or the graph of links.
  const [centre, setCentre] = useState<'records' | 'graph' | 'references' | 'table' | null>(null)
  // The table of the project the table view shows, by its path from the project.
  const [tablePath, setTablePath] = useState('')
  const recordsOpen = centre === 'records'
  const graphOpen = centre === 'graph'
  const referencesOpen = centre === 'references'
  const setRecordsOpen = (open: boolean) => setCentre(open ? 'records' : null)
  const [recordSet, setRecordSet] = useState<{ records: RecordRow[]; refs: Record<string, string>; kinds: Record<string, Record<string, string[]>> }>({ records: [], refs: {}, kinds: {} })
  const [review, setReview] = useState<Review | null>(null)
  // Whether the reader trusts the open context: git is asked for a file's history only there.
  const [trustedHere, setTrustedHere] = useState(false)
  useEffect(() => window.mate.onSettings(openSettings), [])
  // After an update, what changed. The menu asks for it again.
  const [news, setNews] = useState<News | null>(null)
  const enterKey = useEnterSends()
  useEffect(() => {
    window.mate.whatsNew(false).then(setNews, () => {})
    return window.mate.onNews(() => void window.mate.whatsNew(true).then(setNews, () => {}))
  }, [])
  useEffect(() => {
    window.mate.isTrusted().then(setTrustedHere, () => setTrustedHere(false))
  }, [contextDir, view?.project, settingsOpen])
  const [mindingLeft, setMindingLeft] = useState(0)
  useEffect(() => window.mate.onMinding(setMindingLeft), [])
  useEffect(() => {
    if (!contextDir || !query.trim()) return setClose(null)
    let current = true
    // A little later than the words: the question is given a vector first.
    const timer = setTimeout(() => {
      window.mate.searchMeaning(query).then(
        (next) => current && setClose(next),
        () => current && setClose(null)
      )
    }, 350)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [contextDir, query, mindingLeft === 0])
  // What the open folder still lacks: the shape of a context, and a git repository around it.
  const [lacks, setLacks] = useState({ shape: false, git: false })
  // The list of the palette while it is open: what the window could go to or do when it was opened.
  const [palette, setPalette] = useState<Act[] | null>(null)
  // A commit the reader is putting into words: how many files it would take, and the words so far.
  const [committing, setCommitting] = useState<{ files: number; words: string } | null>(null)
  // Files of comments older versions left beside files in the projects, and what came of the last clean-up.
  const [tidy, setTidy] = useState(false)
  const [tidied, setTidied] = useState<string | null>(null)
  // What came of the last commit, or why there was none.
  const [committed, setCommitted] = useState<string | null>(null)
  // The panes of the open project as last seen, to notice one that has just been written.
  const seenPanes = useRef<{ project: string; written: Record<string, number> } | null>(null)
  // Panes written while the reader was in the conversation in the margin. Their tabs are marked, not opened.
  const [fresh, setFresh] = useState<string[]>([])
  const page = useRef<HTMLDivElement>(null)
  const floating = useRef<HTMLDivElement>(null)

  const project = view?.project
  const file = view?.file ?? null
  const imageDocumentPath = reading
    ? reading.path
    : file && project
      ? `projects/${project}/${view?.draftsIn ?? ''}${file}`
      : null
  const loadImage = useCallback(
    (source: string) => {
      const resolved = imageDocumentPath === null ? null : imagePath(imageDocumentPath, source)
      return resolved === null ? Promise.reject(new Error('That image path is not local to this document.')) : window.mate.readPicture(resolved)
    },
    [imageDocumentPath]
  )
  // The tags of the document on the page are in its front matter, so they are the file's, and not kept anywhere else.
  const shownTags = !contextDir ? '' : reading ? (reading.path.toLowerCase().endsWith('.md') ? reading.text : '') : file !== null && file.toLowerCase().endsWith('.md') ? (view?.text ?? '') : ''
  useEffect(() => {
    if (!contextDir) return setTags([])
    let current = true
    window.mate.contextTags().then((next) => current && setTags(next), () => {})
    return () => {
      current = false
    }
  }, [contextDir, view?.text, reading?.text])
  useEffect(() => {
    if (!project) return setTagged({})
    let current = true
    window.mate.projectTags(project).then((next) => current && setTagged(next), () => {})
    return () => {
      current = false
    }
  }, [project, view?.text, reading?.text])
  // The places outside the context that agents are told of, and the one whose card a [[link]] to it has opened.
  const [references, setReferences] = useState<(Reference & { there: boolean })[]>([])
  const [referenceCard, setReferenceCard] = useState<string | null>(null)
  useEffect(() => {
    if (!contextDir) return setReferences([])
    let current = true
    window.mate.referenceList().then((next) => current && setReferences(next), () => {})
    return () => {
      current = false
    }
  }, [contextDir])
  // Every file of the context by its path, for [[name]] to find a file in any project or on the shelf.
  const [allPaths, setAllPaths] = useState<string[]>([])
  useEffect(() => {
    if (!contextDir) return setAllPaths([])
    let current = true
    window.mate.contextPaths().then((next) => current && setAllPaths(next), () => {})
    return () => {
      current = false
    }
  }, [contextDir, project, view?.files.length, shelf.length])
  useEffect(() => {
    if (!project) return setRecordSet({ records: [], refs: {}, kinds: {} })
    let current = true
    window.mate.projectRecords(project).then((next) => current && setRecordSet(next), () => {})
    return () => {
      current = false
    }
  }, [project, view?.text, view?.files.length, reading?.text])
  const readingPath = reading?.path
  // The open file, when it is the intents or the principles of the open project: the reader can type those.
  const steering = view && readingPath ? (['intents', 'principles'] as const).find((name) => readingPath === `projects/${view.project}/${name}.md` || readingPath === `${name}.md`) ?? null : null
  const steerPage = useTyping((base, text) => (steering ? steer(steering, base, text) : Promise.resolve()))
  useEffect(() => steerPage.cancel(), [readingPath])

  // The pull request the open project is checked out on is read from its files. The forge is not asked.
  useEffect(() => {
    setPullsOpen(false)
    setRecordsOpen(false)
    if (!project) return setReview(null)
    let current = true
    window.mate.reviewing(project).then((next) => current && setReview(next), () => current && setReview(null))
    return () => {
      current = false
    }
  }, [project])

  // A window opened from another starts in that window's context.
  useEffect(() => {
    void window.mate.currentContext().then((opened) => opened && take(opened))
  }, [])

  // With two windows open, the Window menu and the task switcher need to tell them apart.
  useEffect(() => {
    const page = readingPath?.split('/').pop() ?? file
    document.title = page ? `${page} · ${project ?? 'Mate'}` : (project ?? 'Mate')
  }, [project, file, readingPath])

  // The file is the document. It may have been edited or pulled while the window was in the background.
  useEffect(() => {
    if (!project && !readingPath) return
    let current = true
    const reload = () => {
      if (project) window.mate.openProject(project, file ?? undefined).then((next) => current && setView(next), () => {})
      if (readingPath) window.mate.readFile(readingPath).then((next) => current && setReading(next), () => {})
    }
    window.addEventListener('focus', reload)
    // An agent may have written the draft or a pane. Show what the files hold now.
    const unhear = window.mate.onSession((session) => {
      if (session.project === project && !session.running) reload()
    })
    return () => {
      current = false
      window.removeEventListener('focus', reload)
      unhear()
    }
  }, [project, file, readingPath])

  // The shelf and the other files of the context are listed with it, and again when the window is come back to.
  useEffect(() => {
    if (!contextDir) return (setShelf([]), setLoose([]))
    const list = () =>
      Promise.all([window.mate.listShelf().then(setShelf, () => setShelf([])), window.mate.listContextFiles().then(setLoose, () => setLoose([]))])
    void list()
    window.addEventListener('focus', list)
    return () => window.removeEventListener('focus', list)
  }, [contextDir])

  useEffect(() => {
    if (!contextDir || !query.trim()) return setHits(null)
    let current = true
    const timer = setTimeout(() => {
      window.mate.searchContext(query).then(
        (next) => current && setHits(next),
        () => current && setHits([])
      )
    }, 150)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [contextDir, query, readingLeft === 0])

  // A pane that has just been written is put on show: the agent made it for the reader to see.
  useEffect(() => {
    if (!view) return
    const written = Object.fromEntries(view.panes.map((each) => [each.name, each.written]))
    const before = seenPanes.current?.project === view.project ? seenPanes.current.written : null
    seenPanes.current = { project: view.project, written }
    // The project has just been opened: nothing in it is news.
    if (!before) return setFresh([])
    const news = view.panes.filter((each) => before[each.name] !== each.written).map((each) => each.name)
    if (news.length === 0) return
    setSaid((now) => (now && news.includes(now.pane) ? null : now))
    // Not when that would take the conversation away from the reader. Then the tab is marked instead.
    // A pane the reader closed comes back when an agent writes it again. One that is beside the margin is already on show.
    if (layout.closed.some((name) => news.includes(name))) setLayout({ closed: layout.closed.filter((name) => !news.includes(name)) })
    const toShow = news.filter((name) => !layout.beside.includes(name))
    if (toShow.length === 0) return
    if ((tab === 'agent' || tab === 'sessions') && !agentOnPage) setFresh((marked) => [...new Set([...marked, ...toShow])])
    else setTab(`pane:${toShow[toShow.length - 1]}`)
  }, [view])

  useEffect(() => {
    if (found) document.querySelector('mark.found')?.scrollIntoView({ block: 'center' })
  }, [found, view, reading])

  // The passage and its thread are shown together, whichever one was clicked.
  useEffect(() => {
    if (active === null) return
    for (const element of document.querySelectorAll(`[data-threads~="${CSS.escape(active)}"]`)) {
      element.scrollIntoView({ block: 'nearest' })
    }
  }, [active])

  // The menu opens under the selection, which may be at the bottom edge of the window.
  useEffect(() => {
    if (popover) floating.current?.scrollIntoView({ block: 'nearest' })
  }, [popover, composing])

  useEffect(() => {
    if (!popover) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && clearComment()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [popover])

  function clearComment() {
    setAnchor('')
    setText('')
    setSuggestion(null)
    setPopover(null)
    setMode(null)
    form.current += 1
  }

  function compose(next: 'comment' | 'rewrite' | 'remove' | 'send') {
    setSuggestion(next === 'rewrite' ? anchor : next === 'remove' ? '' : null)
    if (next === 'send') setSendTo((now) => (projects.includes(now) && now !== project ? now : (projects.find((each) => each !== project) ?? '')))
    setMode(next)
    // Asked each time: the model may have become ready since the window opened.
    window.mate.checkAssist().then(setAssist, () => setAssist(null))
  }

  /** Send the selected passage and a note to another project, as a request in its dropbox. The system asks first. */
  async function sendRequest() {
    if (!project || !sendTo || !anchor) return
    setError(null)
    try {
      const sent = await window.mate.sendToProject(project, noteTarget ?? '', sendTo, anchor, text)
      if (!sent) return
      setNotice(`Sent to ${sendTo}, as ${sent.split('/').pop()} in its dropbox.`)
      // The sender keeps a line about it in the note beside the file.
      if (noteTarget) void window.mate.readNote(project, noteTarget).then(setFileNote, () => {})
      clearComment()
    } catch (caught) {
      setError(reason(caught, 'Could not send it.'))
    }
  }

  /** Let the on-device model write the replacement or the note. The reader still has to add it. */
  async function draft() {
    const asked = form.current
    setError(null)
    setDrafting(true)
    try {
      const written = await window.mate.runAssist(mode === 'rewrite' ? 'rewrite' : 'note', anchor, text)
      if (form.current !== asked) return
      if (mode === 'rewrite') setSuggestion(written)
      else setText(written)
    } catch (caught) {
      setError(reason(caught, 'The assist could not write that.'))
    } finally {
      setDrafting(false)
    }
  }

  /** What main says of the open context, as it is now. */
  function take(opened: Opened) {
    setContextDir(opened.dir)
    setProjects(opened.projects)
    setLacks({ shape: !opened.shaped, git: !opened.tracked })
  }

  function enter(opened: Opened | null) {
    if (!opened) return
    take(opened)
    setView(null)
    setReading(null)
    setQuery('')
    setFounding(null)
    setCommitting(null)
    setCommitted(null)
  }

  const files = (count: number) => (count === 1 ? '1 file' : `${count} files`)

  /** The reader asks to take Mate's files out of the projects. The system asks them to be sure. */
  async function cleanUpProjects() {
    setError(null)
    if (!(await leaveEditor())) return
    try {
      const said = await window.mate.cleanUp()
      if (said === null) return
      setTidied(said)
      setTidy(false)
      if (view) await window.mate.openProject(view.project, view.file ?? undefined).then(setView, () => {})
    } catch (caught) {
      setError(reason(caught, 'Could not clean up the projects.'))
    }
  }

  /** The reader goes to commit. How much there is to commit is asked now, so it is never an old number. */
  async function startCommit() {
    setError(null)
    setCommitted(null)
    if (!(await leaveEditor())) return
    try {
      const count = await window.mate.countChanges()
      if (count === 0) setCommitted('Nothing has changed since the last commit.')
      else setCommitting({ files: count, words: '' })
    } catch (caught) {
      setError(reason(caught, 'Could not ask git what has changed.'))
    }
  }

  async function commit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!committing?.words.trim()) return
    try {
      const count = await window.mate.commit(committing.words)
      setCommitting(null)
      setCommitted(`Committed ${files(count)}.`)
    } catch (caught) {
      setError(reason(caught, 'Git did not commit.'))
    }
  }

  async function openContext() {
    setError(null)
    enter(await window.mate.openContext())
  }

  /** Back to the window that lists the contexts opened last, with the file picker one button away. The one just left is the first of them. */
  async function chooseContext() {
    setError(null)
    if (!(await leaveEditor())) return
    setContextDir(null)
    setProjects([])
    setView(null)
    setReading(null)
    setQuery('')
    setFounding(null)
    setCommitting(null)
    setCommitted(null)
  }

  async function reopenContext(dir: string) {
    setError(null)
    try {
      enter(await window.mate.reopenContext(dir))
    } catch (caught) {
      setError(reason(caught, 'Could not open that context.'))
    }
  }

  async function newContext() {
    setError(null)
    try {
      enter(await window.mate.newContext())
    } catch (caught) {
      setError(reason(caught, 'Could not start the context.'))
    }
  }

  /** The tour: a small context that is the tutorial, copied where the reader says, and opened. */
  async function takeTour() {
    setError(null)
    try {
      enter(await window.mate.startTour())
    } catch (caught) {
      setError(reason(caught, 'Could not copy the tour.'))
    }
  }
  useEffect(() => window.mate.onTour(() => void takeTour()))

  /** Make the open folder a context, or start a git repository for it. Either is what the reader pressed. */
  async function settle(how: () => Promise<Opened>, failed: string) {
    setError(null)
    try {
      take(await how())
    } catch (caught) {
      setError(reason(caught, failed))
    }
  }

  /** Give the open project, or the context, its intents or its principles: a starting file, opened on the page to write in. */
  async function giveSteering(scope: 'project' | 'context', name: 'intents.md' | 'principles.md') {
    if (!view) return
    setError(null)
    try {
      if ((await window.mate.readSteeringFile(scope, view.project, name)) === '') {
        await window.mate.writeSteeringFile(scope, view.project, name, '', `# ${name === 'intents.md' ? 'Intents' : 'Principles'}\n\n`)
        // What steers the open project may be what was written, so the project is read again.
        setView(await window.mate.openProject(view.project, view.file ?? undefined))
        setLoose(await window.mate.listContextFiles())
      }
      void read(scope === 'context' ? name : `projects/${view.project}/${name}`)
    } catch (caught) {
      setError(reason(caught, 'Could not start that file.'))
    }
  }

  /** Give the context, or the open project, the name the reader typed. Its folder is renamed in place. */
  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!renaming?.name.trim() || !(await leaveEditor())) return
    try {
      if (renaming.what === 'context') take(await window.mate.renameContext(renaming.name))
      else if (view) {
        const { made, context } = await window.mate.renameProject(view.project, renaming.name)
        take(context)
        await openProject(made)
      }
      setRenaming(null)
      setError(null)
    } catch (caught) {
      setError(reason(caught, 'Could not rename it.'))
    }
  }

  /** Make the dropbox of the open project, where uploads for an agent go to be filed. */
  async function addProjectDropbox() {
    if (!view) return
    await change(() => window.mate.addDropbox(view.project), 'Could not add the dropbox.')
  }

  /** Move the open project into another one of the context. The system asks before anything moves. */
  async function moveProjectNow() {
    if (!view || !moveProjectInto?.into || !(await leaveEditor())) return
    const from = view.project
    try {
      const done = await window.mate.moveProject(from, moveProjectInto.into)
      setMoveProjectInto(null)
      if (done === null) return
      take(done.context)
      await openProject(done.into)
      setError(null)
      setCommitted(`Moved ${from} into ${done.into}.${done.removed > 0 ? ` ${done.removed} ${done.removed === 1 ? 'repository was' : 'repositories were'} removed.` : ''}`)
    } catch (caught) {
      setError(reason(caught, 'Could not move the project.'))
    }
  }

  const moveIntoForm = () => (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void moveProjectNow()
      }}
    >
      <select aria-label="Project to move into" value={moveProjectInto?.into ?? ''} onChange={(event) => setMoveProjectInto({ into: event.target.value })}>
        <option value="">Move into…</option>
        {projects.filter((each) => each !== view?.project).map((each) => (
          <option key={each} value={each}>{each}</option>
        ))}
      </select>
      <button className="primary" disabled={!moveProjectInto?.into}>Move</button>
      <button type="button" className="quiet" onClick={() => setMoveProjectInto(null)}>Cancel</button>
    </form>
  )

  const renameField = (label: string) =>
    renaming && (
      <form onSubmit={rename}>
        <input
          autoFocus
          value={renaming.name}
          aria-label={label}
          onChange={(event) => setRenaming({ ...renaming, name: event.target.value })}
          onKeyDown={(event) => event.key === 'Escape' && setRenaming(null)}
          onBlur={() => setRenaming(null)}
        />
      </form>
    )

  /** Bring in a folder the reader has, often a repository, as a project. The system asks which, and asks again before it is moved. */
  async function importProject() {
    setError(null)
    if (!(await leaveEditor())) return
    try {
      const brought = await window.mate.importProject()
      if (!brought) return
      take(brought.context)
      await openProject(brought.made)
    } catch (caught) {
      setError(reason(caught, 'Could not bring it in.'))
    }
  }

  async function newProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!founding?.trim() || !(await leaveEditor())) return
    try {
      const { made, context } = await window.mate.createProject(founding, projectTemplate)
      setFounding(null)
      take(context)
      await openProject(made)
    } catch (caught) {
      setError(reason(caught, 'Could not start the project.'))
    }
  }

  /** What was typed is saved before the page shows something else. A save that failed keeps the page, once. */
  async function leaveEditor(): Promise<boolean> {
    const saved = await saving.current
    saving.current = Promise.resolve(true)
    if (saved) setTyping(null)
    return saved
  }

  /** Begin to type in the draft on the page. */
  function edit() {
    if (!view || file === null) return
    clearComment()
    based.current = view.text
    setTyping(view.text)
    setTab('preview')
  }

  /** Write what was typed into the file. Nothing is written when nothing was typed. */
  function save(): Promise<boolean> {
    if (typing === null || !project || file === null || typing === based.current) return saving.current
    const [inProject, inFile, text] = [project, file, typing]
    saving.current = window.mate.writeDraft(inProject, inFile, based.current, text).then(
      (next) => {
        based.current = next.text
        setError(null)
        setView((now) => (now?.project === inProject && now.file === inFile ? next : now))
        // The file may end with a line break the reader did not type. What they typed since is not touched.
        setTyping((now) => (now === text ? next.text : now))
        return true
      },
      (caught) => {
        setError(reason(caught, 'Could not save the document.'))
        return false
      }
    )
    return saving.current
  }

  useEffect(() => setTagging(null), [project, file])
  useEffect(() => setPropsOpen(null), [project, file])
  useEffect(() => {
    if (!project) return setFolderIcons({})
    let current = true
    window.mate.folderIcons(project).then((next) => current && setFolderIcons(next), () => {})
    return () => {
      current = false
    }
  }, [project, view?.folders.length])
  useEffect(() => setIconing(null), [project])
  useEffect(() => {
    if (!project) return setPins([])
    let current = true
    window.mate.pinnedFolders(project).then((next) => current && setPins(next), () => {})
    return () => {
      current = false
    }
  }, [project])
  async function pinFolder(folder: string, pinned: boolean) {
    if (!project) return
    try {
      setPins(await window.mate.pinFolder(project, folder, pinned))
      setError(null)
    } catch (caught) {
      setError(reason(caught, 'Could not pin the folder.'))
    }
  }
  /** Give a folder a picture, or with `null` take it off. */
  async function giveIcon(folder: string, icon: string | null) {
    if (!project) return
    try {
      setFolderIcons(await window.mate.setFolderIcon(project, folder, icon))
      setIconing(null)
      setError(null)
    } catch (caught) {
      setError(reason(caught, 'Could not change the icon.'))
    }
  }
  useEffect(() => {
    if (propsOpen === null) return
    let current = true
    window.mate.contextProps().then((next) => current && setVocab(next), () => {})
    return () => {
      current = false
    }
  }, [propsOpen])

  /** Show the row of fields with the menu of what can be added open. */
  const openProps = () => setPropsOpen(file)

  /** What the repository's build tool builds for the open file: the project it is in, or the review it is. Null when it builds nothing of it. */
  const buildTarget =
    view?.files.includes('tools/build-docs.sh') && file !== null && !reading
      ? (/^projects\/([^/_][^/]*)\//.exec(`${view.draftsIn}${file}`)?.[0].slice(0, -1) ??
        (/^reviews\/[^/_][^/]*\.md$/i.test(`${view.draftsIn}${file}`) ? `${view.draftsIn}${file}` : null))
      : null

  /** Build the Word file of a project or a review of a repository made from the template, and show it. */
  async function build(target: string) {
    if (!project) return
    setNotice(null)
    try {
      const built = await window.mate.buildDocuments(project, target)
      setNotice(built.built.length > 0 ? `Built ${built.built.join(', ')}.` : 'The tool built nothing.')
      if (built.built[0]) void window.mate.revealFile(`projects/${project}/${built.built[0]}`).catch(() => {})
      setError(null)
    } catch (caught) {
      setError(reason(caught, 'Could not build that.'))
    }
  }

  /** Write the tags typed in the bar into the front matter of the open document. */
  async function saveTags(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!project || file === null || tagging === null) return
    try {
      setView(await window.mate.setTags(project, file, tagging.split(',')))
      setTagging(null)
      setError(null)
    } catch (caught) {
      setError(reason(caught, 'Could not write the tags.'))
    }
  }

  /** Publish the drafts under a folder, named by their paths. Main asks the reader once, for all of them. */
  async function publishFolder(folder: string) {
    if (!project) return
    try {
      const done = await window.mate.publishFolder(project, folder)
      if (!done) return
      setError(null)
      setNotice(`Published ${done.done} ${done.done === 1 ? 'document' : 'documents'}.${done.failed.length > 0 ? ` ${done.failed.length} failed: ${done.failed.slice(0, 3).join(', ')}.` : ''}`)
      setShelf(await window.mate.listShelf())
      setShelfOpen(true)
    } catch (caught) {
      setError(reason(caught, 'Could not publish the folder.'))
    }
  }

  /** Publish the draft on the page under the name the reader chose. Main asks them once more, by name. */
  async function publishDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!project || file === null || !publishing?.trim() || !(await save())) return
    try {
      const done = await window.mate.publishDraft(project, file, publishing)
      if (!done) return
      setError(null)
      setPublishing(null)
      setNotice(`Published as ${done.path}.${done.replaced ? ' The document that was there is kept as history.' : ''}`)
      setShelf(await window.mate.listShelf())
    } catch (caught) {
      setError(reason(caught, 'Could not publish the document.'))
    }
  }

  /**
   * Make the document on the page a draft of the open project. One of the shelf is copied, and the shelf
   * keeps its own. One of a dropbox is moved: it leaves the dropbox.
   */
  async function takeDown() {
    if (!view || !reading) return
    try {
      const taken = await (reading.kind === 'shelf' ? window.mate.takeDown : window.mate.pullIn)(view.project, reading.path)
      setError(null)
      setReading(null)
      setView(taken)
    } catch (caught) {
      setError(reason(caught, 'Could not take that document down.'))
    }
  }

  useEffect(() => {
    if (naming === null) return
    setTemplate('')
    window.mate.listTemplates().then(setTemplates, () => setTemplates([]))
  }, [naming === null])

  useEffect(() => {
    if (founding === null) return
    setProjectTemplate('')
    window.mate.listProjectTemplates().then(setProjectTemplates, () => setProjectTemplates([]))
  }, [founding === null])

  async function newDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!project || !naming?.trim() || !(await leaveEditor())) return
    try {
      const made = namingIn.startsWith('/') ? await window.mate.createFile(project, naming, namingIn) : await window.mate.createDraft(project, naming, namingIn, template || undefined)
      setError(null)
      setNaming(null)
      setNamingIn('')
      setReading(null)
      setAgentOnPage(false)
      setView(made)
      // A new draft is there to be written.
      based.current = made.text
      setTyping(made.text)
    } catch (caught) {
      setError(reason(caught, 'Could not start the document.'))
    }
  }

  /** The name a draft is offered under on the shelf: its project, then its own path. Two projects do not replace each other's documents by accident. */
  const publishName = (draft: string) => `${project ?? ''}/${draft}`.replace(/^\//, '')

  /** A web page becomes a draft of the open project. The wait can be long, so the field stays, shut, until it is done. */
  async function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!view || !linking?.link.trim() || linking.busy || !(await leaveEditor())) return
    setNotice(null)
    setLinking({ ...linking, busy: true })
    try {
      const made = await window.mate.addLink(view.project, linking.link)
      setLinking(null)
      setError(null)
      setNotice(`Added ${made.file ?? 'the page'} from ${new URL(linking.link.trim()).host}.`)
      setReading(null)
      setAgentOnPage(false)
      setView(made)
    } catch (caught) {
      setLinking({ ...linking, busy: false })
      setError(reason(caught, 'Could not fetch that page.'))
    }
  }

  async function newFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!project || !making?.trim()) return
    try {
      const made = await window.mate.makeFolder(project, making)
      setError(null)
      setMaking(null)
      // Only the tree changes. The page stays on what the reader had.
      setView((now) => (now ? { ...now, files: made.files, folders: made.folders } : made))
    } catch (caught) {
      setError(reason(caught, 'Could not make the folder.'))
    }
  }

  /** Give a file of the open project another name, and follow it if it is on the page. The dialog of the system asks when links must change. */
  async function renameFileTo(from: string, name: string) {
    if (!project || !view || !(await leaveEditor())) return
    const onPage = inTree
    try {
      const done = await window.mate.renameFile(project, from, name)
      if (!done) return
      setError(null)
      setView(done.view)
      setNotice(done.changed > 0 ? `Renamed. ${done.changed === 1 ? 'One document' : `${done.changed} documents`} now link to the new name.` : null)
      if (onPage === from) {
        const draft = done.to.startsWith(done.view.draftsIn) ? done.to.slice(done.view.draftsIn.length) : null
        if (draft !== null && done.view.drafts.includes(draft)) void openProject(project, draft)
        else if (isTwinned(done.to) || (/\.md$/i.test(done.to) && !reviewableMarkdown(done.to))) void read(`projects/${project}/${done.to}`)
        else void openText(/\.md$/i.test(done.to) ? `/${done.to}` : done.to)
      }
    } catch (caught) {
      setError(reason(caught, 'Could not rename that.'))
    }
  }

  /**
   * Move a file or a folder of the open project into another folder of it, and follow it if it is the
   * one on the page. Where it lands decides what it is: in the drafts it is a draft, and out of them it is not.
   */
  async function moveTo(from: string, to: string) {
    if (!project || !view || !(await leaveEditor())) return
    const onPage = inTree
    try {
      const next = await window.mate.moveFile(project, from, to)
      setError(null)
      setView(next)
      const name = from.split('/').pop()!
      const inDrafts = (path: string) => next.draftsIn !== '' && path.startsWith(next.draftsIn)
      const landed = [to, name].filter(Boolean).join('/')
      if (inDrafts(from) !== inDrafts(landed)) {
        setNotice(inDrafts(landed) ? `${name} is under review now, and can be published.` : `${name} is material now. It is reviewed as before, but it cannot be published.`)
      }
      if (onPage && (onPage === from || onPage.startsWith(`${from}/`))) {
        const now = `${landed}${onPage.slice(from.length)}`
        const draft = now.startsWith(next.draftsIn) ? now.slice(next.draftsIn.length) : null
        if (draft !== null && next.drafts.includes(draft)) void openProject(project, draft)
        else if (isTwinned(now) || (/\.md$/i.test(now) && !reviewableMarkdown(now))) void read(`projects/${project}/${now}`)
        else void openText(/\.md$/i.test(now) ? `/${now}` : now)
      }
    } catch (caught) {
      setError(reason(caught, 'Could not move that.'))
    }
  }

  /** Say what is being opened when it takes a moment: a file a sync service keeps in the cloud is fetched first. */
  async function whileOpening<T>(what: string, work: Promise<T>): Promise<T> {
    const slow = setTimeout(() => setOpening(what), 300)
    try {
      return await work
    } finally {
      clearTimeout(slow)
      setOpening((now) => (now === what ? null : now))
    }
  }

  async function openProject(name: string, draft?: string) {
    if (!(await leaveEditor())) return
    dropCards()
    setPullsOpen(false)
    setRecordsOpen(false)
    setError(null)
    setNotice(null)
    setPublishing(null)
    setActive(null)
    setReading(null)
    setFound(null)
    clearComment()
    try {
      const next = await whileOpening(draft ?? name, window.mate.openProject(name, draft))
      setView(next)
      // A project with no draft has nothing to review, so its page goes to the conversation.
      setAgentOnPage(next.drafts.length === 0)
    } catch (caught) {
      // The page must not keep showing another project's draft under this one's name.
      setView(null)
      setError(reason(caught, 'Could not open the project.'))
    }
  }

  /** Put a file on the page to be read, not reviewed. `path` is counted from the context folder. */
  async function read(path: string) {
    if (!(await leaveEditor())) return
    dropCards(path)
    setPullsOpen(false)
    setRecordsOpen(false)
    setAgentOnPage(false)
    setNotice(null)
    setPublishing(null)
    setError(null)
    setActive(null)
    setFound(null)
    clearComment()
    try {
      setReading(await whileOpening(path.split('/').pop() ?? path, window.mate.readFile(path)))
    } catch (caught) {
      setReading(null)
      setError(reason(caught, 'Could not open that file.'))
    }
  }

  /**
   * A file of the project that is not markdown, picked in the tree. If it is text, such as a CSV or
   * an XML config, it opens for review like a draft, its comments kept beside it: main tells text by
   * its bytes. Any other gets its card, with what can be done with it.
   */
  async function openText(path: string) {
    if (!view) return
    const project = view.project
    if (!(await leaveEditor())) return
    dropCards()
    try {
      const next = await whileOpening(path.split('/').pop() ?? path, window.mate.openProject(project, path))
      setPullsOpen(false)
      setRecordsOpen(false)
      setError(null)
      setNotice(null)
      setPublishing(null)
      setActive(null)
      setReading(null)
      setFound(null)
      clearComment()
      setView(next)
    } catch {
      setSources([{ name: path.split('/').pop()!, where: path, inContext: `projects/${project}/${path}`, markdown: false }])
    }
  }

  /** The open document's path from the context: a draft where its project keeps drafts, a text file where it lies. */
  const documentPath = () => (view && file !== null ? `projects/${view.project}/${outside ? file.replace(/^\//, '') : `${view.draftsIn}${file}`}` : null)

  /** Open the document in the reader's editor, at the active comment, else at the selection, else at its top. */
  async function openInEditor() {
    const where = documentPath()
    if (!where || !view) return
    const thread = view.comments.find((each) => each.id === active)
    const at = thread?.start ?? (anchor ? Math.max(0, view.text.indexOf(anchor, from)) : 0)
    await window.mate.openInEditor(where, at).catch((caught) => setError(reason(caught, 'Could not open it in your editor.')))
  }

  function openHistory() {
    const where = documentPath()
    if (!where) return
    setInquiry(null)
    setSettingsOpen(false)
    setPullsOpen(false)
    setRecordsOpen(false)
    setHistoryPath(where)
  }

  function openPulls() {
    setInquiry(null)
    setSettingsOpen(false)
    setHistoryPath(null)
    setRecordsOpen(false)
    setPullsOpen(true)
  }

  function openRecords() {
    setInquiry(null)
    setSettingsOpen(false)
    setHistoryPath(null)
    setPullsOpen(false)
    setRecordsOpen(true)
  }

  /** A table of the project, a CSV, a TSV or a workbook, takes the middle of the window. */
  function openTable(where: string) {
    dropCards()
    setInquiry(null)
    setSettingsOpen(false)
    setHistoryPath(null)
    setPullsOpen(false)
    setTablePath(where)
    setCentre('table')
  }

  /** The references of the context take the middle of the window. */
  function openReferences() {
    setInquiry(null)
    setSettingsOpen(false)
    setHistoryPath(null)
    setPullsOpen(false)
    setCentre('references')
  }

  /** The graph of links takes the middle of the window. */
  function openGraph() {
    setInquiry(null)
    setSettingsOpen(false)
    setHistoryPath(null)
    setPullsOpen(false)
    setCentre('graph')
  }

  /** After a pull request was checked out, sent or left: the files of the project are others now. */
  async function refreshProject() {
    if (!view) return
    const name = view.project
    setView(await window.mate.openProject(name, file ?? undefined).catch(() => window.mate.openProject(name)))
    setReview(await window.mate.reviewing(name).catch(() => null))
  }

  /** A file picked in the tree of the open project. A draft opens for review. Anything else is read. */
  function openFile(path: string) {
    if (!view) return
    // A draft opens for review: in draft/, or where it lies in a project that keeps its drafts there.
    const draft = path.startsWith(view.draftsIn) ? path.slice(view.draftsIn.length) : null
    if (draft !== null && view.drafts.includes(draft)) void openProject(view.project, draft)
    // Any other markdown file of the project is reviewed too, with its comments beside it. Intake, panes and scripts are read.
    else if (reviewableMarkdown(path)) void openText(`/${path}`)
    else void read(`projects/${view.project}/${path}`)
  }

  // The heading a [[name#Heading]] link names, scrolled to once the file it is in is the one on the page.
  const [heading, setHeading] = useState<{ path: string; heading: string } | null>(null)
  useEffect(() => {
    if (!heading) return
    const shown = reading ? reading.path : documentPath()
    if (shown !== heading.path) return
    const wanted = heading.heading.toLowerCase().replace(/\s+/g, ' ')
    const found = [...document.querySelectorAll('.page h1, .page h2, .page h3, .page h4, .page h5, .page h6')].find(
      (each) => (each.textContent ?? '').replace(/^#+\s*/, '').replace(/\s*#+$/, '').trim().toLowerCase().replace(/\s+/g, ' ') === wanted
    )
    found?.scrollIntoView({ block: 'start' })
    setHeading(null)
  }, [heading, view?.text, reading?.text])

  /** A path of the context, as a [[link]] or a list of what links here gives it: a project's own file opens in the project, any other is read. */
  function openContextPath(path: string, heading = '') {
    if (path.startsWith('reference:')) return setReferenceCard(path.slice('reference:'.length))
    if (heading) setHeading({ path, heading })
    const own = view ? `projects/${view.project}/` : null
    if (own && path.startsWith(own)) openFile(path.slice(own.length))
    else void read(path)
  }

  /** What `[[name]]` means in the open document: a file of its own project first, then the shelf, then any project of the context. */
  const wikiHere = (from: string | null) => ({
    // A document of the context first; a reference, when none has the name. A reference is not opened here: it gets a card.
    resolve: (target: string) =>
      resolveWiki(target, from === null ? null : (/^projects\/([^/]+)\//.exec(from)?.[1] ?? null), allPaths) ?? (referenceNamed(references, target) ? `reference:${target}` : null),
    open: openContextPath
  })

  /** The documents that link to the open one with [[name]], as a menu to open one from. */
  async function showLinkedFrom() {
    if (!view) return
    const path = reading ? reading.path : file === null ? null : file.startsWith('/') ? `projects/${view.project}/${file.slice(1)}` : `projects/${view.project}/${view.draftsIn}${file}`
    if (!path) return
    const found = await window.mate.linkedFrom(path).catch(() => [])
    if (found.length === 0) return setNotice('No document links here yet. A link is [[name]] in the text of another.')
    void popMenu(found.map((each) => ({ label: `${each.title}  ·  ${each.path.replace(/^projects\//, '')}`, run: () => openContextPath(each.path) })))
  }

  /** A file of the open project that Mate does not draw as markdown, picked in the tree. */
  function openOther(path: string) {
    if (!view) return
    // A file of text opens for review. A script has its card, to run it.
    if (!isTwinned(path) && !path.startsWith('scripts/')) return void openText(path)
    // A file Mate cannot draw gets its card, with what can be done with it. A PDF or a Word file is read as its text as well.
    setSources([{ name: path.split('/').pop()!, where: path, inContext: `projects/${view.project}/${path}`, markdown: false }])
    if (isTwinned(path)) void read(`projects/${view.project}/${path}`)
  }

  /**
   * Ask the whole context a question, by meaning. The passages closest to it go on the page, whole.
   * `heading` is what the page says was asked, when it is not the words themselves. `leave` is a
   * stretch of a file not to be shown: the passage that was asked about finds itself first.
   */
  function ask(question: string, heading = question, leave?: { path: string; start: number; end: number }) {
    if (!contextDir || !question.trim()) return
    const outside = (hit: Hit) => !leave || hit.path !== leave.path || hit.start === null || hit.start >= leave.end || hit.start + hit.length <= leave.start
    // A pane is what an agent gathered to show, not a source: the page shows only what the files of the context say.
    const source = (hit: Hit) => hit.kind !== 'pane' && outside(hit)
    const settle = (found: { missing: string | null; hits: Hit[] }) =>
      setInquiry((now) => (now?.question === heading ? { ...now, found: { ...found, hits: found.hits.filter(source) } } : now))
    setSettingsOpen(false)
    setHistoryPath(null)
    setPullsOpen(false)
    setRecordsOpen(false)
    setInquiry({ question: heading, query: question, keep: source, leave, found: null })
    setJudged(null)
    window.mate.judgingHost().then(setJudgeHost, () => setJudgeHost(null))
    window.mate.searchMeaning(question, 24).then(settle, (caught) => settle({ missing: reason(caught, 'Could not search by meaning.'), hits: [] }))
  }

  /** Ask the reader's endpoint which of the closest passages answer the question on the page. It only picks. */
  function judge() {
    if (!inquiry || !judgeHost) return
    const { question, query, keep, leave } = inquiry
    const host = judgeHost
    const settle = (next: Judged) => setJudged((was) => (was?.for === question ? { ...next, for: question } : was))
    setJudged({ for: question, host, asking: true })
    window.mate.judge(query, leave).then(
      (result) => settle({ host, asked: result.asked, hits: result.hits.filter(keep) }),
      (caught) => settle({ host, error: reason(caught, 'Your endpoint could not judge them.') })
    )
  }

  /** What else in the context is close in meaning to the passage the reader selected: notes, the shelf, other documents. */
  function nearSelection() {
    if (!view || file === null || !anchor) return
    const clip = anchor.length > 90 ? `${anchor.slice(0, 90).trimEnd()}…` : anchor
    ask(anchor, `Near “${clip}”`, { path: `projects/${view.project}/${view.draftsIn ?? ''}${file}`, start: from, end: from + anchor.length })
    clearComment()
  }

  /** A draft opens as a draft, at the match. Anything else is opened to be read. */
  async function openHit(hit: Hit) {
    // A comment kept beside a file opens that file, with the comment's thread active.
    const beside = hit.thread ? /^projects\/([^/]+)\/(.+)\.comments\.md$/.exec(hit.path) : null
    if (beside && view?.project === beside[1]) {
      await openText(/\.md$/i.test(beside[2]) ? `/${beside[2]}` : beside[2])
      setActive(hit.thread)
      return
    }
    if (hit.kind === 'draft' && hit.project && hit.path.toLowerCase().endsWith('.md')) {
      // The draft is named from where its project keeps drafts: after draft/, or from the project folder.
      const inProject = hit.path.split('/').slice(2).join('/')
      await openProject(hit.project, inProject.startsWith('draft/') ? inProject.slice('draft/'.length) : inProject)
      setActive(hit.thread)
    } else if (hit.project && hit.path.toLowerCase().endsWith('.md') && reviewableMarkdown(hit.path.split('/').slice(2).join('/'))) {
      // Material that is markdown is reviewed like the rest of its project.
      if (view?.project !== hit.project) await openProject(hit.project)
      await openText(`/${hit.path.split('/').slice(2).join('/')}`)
      setActive(hit.thread)
    } else {
      await read(hit.path)
    }
    setFound(hit.start === null ? null : { start: hit.start, end: hit.start + hit.length })
  }

  /** Run one change to the file, then show what the file holds. */
  async function change(action: () => Promise<DocumentView>, fallback: string): Promise<boolean> {
    setError(null)
    try {
      setView(await action())
      return true
    } catch (caught) {
      setError(reason(caught, fallback))
      return false
    }
  }

  function pickPassage() {
    const selection = window.getSelection()
    const scroll = page.current?.parentElement
    if (!page.current || !scroll || !selection) return
    setFound(null)
    if (selection.isCollapsed) {
      // A plain click puts the menu away. It does not throw away a note that is being written.
      if (!composing) clearComment()
      return
    }
    const range = selection.getRangeAt(0)
    if (!page.current.contains(range.commonAncestorContainer)) return
    const picked = range.toString().trim()
    if (!picked) return
    const before = range.cloneRange()
    before.selectNodeContents(page.current)
    before.setEnd(range.startContainer, range.startOffset)
    setFrom(before.toString().length)
    setAnchor(picked)
    // A replacement still as it began, a copy of the old passage, follows the new one. One the reader has typed in stays, and so does a removal.
    setSuggestion((current) => (current === anchor ? picked : current))

    const rects = range.getClientRects()
    const last = rects[rects.length - 1] ?? range.getBoundingClientRect()
    const box = scroll.getBoundingClientRect()
    const left = last.left - box.left + scroll.scrollLeft
    setPopover({
      left: Math.max(8, Math.min(left, scroll.clientWidth - POPOVER_WIDTH - 8)),
      top: last.bottom - box.top + scroll.scrollTop + 8
    })
  }

  async function addComment() {
    if (!project || !file) return
    const added = await change(
      () => window.mate.addComment(project, file, anchor, text, 'you', from, suggestion ?? undefined),
      'Could not add the comment.'
    )
    if (added) clearComment()
  }

  async function addReply(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    if (!project || !file) return
    const form = event.currentTarget
    const reply = String(new FormData(form).get('reply') ?? '')
    if (await change(() => window.mate.addReply(project, file, id, reply, 'you'), 'Could not add the reply.')) {
      form.reset()
    }
  }

  async function applySuggestion(id: string) {
    if (!project || !file) return
    await change(() => window.mate.applySuggestion(project, file, id), 'Could not apply the suggestion.')
  }

  async function editComment(event: FormEvent<HTMLFormElement>, id: string, reply?: number) {
    event.preventDefault()
    if (!project || !file) return
    const words = String(new FormData(event.currentTarget).get('words') ?? '')
    const done = await change(() => window.mate.editComment(project, file, id, words, reply), 'Could not change the comment.')
    if (done) setEditing(null)
  }

  async function removeComment(id: string, reply?: number) {
    if (!project || !file) return
    await change(() => window.mate.removeComment(project, file, id, reply), 'Could not delete the comment.')
  }

  /** The list of what would go into a copy of the Word file this document was made from. */
  async function openWordExport() {
    if (!project || !file) return
    try {
      const list = await window.mate.wordNews(project, file)
      setError(null)
      if (list) setWordList(list)
    } catch (caught) {
      setError(reason(caught, 'Could not read the Word file.'))
    }
  }

  async function exportToWord(ids: string[], name: string) {
    if (!project || !file) return
    setWordList(null)
    try {
      const done = await window.mate.wordExport(project, file, ids, name)
      setError(null)
      if (done) setNotice(`Exported ${done.name}.${done.unplaced > 0 ? ` The words of ${done.unplaced} ${done.unplaced === 1 ? 'comment' : 'comments'} were not found, so ${done.unplaced === 1 ? 'it is' : 'they are'} at the end of the file.` : ''}`)
    } catch (caught) {
      setError(reason(caught, 'Could not export the comments.'))
    }
  }

  async function shareComment(id: string, isPrivate: boolean) {
    if (!project || !file) return
    await change(() => window.mate.setCommentPrivate(project, file, id, isPrivate), 'Could not change the comment.')
  }

  async function resolveComment(id: string, resolved: boolean) {
    if (!project || !file) return
    await change(() => window.mate.resolveComment(project, file, id, resolved), 'Could not change the comment.')
  }

  async function anchorComment(id: string) {
    if (!project || !file) return
    const anchored = await change(
      () => window.mate.anchorComment(project, file, id, anchor, from),
      'Could not anchor the comment.'
    )
    if (anchored) clearComment()
  }

  /** The tags a document names in its front matter. A click searches the context for the tag. */
  const tagChips = (text: string) => {
    const named = [...new Set(tagsOf(text).map((each) => each.tag))]
    const final = statusOf(text) === 'final'
    if (named.length === 0 && !final) return null
    return (
      <span className="tags">
        {final && <span className="status final" title="Final: the finished document of this project. Only the shelf is the context's truth.">Final</span>}
        {named.map((tag) => (
          <button key={tag} className="tag" title={`Every document, comment and passage with #${tag}`} onClick={() => setQuery(`#${tag}`)}>
            #{tag}
          </button>
        ))}
      </span>
    )
  }

  /**
   * The words of a comment or a reply, with what they name. [[a file]] opens it when it names one file
   * of the project. A #tag searches the context for it, so every comment that has it is found.
   */
  const note = (words: string): ReactNode[] =>
    words.split(/(\[\[[^\]\n]+\]\]|(?<![\p{L}\p{N}_&/:#])#[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/u).map((part, at) => {
      if (at % 2 === 0) return part
      if (part.startsWith('[[')) {
        const path = view ? fileNamed(part.slice(2, -2).split('|')[0], view.project, view.files) : null
        if (!path) return part
        const open = () => (path.toLowerCase().endsWith('.md') || isTwinned(path) ? openFile(path) : void openText(path))
        return (
          <button key={at} className="named" title={`Open ${path}`} onClick={(event) => (event.stopPropagation(), open())}>
            {part}
          </button>
        )
      }
      return (
        <button key={at} className="tag" title={`Every comment and passage with ${part}`} onClick={(event) => (event.stopPropagation(), setQuery(part))}>
          {part}
        </button>
      )
    })

  // The open document is a file of the project that is not markdown: it is drawn as it is, and is not published.
  // Text that is not markdown is drawn as it is. A file that is not a draft is named from the project folder, and a markdown one with a slash before it.
  const textFile = file !== null && !file.toLowerCase().endsWith('.md')
  const outside = file !== null && (textFile || file.startsWith('/'))

  const passages: Passage[] = []
  // The threads belong to the draft. A file that is only read has none.
  if (view && !reading) {
    for (const thread of view.comments) {
      if (thread.start !== null) passages.push({ id: thread.id, start: thread.start, end: thread.start + thread.anchor.length })
    }
    // The passage being commented stays marked after the selection has moved to the note.
    const picked = anchor ? Math.max(view.text.indexOf(anchor, from), view.text.indexOf(anchor)) : -1
    if (picked >= 0) passages.push({ id: null, tone: 'pending', start: picked, end: picked + anchor.length })
  }
  if (found) passages.push({ id: null, tone: 'found', ...found })
  // What the search found is marked in the text, so a match is shown there.
  const showsPages = !!reading && !found && paged && isPaged(reading.path) && (/\.pdf$/i.test(reading.path) || trustedHere || askedPages === reading.path)
  function showAs(pages: boolean) {
    setPaged(pages)
    localStorage.setItem('mate.pages', pages ? '1' : '0')
    if (!pages) return
    setAskedPages(reading?.path ?? null)
    setFound(null)
  }

  const contextName = contextDir?.split(/[\\/]/).filter(Boolean).pop()
  // A tab whose pane file is gone falls back to the review.
  const pane = view?.panes.find((each) => `pane:${each.name}` === tab) ?? null
  // The file on the page, from the project folder, when it can have a note: a file of the open project that is not hidden and is not itself a comment file or a note.
  const noteTarget = (() => {
    if (!view) return null
    const target = reading ? (reading.project === view.project ? reading.path.slice(`projects/${view.project}/`.length) : null) : file === null ? null : outside ? file.replace(/^\//, '') : `${view.draftsIn}${file}`
    return target && !/\.(comments|notes)\.md$/i.test(target) && !target.split('/').some((part) => part.startsWith('.')) ? target : null
  })()
  // The drawn page of what is being typed. It exists only while the reader types.
  const previewing = typing !== null && tab === 'preview'
  const typed = useDeferredValue(typing ?? '')
  const shown = pane ? 'pane' : previewing ? 'preview' : tab === 'sessions' ? 'sessions' : tab === 'agent' && !agentOnPage ? 'agent' : tab === 'notes' && noteTarget ? 'notes' : 'review'
  // How the reader laid out the panes of this project: their order in the bar, the ones closed, and the ones shown beside the margin.
  // It is about the window, not the context, so it is kept in the window's own storage, like the tabs. A closed pane is only out of
  // the bar: its file stays, and it comes back from the + or the palette, or when an agent writes it again.
  type PaneLayout = { order: string[]; closed: string[]; beside: string[] }
  const layoutKey = contextDir && view ? `mate.panes:${contextDir}:${view.project}` : null
  const [kept, setKept] = useState<PaneLayout & { key: string | null }>({ key: null, order: [], closed: [], beside: [] })
  const layout: PaneLayout = kept.key === layoutKey ? kept : { order: [], closed: [], beside: [] }
  const setLayout = (next: Partial<PaneLayout>) => {
    const now = { ...layout, ...next }
    setKept({ key: layoutKey, ...now })
    try {
      if (layoutKey) localStorage.setItem(layoutKey, JSON.stringify(now))
    } catch {
      /* Only a convenience. */
    }
  }
  useEffect(() => {
    const names = (value: unknown) => (Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : [])
    let now: PaneLayout = { order: [], closed: [], beside: [] }
    try {
      const found = JSON.parse((layoutKey && localStorage.getItem(layoutKey)) || '{}') as Record<string, unknown> | null
      now = { order: names(found?.order), closed: names(found?.closed), beside: names(found?.beside) }
    } catch {
      /* None kept. */
    }
    setKept({ key: layoutKey, ...now })
  }, [layoutKey])
  const rank = (name: string) => (layout.order.includes(name) ? layout.order.indexOf(name) : Infinity)
  const orderedPanes = (view?.panes ?? []).slice().sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
  const closedPanes = orderedPanes.filter((each) => layout.closed.includes(each.name))
  const besidePanes = layout.beside.flatMap((name) => orderedPanes.filter((each) => each.name === name))
  const barPanes = orderedPanes.filter((each) => !layout.closed.includes(each.name) && !layout.beside.includes(each.name))
  // A pane that is picked as the page of the margin is in the bar.
  useEffect(() => {
    const name = tab.startsWith('pane:') ? tab.slice(5) : null
    if (name && kept.key === layoutKey && (kept.closed.includes(name) || kept.beside.includes(name))) {
      setLayout({ closed: kept.closed.filter((each) => each !== name), beside: kept.beside.filter((each) => each !== name) })
    }
  }, [tab, layoutKey, kept.key])
  function closePane(name: string) {
    setLayout({ closed: [...layout.closed, name], beside: layout.beside.filter((each) => each !== name) })
    if (tab === `pane:${name}`) setTab('review')
  }
  /** Show a pane in a column of its own beside the margin, and make room for it when the margin is narrower than that. */
  function besidePane(name: string) {
    setLayout({ beside: [...layout.beside.filter((each) => each !== name), name], closed: layout.closed.filter((each) => each !== name) })
    if (tab === `pane:${name}`) setTab('review')
    setMargin(Math.min(Math.max(margin, 340 * (layout.beside.filter((each) => each !== name).length + 2)), window.innerWidth - rail - 480))
  }
  function movePane(name: string, by: -1 | 1) {
    const names = barPanes.map((each) => each.name)
    const at = names.indexOf(name)
    if (at < 0 || at + by < 0 || at + by >= names.length) return
    ;[names[at], names[at + by]] = [names[at + by], names[at]]
    setLayout({ order: [...names, ...orderedPanes.map((each) => each.name).filter((each) => !names.includes(each))] })
  }
  // The name a pane is being given, or asked for when one is started.
  const [paneNaming, setPaneNaming] = useState<{ from: string | null; text: string } | null>(null)
  const paneFile = (typed: string) => (/\.md$/i.test(typed.trim()) ? typed.trim() : `${typed.trim()}.md`)
  async function namePane(event: FormEvent) {
    event.preventDefault()
    if (!project || !paneNaming || !paneNaming.text.trim()) return
    const { from, text } = paneNaming
    const made = paneFile(text)
    const done = await change(() => (from ? window.mate.renamePane(project, from, text, file ?? undefined) : window.mate.makePane(project, text, file ?? undefined)), from ? 'Could not rename the pane.' : 'Could not start the pane.')
    if (!done) return
    setPaneNaming(null)
    if (from) {
      const same = (list: string[]) => list.map((each) => (each === from ? made : each))
      setLayout({ order: same(layout.order), closed: same(layout.closed), beside: same(layout.beside) })
      if (tab === `pane:${from}`) setTab(`pane:${made}`)
    } else setTab(`pane:${made}`)
  }
  async function deletePane(name: string) {
    if (!project) return
    setError(null)
    try {
      const next = await window.mate.deletePane(project, name, file ?? undefined)
      if (!next) return
      setView(next)
      const without = (list: string[]) => list.filter((each) => each !== name)
      setLayout({ order: without(layout.order), closed: without(layout.closed), beside: without(layout.beside) })
      if (tab === `pane:${name}`) setTab('review')
    } catch (caught) {
      setError(reason(caught, 'Could not remove the pane.'))
    }
  }
  /** What a right click on a pane's tab, or the menu of its column, offers. */
  const paneMenu = (name: string, inBar: boolean): Item[] => {
    const at = barPanes.findIndex((each) => each.name === name)
    return [
      inBar ? { label: 'Show Beside', run: () => besidePane(name) } : { label: 'Move to the Tabs', run: () => setLayout({ beside: layout.beside.filter((each) => each !== name) }) },
      { label: 'Close', run: () => closePane(name) },
      null,
      ...(inBar
        ? [
            { label: 'Move Left', run: () => movePane(name, -1), enabled: at > 0 },
            { label: 'Move Right', run: () => movePane(name, 1), enabled: at >= 0 && at < barPanes.length - 1 },
            null
          ]
        : []),
      { label: 'Rename…', run: () => setPaneNaming({ from: name, text: name.replace(/\.md$/i, '') }) },
      { label: `Show in ${document.documentElement.dataset.platform === 'mac' ? 'Finder' : 'the file manager'}`, run: () => void window.mate.revealFile(`projects/${view?.project}/panes/${name}`) },
      { label: 'Delete…', run: () => void deletePane(name) }
    ]
  }
  // The tabs of the margin scroll when they do not fit. The one in use is brought into view, and a fade at the edge says there is more.
  const tabsBar = useRef<HTMLSpanElement>(null)
  const shownPaneCount = barPanes.length
  useEffect(() => {
    const bar = tabsBar.current
    if (!bar) return
    const fade = () => (bar.dataset.more = String(bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1))
    bar.querySelector('.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    fade()
    bar.addEventListener('scroll', fade)
    // A mouse wheel turns up and down. Over the tabs it should move them sideways, as they scroll.
    const sideways = (event: WheelEvent) => {
      if (event.deltaX !== 0 || bar.scrollWidth <= bar.clientWidth) return
      event.preventDefault()
      bar.scrollLeft += event.deltaY
    }
    bar.addEventListener('wheel', sideways, { passive: false })
    const watch = new ResizeObserver(fade)
    watch.observe(bar)
    return () => (bar.removeEventListener('scroll', fade), bar.removeEventListener('wheel', sideways), watch.disconnect())
  }, [shown, view?.panes.length, shownPaneCount, typing === null, noteTarget])
  // The note about the file on the page. Read again when the file changes, and kept apart from the draft.
  const [fileNote, setFileNote] = useState('')
  useEffect(() => {
    if (!project || !noteTarget) return setFileNote('')
    let current = true
    window.mate.readNote(project, noteTarget).then((next) => current && setFileNote(next), () => current && setFileNote(''))
    return () => {
      current = false
    }
  }, [project, noteTarget])
  /** Save the note. The window shows what the file holds after. */
  async function saveNote(base: string, text: string) {
    if (!project || !noteTarget) return
    try {
      setFileNote(await window.mate.writeNote(project, noteTarget, base, text))
    } catch (caught) {
      throw new Error(reason(caught, 'Could not save the note.'))
    }
  }
  const onPage = agentOnPage && view !== null

  /** A pane as the reader works with it: its bar, and what it says, with the tasks and lines that can be pressed. */
  const paneBody = (each: Pane) => (
    <>
      <PaneBar
        key={`${view?.project} ${each.name}`}
        pane={each}
        onSave={(base, text) => savePane(each.name, base, text)}
        onLock={(locked) => void lockPane(each.name, locked)}
        onReveal={() => void window.mate.revealFile(`projects/${view?.project}/panes/${each.name}`)}
      >
        {said?.pane === each.name && <p className="meta asof">Said to the agent: “{said.words}”</p>}
        {/* The reader can act on a pane in two ways, and Mate draws both: tick a task, press a line that says its own words. */}
        <div className="prose pane">
          <Boundary what="This pane" of={each.text}>
            <Rendered
              text={each.text}
              onTick={(at) => tick(each.name, each.text, at)}
              onSay={(words) => say(each.name, words)}
              onRun={(line) => run(`pane:${each.name}`, line)}
            />
          </Boundary>
        </div>
        {outcome(`pane:${each.name}`)}
      </PaneBar>
    </>
  )

  async function savePane(name: string, base: string, text: string) {
    if (!project) return
    try {
      setView(await window.mate.writePane(project, name, base, text, file ?? undefined))
    } catch (caught) {
      throw new Error(reason(caught, 'Could not save the pane.'))
    }
  }

  async function lockPane(name: string, locked: boolean) {
    if (!project) return
    await change(() => window.mate.lockPane(project, name, locked, file ?? undefined), 'Could not change the pane.')
  }

  /** Tick a task in a pane, or clear it. The file changes, so the agent finds it ticked when it next reads. */
  function tick(name: string, base: string, at: number) {
    if (!view) return
    setError(null)
    window.mate.tickPane(view.project, name, base, at, view.file ?? undefined).then(setView, (caught) => {
      setError(reason(caught, 'Could not tick that.'))
      // The pane may have been written meanwhile. Show what the file holds now.
      window.mate.openProject(view.project, view.file ?? undefined).then(setView, () => {})
    })
  }

  /** Save the intents or the principles the reader typed. The window shows what the file holds after. */
  async function steer(name: 'intents' | 'principles', base: string, text: string) {
    if (!view) return
    try {
      if (reading?.path === `${name}.md`) {
        // The context's own: it steers every project that has none, so the open project is read again too.
        await window.mate.writeSteeringFile('context', null, `${name}.md`, base, text)
        setView(await window.mate.openProject(view.project, view.file ?? undefined))
      } else {
        setView(await window.mate.writeSteering(view.project, name, base, text, view.file ?? undefined))
      }
      // The page may be showing that file. It reads what the file holds now.
      if (reading && (reading.path === `${name}.md` || reading.path === `projects/${view.project}/${name}.md`)) setReading(await window.mate.readFile(reading.path))
    } catch (caught) {
      throw new Error(reason(caught, 'Could not save.'))
    }
  }

  /** A pane says its own words to the agent, in the session that is open. The words are the ones on the button. */
  function say(name: string, heard: string) {
    const words = heard.replace(/\s+/g, ' ').trim()
    if (!words) return
    // ponytail: a fixed limit, so that a button is something the reader has read before they press it.
    if (words.length > 300) return setError('That is too long to say from a button. Say it to the agent yourself.')
    void tell(words).then((told) => told && setSaid({ pane: name, words }))
  }

  /** Say something to the agent in the session that is open. False when there is none, or it could not be said. */
  async function tell(words: string): Promise<boolean> {
    if (!view) return false
    if (!sessionOpen) {
      setTab('sessions')
      setError('Open a session with an agent first. Then this can be said to it.')
      return false
    }
    setError(null)
    try {
      await window.mate.sendMessage(view.project, sessionOpen, words, false)
      return true
    } catch (caught) {
      setError(reason(caught, 'Could not say that to the agent.'))
      return false
    }
  }

  /** Run a script of the project, as the line on its button says. No agent is asked. `at` is where the button is. */
  function run(at: string, heard: string, given?: Record<string, string>) {
    let line = heard.replace(/\s+/g, ' ').trim()
    if (!view || !line || ran?.result === null) return
    // Something is left open on the line: the reader is asked for it first, and the script runs when they have said.
    if (asked(line).length > 0) {
      if (!given) return setAsking({ at, line, given: {} })
      try {
        line = filled(line, given)
      } catch (caught) {
        return setError(reason(caught, 'That cannot be given to the script.'))
      }
    }
    setAsking(null)
    const { project: inProject, file: inFile } = view
    setError(null)
    setRan({ at, line, result: null })
    window.mate.runScript(inProject, line).then(
      (result) => {
        setRan({ at, line, result })
        // The script may have written files. Show what the folder holds now.
        window.mate.openProject(inProject, inFile ?? undefined).then((next) => setView((now) => (now?.project === inProject ? next : now)), () => {})
      },
      (caught) => {
        setRan(null)
        setError(reason(caught, 'Could not run that script.'))
      }
    )
  }

  /** What the script at this place is doing, or came to, with what it printed. */
  const outcome = (at: string) =>
    asking?.at === at ? (
      <form
        className="ran given"
        onSubmit={(event) => {
          event.preventDefault()
          run(at, asking.line, asking.given)
        }}
      >
        <p className="meta"><span>{asking.line}</span></p>
        {asked(asking.line).map((name, index) => (
          <label key={name}>
            <span>{name}</span>
            <input
              autoFocus={index === 0}
              list="project-files"
              value={asking.given[name] ?? ''}
              onChange={(event) => setAsking({ ...asking, given: { ...asking.given, [name]: event.target.value } })}
              onKeyDown={(event) => event.key === 'Escape' && setAsking(null)}
            />
          </label>
        ))}
        {/* What is asked for is most often a file of the project, so those are offered. Anything may be typed. */}
        <datalist id="project-files">{view?.files.map((each) => <option key={each} value={each} />)}</datalist>
        <p>
          <span />
          <span>
            <button type="button" className="quiet" onClick={() => setAsking(null)}>Cancel</button>
            <button className="primary">Run</button>
          </span>
        </p>
      </form>
    ) : (
      ran?.at === at && (
      <div className="ran">
        <p className="meta">
          <span>
            {ran.result === null
              ? `Running ${ran.line}…`
              : `${ran.line}: ${ran.result.stopped ? 'stopped' : ran.result.code === 0 ? 'done' : `failed${ran.result.code === null ? '' : ` (${ran.result.code})`}`}, ${ran.result.seconds} s`}
          </span>
          {ran.result === null ? (
            <button className="quiet" onClick={() => void window.mate.stopScript()}>Stop</button>
          ) : (
            <button className="quiet" onClick={() => setRan(null)}>Close</button>
          )}
        </p>
        {ran.result?.output && <pre>{ran.result.output}</pre>}
      </div>
      )
    )

  /** The card of a file of the project is for that file: opening another takes it away. A file still being decided about stays. */
  const dropCards = (keep?: string) =>
    (setReferenceCard(null), setSources((all) => (all.some((each) => each.inContext && each.inContext !== keep) ? all.filter((each) => !each.inContext || each.inContext === keep) : all)))

  const settled = (source: Source) => setSources((all) => all.filter((each) => each !== source))

  /** The reader chooses files and folders in the dialog of the system. Each then leaves by one of the exits. */
  async function addSources() {
    try {
      const picked = await window.mate.pickSources()
      if (picked.length > 0) setSources(picked)
    } catch (caught) {
      setError(reason(caught, 'Could not take those files.'))
    }
  }

  /** A file dropped on the window comes in the same way. The window learns where it lies, and cannot read it. */
  async function dropped(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    // Taken at once: the files of a drop are gone when the handler has returned.
    const files = [...event.dataTransfer.items].flatMap((each) => {
      const file = each.kind === 'file' ? each.getAsFile() : null
      return file ? [file] : []
    })
    if (files.length === 0) return
    if (!view) return setError('Open a project first. A file that comes in belongs to a project.')
    // Each has a number now, as if it had been picked in the dialog, so no exit asks for it again.
    setSources((await window.mate.takeDropped(files)).map((each) => ({ ...each })))
  }

  /** The first exit: the file stays where it is, and a note in the dropbox says where. */
  async function noteSource(source: Source) {
    if (!view) return
    try {
      const note = await window.mate.noteSource(view.project, source.id ?? '')
      settled(source)
      setView(await window.mate.openProject(view.project, view.file ?? undefined))
      await read(note)
    } catch (caught) {
      setError(reason(caught, 'Could not note that file.'))
    }
  }

  /**
   * The second exit: a document is copied into the drafts. Only one the reader chose in the dialog of
   * the system, or dropped on the window, is copied: it has a number from either.
   */
  async function pullSource(source: Source) {
    if (!view || !(await leaveEditor())) return
    try {
      const id = source.id ?? (await window.mate.pickSources(source.where)).find((each) => each.markdown)?.id
      if (!id) return
      const pulled = await window.mate.pullSource(view.project, id)
      settled(source)
      setError(null)
      setReading(null)
      setAgentOnPage(false)
      setView(pulled)
    } catch (caught) {
      setError(reason(caught, 'Could not pull that file in.'))
    }
  }

  /**
   * The exit for a folder: a copy of the whole of it in the project, as material, which search then
   * reads. As with a document, a folder that was dropped has its number from the drop.
   */
  async function copyFolder(source: Source) {
    if (!view) return
    try {
      const id = source.id ?? (await window.mate.pickSources(source.where)).find((each) => each.folder)?.id
      if (!id) return
      await window.mate.copyFolder(view.project, id)
      settled(source)
      setView(await window.mate.openProject(view.project, view.file ?? undefined))
    } catch (caught) {
      setError(reason(caught, 'Could not copy that folder in.'))
    }
  }

  /** The third exit, with no agent: the text of the file becomes a draft. A Word file keeps its headings, lists and tables. */
  async function extractHere(source: Source) {
    if (!view || !(await leaveEditor())) return
    try {
      const id = source.inContext ? null : (source.id ?? (await window.mate.pickSources(source.where)).find((each) => !each.markdown && !each.folder)?.id)
      if (!source.inContext && !id) return
      const made = await window.mate.extractSource(view.project, source.inContext ? 'path' : 'id', source.inContext ?? id!)
      settled(source)
      setError(null)
      setReading(null)
      setAgentOnPage(false)
      setView(made)
      sayCame(made.comments.length)
    } catch (caught) {
      setError(reason(caught, 'Could not take the text out of that file.'))
    }
  }

  /** The text of a file of the project, in a markdown file beside it. The file stays; the new one opens. */
  async function extractBesideIt(source: Source) {
    if (!view || !source.inContext || !(await leaveEditor())) return
    try {
      const { made: file, view: made, came } = await window.mate.extractBeside(view.project, source.inContext)
      settled(source)
      setError(null)
      setReading(null)
      setAgentOnPage(false)
      setView(made)
      sayCame(came, file.startsWith('dropbox/'))
    } catch (caught) {
      setError(reason(caught, 'Could not take the text out of that file.'))
    }
  }

  /** What a Word file carried into the new file. In a dropbox nothing is reviewed, so they wait there. */
  function sayCame(count: number, waiting = false) {
    if (count === 0) return
    const them = `${count} ${count === 1 ? 'comment' : 'comments'} came with it from the Word file.`
    setNotice(`${them} ${waiting ? 'They show when you pull it into the project.' : 'They are private until you share them.'}`)
  }

  /** The third exit, by the agent: it takes the text out of the file and writes it as a draft, with the form it can see in it. */
  async function extract(source: Source) {
    if (!view) return
    const from = source.inContext ? source.inContext.replace(`projects/${view.project}/`, '') : `the file at ${source.where}`
    const stem = `${source.name.replace(/\.[^.]+$/, '')}.md`
    const into = source.inContext ? `${source.inContext.replace(`projects/${view.project}/`, '').split('/').slice(0, -1).concat(stem).join('/')}` : `${view.draftsIn}${stem}`
    if (await tell(`Extract the text of ${from} into ${into}. Keep its wording and do not summarise it. Say what you could not read.`)) settled(source)
  }

  /** Give the page to the conversation. The margin then shows a pane, when the project has one. */
  function toPage() {
    clearComment()
    setAgentOnPage(true)
    if (tab === 'agent') setTab(view?.panes[0] ? `pane:${view.panes[0].name}` : 'review')
  }

  /** A session of another project, picked in the list: that project is opened, and the agent opens the session when it is read. */
  async function pickSession(project: string, id: string) {
    setWantedSession(id)
    await openProject(project)
  }

  function toMargin() {
    setAgentOnPage(false)
    setTab('agent')
  }
  /** What the reader can go to or do just now, for the palette. Each one is what a button already does. */
  function acts(): Act[] {
    const all: Act[] = []
    const add = (label: string, hint: string, run: () => void) => all.push({ label, hint, run })
    if (view) {
      for (const each of view.files) add(each, view.project, () => openFile(each))
      add('Review', 'Show', () => setTab('review'))
      add('Sessions', 'Show', () => setTab('sessions'))
      if (!agentOnPage) add('Chat', 'Show', () => setTab('agent'))
      for (const each of view.panes) {
        add(each.name.replace(/\.md$/, ''), 'Show pane', () => setTab(`pane:${each.name}`))
        add(`${each.name.replace(/\.md$/, '')}, beside the margin`, 'Show pane', () => besidePane(each.name))
      }
      if (view.files.some((each) => /\.md$/i.test(each) && each !== inTree)) add('Compare with another document…', 'Compare', () => setPalette(compareActs()))
      add('New pane…', 'Do', () => setPaneNaming({ from: null, text: '' }))
      if (file !== null && typing === null && !reading) add('Edit this document', 'Do', edit)
      if (file !== null && !reading && !outside) add('Publish this document…', 'Do', () => setPublishing(publishName(file)))
      add('New document…', 'Do', () => (setNamingIn(''), setNaming('')))
      add('New file…', 'Do', () => (setNamingIn('/'), setNaming('')))
      add('New folder…', 'Do', () => setMaking(''))
      if (inTree && movable(inTree)) add('Move this file to…', 'Do', () => setMoving({ from: inTree, to: '' }))
      if (inTree && movable(inTree)) add('Rename this file…', 'Do', () => setRenamingFile({ from: inTree, name: inTree.split('/').pop()! }))
      add('Rename this project…', 'Do', () => setRenaming({ what: 'project', name: view.project }))
      if (!view.folders.includes('dropbox')) add('Add a dropbox to this project', 'Do', () => void addProjectDropbox())
      add('Move this project into…', 'Do', () => setMoveProjectInto({ into: '' }))
      add(review ? `Pull request #${review.number}` : 'Pull requests', 'Show', openPulls)
      if (recordSet.records.length > 0) add('Records', 'Show', openRecords)
      add('Graph of links', 'Show', openGraph)
      add('References', 'Show', openReferences)
      add("Write this project's own intents…", 'Do', () => void giveSteering('project', 'intents.md'))
      add("Write this project's own principles…", 'Do', () => void giveSteering('project', 'principles.md'))
      add('Add a source…', 'Do', () => void addSources())
      add('Add a link…', 'Do', () => setLinking({ link: '', busy: false }))
      add(agentOnPage ? 'Put the conversation back in the margin' : 'Open the conversation in the page', 'Do', agentOnPage ? toMargin : toPage)
    }
    for (const each of shelf) add(each, 'Shelf', () => void read(`shelf/${each}`))
    for (const each of projects) if (each !== project) add(each, 'Open project', () => void openProject(each))
    if (contextDir) {
      add('New project…', 'Do', () => setFounding(''))
      add('Bring in a project…', 'Do', () => void importProject())
      add('Rename this context…', 'Do', () => setRenaming({ what: 'context', name: contextName ?? '' }))
      if (tidy) add('Clean up projects…', 'Do', () => void cleanUpProjects())
      add('Settings…', 'Show', openSettings)
      add("Write the context's intents…", 'Do', () => void giveSteering('context', 'intents.md'))
      add("Write the context's principles…", 'Do', () => void giveSteering('context', 'principles.md'))
      if (!lacks.git) add('Commit…', 'Do', () => void startCommit())
      add('Search this context', 'Do', () => document.querySelector<HTMLInputElement>('.rail .search')?.focus())
    }
    if (contextDir) add('Switch context…', 'Do', () => void chooseContext())
    add('Open context…', 'Do', () => void openContext())
    add('New context…', 'Do', () => void newContext())
    return all
  }

  // Command/Ctrl+K opens the palette from anywhere in the window, and closes it again.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
      event.preventDefault()
      setPalette((now) => (now ? null : acts()))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  // What a right click on a project offers. The open one has all that can be made in it.
  const projectMenu = (name: string): Item[] =>
    view?.project === name
      ? [
          { label: 'New Document', run: () => (setNamingIn(''), setNaming('')) },
          { label: 'New File…', run: () => (setNamingIn('/'), setNaming('')) },
          { label: 'New Folder…', run: () => setMaking('') },
          { label: 'Add a Source…', run: () => void addSources() },
          { label: 'Add a Link…', run: () => setLinking({ link: '', busy: false }) },
          null,
          { label: 'Pull Requests…', run: openPulls },
          ...(recordSet.records.length > 0 ? [{ label: 'Records…', run: openRecords }] : []),
          { label: 'Rename Project…', run: () => setRenaming({ what: 'project', name }) },
          { label: 'Show in Finder', run: () => void window.mate.revealFile(`projects/${name}`) }
        ]
      : [{ label: 'Open Project', run: () => void openProject(name) }, { label: 'Show in Finder', run: () => void window.mate.revealFile(`projects/${name}`) }]
  const contextMenu = (): Item[] => [
    { label: 'Rename Context…', run: () => setRenaming({ what: 'context', name: contextName ?? '' }) },
    null,
    { label: 'Open Another Context…', run: () => void chooseContext() },
    { label: 'New Context…', run: () => void newContext() }
  ]
  const projectsMenu = (): Item[] => [
    { label: 'New Project…', run: () => setFounding('') },
    { label: 'Bring In a Project…', run: () => void importProject() }
  ]

  // Where the page is in the tree of the open project, when it is in it at all.
  const inTree = reading ? (reading.project === project ? reading.path.split('/').slice(2).join('/') : null) : file && (outside ? file.replace(/^\//, '') : `${view?.draftsIn ?? ''}${file}`)
  // The files open in this project, one tab each. They are kept in the window's own storage, for this context and project.
  const tabKey = contextDir && view ? `mate.tabs:${contextDir}:${view.project}` : null
  // As in VS Code, a file opened by a click is a preview: it takes the place of the last preview, and stays only when kept.
  // It is kept by a double click on its tab or its row, or by typing in it.
  const [tabs, setTabs] = useState<{ key: string | null; paths: string[]; preview: string | null }>({ key: null, paths: [], preview: null })
  const setTabPaths = (paths: string[], preview: string | null = tabs.preview) => {
    setTabs({ key: tabKey, paths, preview })
    try {
      if (tabKey) localStorage.setItem(tabKey, JSON.stringify({ paths, preview }))
    } catch {
      /* The tabs are only a convenience. */
    }
  }
  useEffect(() => {
    let paths: string[] = []
    let preview: string | null = null
    try {
      const kept: unknown = JSON.parse((tabKey && localStorage.getItem(tabKey)) || '[]')
      // An earlier version kept the paths alone, as a list.
      const list = Array.isArray(kept) ? kept : (kept as { paths?: unknown } | null)?.paths
      if (Array.isArray(list)) paths = list.filter((each): each is string => typeof each === 'string').slice(0, 30)
      const was = !Array.isArray(kept) ? (kept as { preview?: unknown } | null)?.preview : null
      if (typeof was === 'string' && paths.includes(was)) preview = was
    } catch {
      /* None kept. */
    }
    setTabs({ key: tabKey, paths, preview })
  }, [tabKey])
  useEffect(() => {
    if (tabKey === null || tabs.key !== tabKey || !inTree) return
    if (tabs.paths.includes(inTree)) {
      // Typing in a preview keeps it.
      if (typing !== null && tabs.preview === inTree) setTabPaths(tabs.paths, null)
      return
    }
    setTabPaths([...tabs.paths.filter((each) => each !== tabs.preview), inTree].slice(-30), inTree)
  }, [inTree, tabKey, tabs.key, typing === null])
  const keepTab = (path: string) => tabs.preview === path && setTabPaths(tabs.paths, null)
  // A file that is gone, or moved, has no tab.
  const shownTabs = tabs.key === tabKey && view ? tabs.paths.filter((each) => view.files.includes(each)) : []
  const openTab = (path: string) => (/\.md$/i.test(path) ? openFile(path) : openOther(path))
  function closeTab(path: string) {
    const at = shownTabs.indexOf(path)
    const rest = shownTabs.filter((each) => each !== path)
    setTabPaths(tabs.paths.filter((each) => each !== path), tabs.preview === path ? null : tabs.preview)
    // The tab of the page closes: the page goes to the tab beside it.
    if (path === inTree && rest.length > 0) openTab(rest[Math.min(at, rest.length - 1)])
  }
  // A second document of the project, read beside the one on the page. It is only read: the page keeps the comments and the typing.
  const [compareWith, setCompareWith] = useState<string | null>(null)
  const [compared, setCompared] = useState<{ path: string; text: string; error?: string } | null>(null)
  useEffect(() => setCompareWith(null), [project])
  useEffect(() => {
    if (!compareWith || !project) return setCompared(null)
    let current = true
    // Read again when the open document changes: an agent may have written the other one meanwhile.
    window.mate.readFile(`projects/${project}/${compareWith}`).then(
      (read) => current && setCompared({ path: compareWith, text: read.text }),
      (caught) => current && setCompared({ path: compareWith, text: '', error: reason(caught, 'Could not read that file.') })
    )
    return () => {
      current = false
    }
  }, [compareWith, project, view?.text])
  /** What can be put beside the open document: the other markdown files of the project. */
  const compareActs = (): Act[] => [
    ...(compareWith ? [{ label: 'Stop comparing', hint: 'Compare', run: () => setCompareWith(null) }] : []),
    ...(view?.files ?? []).filter((each) => /\.md$/i.test(each) && each !== inTree).map((each) => ({ label: `Compare with ${each}`, hint: 'Compare', run: () => setCompareWith(each) }))
  ]
  // What an ID opens, but not the document it is in: its own id in its front matter links to itself.
  const refsHere = useMemo(() => Object.fromEntries(Object.entries(recordSet.refs).filter(([, where]) => where !== inTree)), [recordSet.refs, inTree])

  /** The files of the open project, or of one folder of it when it is pinned. */
  const filesTree = (view: DocumentView, folder = '') => (
    <Tree
      paths={folder ? view.files.filter((each) => each.startsWith(`${folder}/`)) : view.files}
      folders={folder ? view.folders.filter((each) => each.startsWith(`${folder}/`)) : view.folders}
      base={folder ? `${folder}/` : ''}
      unfolded={folder ? '' : undefined}
      icons={folderIcons}
      onMove={moveTo}
      final={view.final.map((each) => `${view.draftsIn}${each}`)}
      draftsIn={view.draftsIn}
      onNewDraft={(folder) => (setNamingIn(folder), setNaming(''))}
      onNewFile={(folder) => (setNamingIn(`/${folder}`), setNaming(''))}
      current={inTree}
      onOpen={openFile}
      onKeep={keepTab}
      onReveal={openOther}
      onMenu={(path, folder) => [
        ...(folder ? [{ label: 'Set Icon…', run: () => setIconing({ folder: path, value: folderIcons[path] && !isBuiltIn(folderIcons[path]) ? folderIcons[path] : '' }) }] : []),
        ...(folder ? [{ label: pins.includes(path) ? 'Unpin from the Top' : 'Pin to the Top', run: () => void pinFolder(path, !pins.includes(path)) }] : []),
        ...(folder ? [{ label: 'New Folder Inside…', run: () => setMaking(`${path}/`) }, { label: 'Publish to the Shelf…', run: () => void publishFolder(path) }] : [{ label: 'Open', run: () => (/\.md$/i.test(path) ? openFile(path) : openOther(path)) }]),
        ...(movable(path) ? [{ label: 'Move To…', run: () => setMoving({ from: path, to: '' }) }] : []),
        ...(movable(path) && !folder ? [{ label: 'Rename…', run: () => setRenamingFile({ from: path, name: path.split('/').pop()! }) }] : []),
        null,
        { label: 'Show in Finder', run: () => void window.mate.revealFile(`projects/${view.project}/${path}`) }
      ]}
    />
  )

  // With no context open, the window greets as Xcode does. Settings still open over it.
  if (!contextDir && !settingsOpen) return <Welcome error={error} onOpen={() => void openContext()} onNew={() => void newContext()} onTour={() => void takeTour()} onReopen={(dir) => void reopenContext(dir)} />

  return (
    <div
      className={settingsOpen ? 'app full' : compareWith ? 'app comparing' : 'app'}
      style={{ '--rail-w': `${rail}px`, '--margin-w': `${margin}px` } as CSSProperties}
      onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
      onDrop={dropped}
    >
      <aside className="rail">
        <Divider which="rail" width={rail} set={setRail} />
        <header className="bar">
          <span className="acts">
            {/* The button is its shortcut, so the key is learned by looking. */}
            <button className="quiet key" title="Go to a file, or do something" aria-label="Go to, or do" onClick={() => setPalette(acts())}>
              {document.documentElement.dataset.platform === 'mac' ? '⌘K' : 'Ctrl+K'}
            </button>
          </span>
        </header>
        <div className="scroll">
          {/* With no context there is one thing to do. With one, its name heads the rail, and another is a small step away. */}
          {contextDir && (
            <div className="context" {...onRightClick(contextMenu)}>
              <Icon name="context" />
              {renaming?.what === 'context' ? (
                renameField('New name of the context')
              ) : (
                <h2 className="renamable" title={`${contextDir}\nClick to rename it.`} onClick={() => setRenaming({ what: 'context', name: contextName ?? '' })}>
                  {contextName}
                </h2>
              )}
              <button className="quiet tool" title="Open another context, start one, or rename this one" aria-label="Context" {...dropMenu(contextMenu)}>
                <Icon name="down" size={14} />
              </button>
            </div>
          )}
          {contextDir && (
            <input
              className="search"
              type="search"
              value={query}
              placeholder="Search this context"
              aria-label="Search this context"
              onChange={(event) => setQuery(event.target.value)}
              title="Enter: the passages closest in meaning, whole, on the page"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setQuery('')
                if (event.key === 'Enter') ask(query)
              }}
            />
          )}
          {contextDir && mindingLeft > 0 && readingLeft === 0 && (
            <p className="meta hint" role="status">
              Learning what {mindingLeft === 1 ? '1 file says' : `${mindingLeft} files say`}, for search by meaning.
            </p>
          )}
          {contextDir && readingLeft > 0 && (
            <p className="meta hint" role="status">
              Reading {readingLeft === 1 ? '1 PDF or Word file' : `${readingLeft} PDF and Word files`}, so that search finds what is in them.
            </p>
          )}
          {contextDir && hits && (
            <>
              <h2>{hits.length === 0 ? 'No matches' : hits.length === 1 ? '1 match' : `${hits.length} matches`}</h2>
              <ul>
                {hits.map((hit, index) => (
                  <li key={index}>
                    <button className="row hit" onClick={() => openHit(hit)}>
                      <span className={`kind ${hit.kind}`}>{hit.thread ? 'Comment' : KINDS[hit.kind].label}</span>
                      <span className="where">{hit.title}{hit.project && ` · ${hit.project}`}</span>
                      <span className="snippet">{hit.before}<b>{hit.match}</b>{hit.after}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {/* What the words do not find, the meaning may: passages close to the question, in any of the languages. */}
              {close && close.hits.length > 0 && (
                <>
                  <h2>
                    Close in meaning
                    <button className="quiet see" title="The passages whole, grouped by document, on the page. Enter in the search does the same." onClick={() => ask(query)}>
                      See them whole
                    </button>
                  </h2>
                  <ul>
                    {close.hits.map((hit, index) => (
                      <li key={index}>
                        <button className="row hit close" onClick={() => openHit(hit)}>
                          <span className={`kind ${hit.kind}`}>{KINDS[hit.kind].label}</span>
                          <span className="where">{hit.title}{hit.project && ` · ${hit.project}`}</span>
                          <span className="snippet">{hit.match}{hit.after}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {close?.missing && <p className="meta hint">{close.missing}</p>}
              {close && !close.missing && close.hits.length === 0 && hits.length === 0 && <p className="meta hint">Nothing is close in meaning either.</p>}
            </>
          )}
          {contextDir && !hits && (
            <>
              {/* Any folder can be opened. What it lacks to be a context that is kept, the reader is asked about. */}
              {lacks.shape && (
                <p className="meta hint ask">
                  This folder is not a context yet.
                  <button title="Makes shelf/, dropbox/ and projects/ here. What is in the folder stays as it is." onClick={() => void settle(window.mate.shapeContext, 'Could not make the folders.')}>
                    Make it a context
                  </button>
                </p>
              )}
              {lacks.git && (
                <p className="meta hint ask">
                  It is in no git repository, so it has no history.
                  <button title="Runs git init here. Nothing is committed, and nothing connects anywhere." onClick={() => void settle(window.mate.trackContext, 'Could not start the repository.')}>
                    Start a repository
                  </button>
                </p>
              )}
              {/* What is true now, for every project. A document is read from here, and taken down from the page. */}
              {shelf.length > 0 && (
                <details className="section shelf" open={shelfOpen} onToggle={(event) => setShelfOpen(event.currentTarget.open)}>
                  <summary>Shelf</summary>
                  <Tree
                    paths={shelf}
                    current={reading?.kind === 'shelf' ? reading.path.slice('shelf/'.length) : null}
                    onOpen={(path) => void read(`shelf/${path}`)}
                    onReveal={(path) => isTwinned(path) && void read(`shelf/${path}`)}
                    onMenu={(path, folder) => [
                      ...(folder ? [] : [{ label: 'Open', run: () => void read(`shelf/${path}`), enabled: /\.md$/i.test(path) || isTwinned(path) }]),
                      { label: 'Show in Finder', run: () => void window.mate.revealFile(`shelf/${path}`) }
                    ]}
                  />
                </details>
              )}
              {/* What else is in the context: its dropbox, and anything that is not a project. Read here, or shown in Finder. */}
              {loose.length > 0 && (
                <details className="section context-files">
                  <summary>Context</summary>
                  <Tree
                    paths={loose}
                    current={reading && reading.project === null && reading.kind !== 'shelf' ? reading.path : null}
                    unfolded="dropbox"
                    onOpen={(path) => void read(path)}
                    onReveal={(path) => (isTwinned(path) ? void read(path) : void window.mate.revealFile(path))}
                    onMenu={(path, folder) => [
                      ...(folder ? [] : [{ label: 'Open', run: () => void read(path), enabled: /\.md$/i.test(path) || isTwinned(path) }]),
                      { label: 'Show in Finder', run: () => void window.mate.revealFile(path) }
                    ]}
                  />
                </details>
              )}
              <h2 className="head" {...onRightClick(projectsMenu)}>
                Projects
                <button className="quiet tool" title="A new project, or one you bring in" aria-label="New project" {...dropMenu(projectsMenu)}>
                  <Icon name="plus" size={14} />
                </button>
              </h2>
              {projects.length === 0 && <p className="meta hint">No projects here yet.</p>}
              <ul className="projects">
                {projects.map((name) => (
                  <li key={name}>
                    <button
                      className={project === name ? 'row project active' : 'row project'}
                      onClick={() => openProject(name)}
                      {...(view && project === name ? dropOn('', moveTo) : {})}
                      {...onRightClick(() => projectMenu(name))}
                    >
                      <Icon name="project" />
                      {name}
                    </button>
                    {view && project === name && (
                      <button className="quiet tool more" title="New document, folder or source, and the project's name" aria-label={`${name}: more`} {...dropMenu(() => projectMenu(name))}>
                        <Icon name="more" />
                      </button>
                    )}
                    {view && project === name && review && (
                      <div className="steering">
                        <button className={pullsOpen ? 'row active' : 'row'} title={`Checked out from ${review.headRef}. Its review, its changes, and the merge.`} onClick={openPulls}>
                          <Icon name="pull" />#{review.number} {review.title}
                        </button>
                      </div>
                    )}
                    {view && project === name && (view.intents || view.principles) && (
                      <div className="steering">
                        {([['intents', 'Intents', 'Which way this project leans. An agent follows it.'], ['principles', 'Principles', 'The rules of engagement for this project. An agent follows them.']] as const).map(
                          ([key, label, title]) =>
                            view[key] && (
                              <button
                                key={key}
                                className={reading?.path === (view.steering[`${key}.md`].own ? `projects/${view.project}/${key}.md` : `${key}.md`) ? 'row active' : 'row'}
                                title={view.steering[`${key}.md`].own ? title : `${label} of the context. This project has none of its own, so these steer it.`}
                                onClick={() => (view.steering[`${key}.md`].own ? openFile(`${key}.md`) : void read(`${key}.md`))}
                              >
                                <Icon name={key} />
                                {label}
                              </button>
                            )
                        )}
                      </div>
                    )}
                    {/* The pages that take the middle of the window, one at a time: rows like Intents and Principles above them. */}
                    {view && project === name && (
                      <div className="steering pages" role="group" aria-label="Pages of this project">
                        {recordSet.records.length > 0 && (
                          <button className={recordsOpen ? 'row active' : 'row'} aria-pressed={recordsOpen} title="The documents of this project that name an id in their front matter, and what needs you" onClick={() => (recordsOpen ? setRecordsOpen(false) : openRecords())}>
                            <Icon name="properties" />
                            Records <span className="count">{recordSet.records.length}</span>
                          </button>
                        )}
                        <button className={graphOpen ? 'row active' : 'row'} aria-pressed={graphOpen} title="The documents that link to one another with [[name]], drawn as a graph" onClick={() => (graphOpen ? setCentre(null) : openGraph())}>
                          <Icon name="graph" />
                          Graph
                        </button>
                        <button className={referencesOpen ? 'row active' : 'row'} aria-pressed={referencesOpen} title="Places outside this context that agents are told of, without bringing them in" onClick={() => (referencesOpen ? setCentre(null) : openReferences())}>
                          <Icon name="link" />
                          References{references.length > 0 && <> <span className="count">{references.length}</span></>}
                        </button>
                      </div>
                    )}
                    {view && project === name && (() => {
                      // A pin on a folder that has gone shows nothing. Its pin stays until the reader takes it off, or the folder comes back.
                      const there = pins.filter((folder) => view.folders.includes(folder) || view.files.some((each) => each.startsWith(`${folder}/`)))
                      if (there.length === 0) return null
                      return (
                        <div className="pinned">
                          <p className="meta">Pinned</p>
                          {there.map((folder) => (
                            <details key={folder} open={inTree?.startsWith(`${folder}/`) ?? false}>
                              <summary title={folder}>
                                {folderPicture(folderIcons, folder)}
                                {folder.split('/').pop()}
                                <button
                                  className="add"
                                  title="Unpin"
                                  aria-label={`Unpin ${folder.split('/').pop()}`}
                                  onClick={(event) => (event.preventDefault(), event.stopPropagation(), void pinFolder(folder, false))}
                                >
                                  <Icon name="close" size={13} />
                                </button>
                              </summary>
                              <ul className="tree">{filesTree(view, folder)}</ul>
                            </details>
                          ))}
                        </div>
                      )
                    })()}
                    {view && project === name && Object.keys(tagged).length > 0 && (
                      <div className="tabs tree-view" role="group" aria-label="Show the files">
                        <button className={byTag ? 'quiet' : 'active'} aria-pressed={!byTag} onClick={() => setByTag(false)}>Files</button>
                        <button className={byTag ? 'active' : 'quiet'} aria-pressed={byTag} title="The files under the tags their front matter names. A slash nests a tag: work/clients." onClick={() => setByTag(true)}>Tags</button>
                      </div>
                    )}
                    {view && project === name && byTag && Object.keys(tagged).length > 0 && (() => {
                      const shown = tagPaths(tagged)
                      const final = view.final.map((each) => `${view.draftsIn}${each}`)
                      return (
                        <Tree
                          paths={[...shown.keys()]}
                          unfolded=""
                          folderIcon="tag"
                          final={[...shown].filter(([, real]) => final.includes(real)).map(([path]) => path)}
                          current={tagRow !== null && shown.get(tagRow) === inTree ? tagRow : ([...shown].find(([, real]) => real === inTree)?.[0] ?? null)}
                          onOpen={(path) => (setTagRow(path), openFile(shown.get(path)!))}
                          onReveal={(path) => openOther(shown.get(path)!)}
                          onMenu={(path, folder) =>
                            folder
                              ? [{ label: `Search for #${path}`, run: () => setQuery(`#${path}`) }]
                              : [{ label: 'Open', run: () => openFile(shown.get(path)!) }, null, { label: 'Show in Finder', run: () => void window.mate.revealFile(`projects/${view.project}/${shown.get(path)}`) }]
                          }
                        />
                      )
                    })()}
                    {view && project === name && !(byTag && Object.keys(tagged).length > 0) && (
                      filesTree(view)
                    )}
                    {view && project === name && (
                      <div className="tree-new">
                        {renaming?.what === 'project' ? (
                          renameField('New name of the project')
                        ) : moveProjectInto !== null ? (
                          moveIntoForm()
                        ) : iconing !== null ? (
                          <div className="icon-picker" role="group" aria-label={`Icon of ${iconing.folder.split('/').pop()}`}>
                            <form
                              onSubmit={(event) => {
                                event.preventDefault()
                                void giveIcon(iconing.folder, iconing.value.trim() === '' ? null : iconing.value)
                              }}
                            >
                              <input
                                autoFocus
                                value={iconing.value}
                                placeholder={`An emoji for ${iconing.folder.split('/').pop()}`}
                                aria-label="An emoji"
                                title={document.documentElement.dataset.platform === 'mac' ? 'Control-Command-Space opens the emoji picker' : 'An emoji'}
                                onChange={(event) => setIconing({ ...iconing, value: event.target.value })}
                                onKeyDown={(event) => event.key === 'Escape' && setIconing(null)}
                              />
                              <button className="primary">Set</button>
                              <button type="button" className="quiet" title="Take the picture off" onClick={() => void giveIcon(iconing.folder, null)}>Reset</button>
                              <button type="button" className="quiet" onClick={() => setIconing(null)}>Cancel</button>
                            </form>
                            <div className="choices">
                              {FOLDER_ICONS.map((name) => (
                                <button key={name} type="button" className="quiet" aria-label={name} title={name} onClick={() => void giveIcon(iconing.folder, name)}>
                                  <Icon name={name} />
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : renamingFile !== null ? (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault()
                              const done = renamingFile
                              setRenamingFile(null)
                              void renameFileTo(done.from, done.name)
                            }}
                          >
                            <input
                              autoFocus
                              value={renamingFile.name}
                              aria-label={`New name of ${renamingFile.from.split('/').pop()}`}
                              onChange={(event) => setRenamingFile({ ...renamingFile, name: event.target.value })}
                              onKeyDown={(event) => event.key === 'Escape' && setRenamingFile(null)}
                              onBlur={() => setRenamingFile(null)}
                            />
                          </form>
                        ) : moving !== null ? (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault()
                              void moveTo(moving.from, moving.to.trim().replace(/^\/+|\/+$/g, '')).then(() => setMoving(null))
                            }}
                          >
                            <input
                              autoFocus
                              list="project-folders"
                              value={moving.to}
                              placeholder={`Move ${moving.from.split('/').pop()} to… (empty: the project)`}
                              aria-label={`The folder to move ${moving.from.split('/').pop()} to`}
                              onChange={(event) => setMoving({ ...moving, to: event.target.value })}
                              onKeyDown={(event) => event.key === 'Escape' && setMoving(null)}
                              onBlur={() => setMoving(null)}
                            />
                            <datalist id="project-folders">{view.folders.map((each) => <option key={each} value={each} />)}</datalist>
                          </form>
                        ) : linking !== null ? (
                          <form onSubmit={addLink}>
                            <input
                              autoFocus
                              disabled={linking.busy}
                              value={linking.link}
                              placeholder={linking.busy ? 'Fetching…' : 'https://… (sent to your Firecrawl)'}
                              aria-label="Address of the page to add"
                              title="Your Firecrawl turns the page into markdown. Only the address leaves this computer."
                              onChange={(event) => setLinking({ link: event.target.value, busy: false })}
                              onKeyDown={(event) => event.key === 'Escape' && !linking.busy && setLinking(null)}
                              onBlur={() => linking.link.trim() === '' && setLinking(null)}
                            />
                          </form>
                        ) : making !== null ? (
                          <form onSubmit={newFolder}>
                            <input
                              autoFocus
                              value={making}
                              placeholder="Folder"
                              aria-label="Name of the new folder"
                              title="A path goes from the project. Only the last folder is new."
                              onChange={(event) => setMaking(event.target.value)}
                              onKeyDown={(event) => event.key === 'Escape' && setMaking(null)}
                              onBlur={() => making.trim() === '' && setMaking(null)}
                            />
                          </form>
                        ) : naming === null ? null : (
                          <form onSubmit={newDraft}>
                            <input
                              autoFocus
                              value={naming}
                              placeholder={namingIn.startsWith('/') ? `Name of the file in ${namingIn.slice(1) || 'the project'}` : namingIn ? `Name of the document in ${namingIn}` : 'Name of the document'}
                              aria-label={namingIn.startsWith('/') ? 'Name of the new file' : 'Name of the new document'}
                              onChange={(event) => setNaming(event.target.value)}
                              onKeyDown={(event) => event.key === 'Escape' && setNaming(null)}
                              onBlur={(event) => naming.trim() === '' && !event.currentTarget.form?.contains(event.relatedTarget) && setNaming(null)}
                            />
                            {!namingIn.startsWith('/') && templates.length > 0 && (
                              <select aria-label="Template of the new document" title="The files in templates/ of the context. {{title}} and {{date}} in one are filled in." value={template} onChange={(event) => (setTemplate(event.target.value), event.currentTarget.form?.querySelector('input')?.focus())}>
                                <option value="">Blank</option>
                                {templates.map((name) => (
                                  <option key={name} value={name}>
                                    {name.replace(/\.md$/i, '')}
                                  </option>
                                ))}
                              </select>
                            )}
                          </form>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <div className="tree-new project-new">
                {founding === null ? null : (
                  <form onSubmit={newProject}>
                    <input
                      autoFocus
                      value={founding}
                      placeholder="Name of the project"
                      aria-label="Name of the new project"
                      onChange={(event) => setFounding(event.target.value)}
                      onKeyDown={(event) => event.key === 'Escape' && setFounding(null)}
                      onBlur={(event) => founding.trim() === '' && !event.currentTarget.form?.contains(event.relatedTarget) && setFounding(null)}
                    />
                    {projectTemplates.length > 0 && (
                      <select aria-label="Template of the new project" title="The folders in templates/ of the context. {{title}} and {{date}} in its markdown files are filled in." value={projectTemplate} onChange={(event) => (setProjectTemplate(event.target.value), event.currentTarget.form?.querySelector('input')?.focus())}>
                        <option value="">Blank</option>
                        {projectTemplates.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                  </form>
                )}
              </div>
              {tags.length > 0 && (
                <details className="tag-list">
                  <summary>Tags</summary>
                  <div className="tags">
                    {tags.map(({ tag, count }) => (
                      <button key={tag} className="tag" title={`Every document, comment and passage with #${tag}`} onClick={() => setQuery(`#${tag}`)}>
                        #{tag} <span className="count">{count}</span>
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
        <UpdateNotice />
        {/* Older versions left files of comments in the projects. The reader is offered to take them out; nothing is moved unasked. */}
        {contextDir && (tidy || tidied) && (
          <footer className="rail-foot">
            {tidy && (
              <button className="quiet" title="Mate now keeps comments in the context, not in your projects. This takes out what older versions left. It is asked once." onClick={() => void cleanUpProjects()}>
                Clean up projects…
              </button>
            )}
            {tidied && <span className="meta" role="status">{tidied}</span>}
          </footer>
        )}
        {/* Git is the history of a context. A commit is the reader's act, like publishing: nothing is committed for them. */}
        {contextDir && !lacks.git && (
          <footer className="rail-foot">
            {committing === null ? (
              <>
                <button className="quiet" title="Put what has changed in this context into one git commit" onClick={() => void startCommit()}>
                  <Icon name="commit" />
                  Commit…
                </button>
                {committed && <span className="meta" role="status">{committed}</span>}
              </>
            ) : (
              <form onSubmit={commit}>
                <input
                  autoFocus
                  value={committing.words}
                  placeholder={`What changed, in ${files(committing.files)}`}
                  aria-label="What this commit is"
                  onChange={(event) => setCommitting({ ...committing, words: event.target.value })}
                  onKeyDown={(event) => event.key === 'Escape' && setCommitting(null)}
                  onBlur={() => committing.words.trim() === '' && setCommitting(null)}
                />
              </form>
            )}
          </footer>
        )}
      </aside>
      <main className="center">
        {historyPath && <History path={historyPath} onClose={() => setHistoryPath(null)} />}
        {pullsOpen && view && (
          <PullRequests
            project={view.project}
            onOpen={(where) => openFile(where)}
            onChanged={refreshProject}
            onClose={() => setPullsOpen(false)}
          />
        )}
        {centre === 'table' && view && <Table project={view.project} path={tablePath} onClose={() => setCentre(null)} />}
        {referencesOpen && <References items={references} onChange={setReferences} onClose={() => setCentre(null)} />}
        {graphOpen && view && (
          <Graph
            project={view.project}
            open={reading ? reading.path : documentPath()}
            onOpen={(where) => (setCentre(null), openContextPath(where))}
            onClose={() => setCentre(null)}
          />
        )}
        {recordsOpen && view && (
          <Records
            project={view.project}
            records={recordSet.records}
            canMake={trustedHere && view.files.includes('tools/repo.py')}
            canBuild={trustedHere && view.files.includes('tools/build-docs.sh')}
            trusted={trustedHere}
            onOpen={(where) => (setRecordsOpen(false), openFile(where))}
            onChanged={refreshProject}
            onBuilt={(where) => void window.mate.revealFile(`projects/${view.project}/${where}`).catch(() => {})}
            onClose={() => setRecordsOpen(false)}
          />
        )}
        {settingsOpen && (
          <Settings
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {/* A question takes the page. The draft stays as it was beneath it, and is back when the question is closed. */}
        {inquiry && (
          <Question
            question={inquiry.question}
            found={inquiry.found}
            label={(hit) => KINDS[hit.kind].label}
            judgeHost={judgeHost}
            judged={judged?.for === inquiry.question ? judged : null}
            onJudge={judge}
            onUnjudge={() => setJudged(null)}
            onOpen={(hit) => {
              setInquiry(null)
              void openHit(hit)
            }}
            onClose={() => setInquiry(null)}
          />
        )}
        <header className="bar" hidden={inquiry !== null || settingsOpen || historyPath !== null || pullsOpen || centre !== null}>
          {/* The title of the page, as a Mac app has it: the name, and under it where it is. */}
          {onPage && (
            <span className="title">
              <strong>Agent</strong>
              <span className="meta">{view.project}</span>
            </span>
          )}
          {onPage && <span className="acts move"><button className="quiet" onClick={toMargin}>Back to the margin</button></span>}
          {!onPage && reading && (
            <span className="title" title={reading.path}>
              <strong><Icon name={fileIcon(reading.path.split('/').slice(reading.project ? 2 : 0).join('/'))} />{reading.path.split('/').pop()}</strong>
              <span className="meta"><span className={`kind ${reading.kind}`}>{KINDS[reading.kind].label}</span> {reading.path}</span>
            </span>
          )}
          {!onPage && reading && tagChips(shownTags)}
          {!onPage && reading?.twin && !showsPages && <span className="meta aside">Its text, as Mate took it out</span>}
          {!onPage && reading && isPaged(reading.path) && (
            <span className="tabs view-as" role="group" aria-label="Show as">
              {[true, false].map((pages) => (
                <button key={String(pages)} className={`quiet ${showsPages === pages ? 'active' : ''}`} aria-pressed={showsPages === pages} onClick={() => showAs(pages)}>
                  {pages ? 'Pages' : 'Text'}
                </button>
              ))}
            </span>
          )}
          {!onPage && reading?.twin && (
            <span className="acts">
              <button className="quiet" title="The file itself, in the file manager" onClick={() => void window.mate.revealFile(reading.path)}>
                Show the original
              </button>
            </span>
          )}
          {!onPage && reading?.kind === 'shelf' && !reading.twin && view && (
            <span className="acts">
              <button className="quiet" title="A copy the project owns. The shelf keeps its own." onClick={() => void takeDown()}>
                Take a copy into {view.project}
              </button>
            </span>
          )}
          {/* Not for a note about a file that was left outside: the note is the exit that file took. */}
          {!onPage &&
            reading &&
            view &&
            !reading.path.endsWith('.source.md') &&
            (reading.path.startsWith('dropbox/') || reading.path.startsWith(`projects/${view.project}/dropbox/`)) && (
            <span className="acts">
              <button className="quiet" title="It leaves the dropbox and becomes a document of this project." onClick={() => void takeDown()}>
                {view.draftsIn ? 'Pull into draft/' : 'Pull into the project'}
              </button>
            </span>
          )}
          {!onPage && steering && view && (
            <span className="acts">
              {steerPage.typing === null ? (
                <button className="quiet" onClick={() => steerPage.begin(readingPath === `${steering}.md` ? reading?.text ?? '' : view[steering])}>Edit</button>
              ) : (
                <>
                  <button className="quiet" disabled={steerPage.typing === steerPage.base} onClick={steerPage.save}>Save</button>
                  <button className="quiet" onClick={steerPage.cancel}>Cancel</button>
                </>
              )}
            </span>
          )}
          {!onPage && !reading && view && (
            <span className="title" title={file ?? view.project}>
              <strong>{file !== null && <Icon name={outside ? fileIcon(file.replace(/^\//, '')) : 'text'} />}{file ?? view.project}</strong>
              {file !== null && <span className="meta">{view.project}</span>}
            </span>
          )}
          {!onPage && !reading && file !== null && tagChips(shownTags)}
          {!onPage && !reading && file !== null && (
            <span className="acts">
              {publishing !== null ? (
                <form className="publish" onSubmit={publishDraft}>
                  <input
                    autoFocus
                    list="shelf-names"
                    value={publishing}
                    aria-label="Name on the shelf"
                    title="The name of the document on the shelf. One that is there is replaced, and kept as history."
                    onChange={(event) => setPublishing(event.target.value)}
                    onKeyDown={(event) => event.key === 'Escape' && setPublishing(null)}
                  />
                  {/* A draft is published as markdown, so only a markdown document of the shelf is a name to publish over. */}
                  <datalist id="shelf-names">{shelf.filter((each) => !isTwinned(each)).map((each) => <option key={each} value={each} />)}</datalist>
                  <button className="primary">Publish</button>
                  <button type="button" className="quiet" onClick={() => setPublishing(null)}>Cancel</button>
                </form>
              ) : tagging !== null ? (
                <form className="publish" onSubmit={saveTags}>
                  <input
                    autoFocus
                    value={tagging}
                    placeholder="work/clients, legal"
                    aria-label="Tags of the document"
                    title="Comma between tags. A slash nests one. They are written in the front matter of the file."
                    onChange={(event) => setTagging(event.target.value)}
                    onKeyDown={(event) => event.key === 'Escape' && setTagging(null)}
                  />
                  <button className="primary">Save</button>
                  <button type="button" className="quiet" onClick={() => setTagging(null)}>Cancel</button>
                </form>
              ) : typing === null ? (
                <>
                  <BarButton icon="editor" label="Open in editor" title="Open it in your editor, at the comment or the selection" onClick={() => void openInEditor()} />
                  {trustedHere && (
                    <BarButton icon="history" label="History" title="What changed since the last commit, and each commit that changed it" onClick={() => openHistory()} />
                  )}
                  <BarButton icon="chat" label="Chat about this" title="Start a new conversation with an agent about this file" onClick={() => setFreshChat(true)} />
                  <BarButton icon="edit" label="Edit" onClick={edit} />
                  <BarButton icon="compare" label="Compare…" title="Read another document of this project beside this one" onClick={() => setPalette(compareActs())} />
                  {file.toLowerCase().endsWith('.md') && (
                    <>
                      <BarButton icon="tag" label="Tags…" title="The tags of this document, in its front matter" onClick={() => setTagging(tagsOf(view?.text ?? '').map((each) => each.tag).join(', '))} />
                      <BarButton icon="properties" label="Properties…" title="The fields of this document's front matter: what can be added, and what each does" onClick={() => openProps()} />
                      <BarButton icon="link" label="Linked from…" title="The documents that link here with [[name]]" onClick={() => void showLinkedFrom()} />
                    </>
                  )}
                  {trustedHere && buildTarget && (
                    <BarButton icon="publish" label="Build…" title="A Word file of this, with the repository's tools/build-docs.sh. It goes to dist/ and is shown." onClick={() => void build(buildTarget)} />
                  )}
                  {!outside && <BarButton icon="publish" label="Publish…" fit={statusOf(view?.text ?? '') === 'final'} title={statusOf(view?.text ?? '') === 'final' ? 'The document is final. Put it on the shelf, which every project of the context reads as true.' : 'Put this document on the shelf, which every project of the context reads as true.'} onClick={() => setPublishing(publishName(file))} />}
                </>
              ) : (
                <>
                  <button className="quiet" title={document.documentElement.dataset.platform === 'mac' ? '⌘S' : 'Ctrl+S'} disabled={typing === based.current} onClick={() => void save()}>Save</button>
                  <button className="quiet" onClick={() => void save().then((saved) => saved && setTyping(null))}>Done</button>
                </>
              )}
            </span>
          )}
        </header>
        {!(inquiry !== null || settingsOpen || historyPath !== null || pullsOpen || centre !== null) && <Tabs paths={shownTabs} current={inTree} preview={tabs.preview} onOpen={openTab} onKeep={keepTab} onClose={closeTab} />}
        <div className="scroll" hidden={inquiry !== null || settingsOpen || historyPath !== null || pullsOpen || centre !== null}>
          {/* A file the reader is deciding about. It leaves by one of the exits. There is no exit where it is just remembered. */}
          {/* The card of a reference a [[link]] named. It is outside the context, so it is shown where it lies and never opened here. */}
          {view && referenceCard !== null && (() => {
            const named = referenceNamed(references, referenceCard)
            if (!named) return null
            return (
              <div className="source">
                <p><strong>{named.reference.name}</strong>{named.inside && <span className="meta"> / {named.inside}</span>}</p>
                <p className="meta">{`A reference, outside this context: ${named.reference.path}${named.inside ? `/${named.inside}` : ''}`}</p>
                {named.reference.about && <p>{named.reference.about}</p>}
                <p className="acts">
                  <button disabled={!named.reference.there} onClick={() => void window.mate.revealReference(referenceCard).catch((caught) => setError(reason(caught, 'Could not show that.')))}>
                    Show it in {document.documentElement.dataset.platform === 'mac' ? 'Finder' : 'the file manager'}
                  </button>
                  <button className="quiet" onClick={() => setReferenceCard(null)}>Close</button>
                </p>
              </div>
            )
          })()}
          {view &&
            sources.map((source) => (
              <div key={source.where} className="source">
                <p><strong>{source.name}</strong></p>
                <p className="meta">{source.inContext ? `In this project: ${source.where}` : `Not in this context: ${source.where}`}</p>
                <p className="acts">
                  {source.inContext ? (
                    <button
                      onClick={() =>
                        window.mate.revealFile(source.inContext!).catch((caught) => setError(reason(caught, 'Could not show that file.')))
                      }
                    >
                      Show it in {document.documentElement.dataset.platform === 'mac' ? 'Finder' : 'the file manager'}
                    </button>
                  ) : source.folder ? (
                    <button
                      title={`A copy of the whole folder in projects/${view.project}/, as material. Search reads it.${source.id ? '' : ' You choose the folder once more, in the dialog of the system.'}`}
                      onClick={() => void copyFolder(source)}
                    >
                      {source.id ? 'Copy it into this project, with its folders' : 'Copy it into this project, with its folders…'}
                    </button>
                  ) : (
                    <button title="The file stays where it is. A note in the dropbox says where." onClick={() => void noteSource(source)}>
                      Leave it there, and note its path
                    </button>
                  )}
                  {source.markdown && !source.inContext && (
                    <button
                      title={source.id ? `A copy in ${view.draftsIn || 'the project'}, to work on.` : `A copy in ${view.draftsIn || 'the project'}, to work on. You choose the file once more, in the dialog of the system.`}
                      onClick={() => void pullSource(source)}
                    >
                      {source.id ? `Pull it into ${view.draftsIn || 'the project'}` : `Pull it into ${view.draftsIn || 'the project'}…`}
                    </button>
                  )}
                  {!source.markdown && !source.folder && !source.where.startsWith('scripts/') && (
                    <>
                      {isTable(source.name) && source.inContext && (
                        <button className="primary" title="The rows and columns, with a box under each column to filter by. A CSV or TSV can be changed here and is saved as it was written." onClick={() => openTable(source.where)}>
                          Open as a table
                        </button>
                      )}
                      {/* A file of the project has its text written beside it. One from outside has no beside, so its text is a new document of the project. */}
                      {isTwinned(source.name) && source.inContext && (
                        <button className={isTable(source.name) ? undefined : 'primary'} title="Mate takes the text out itself, with no agent, and writes it as a markdown file of the same name beside this one. The file stays where it is. A Word file keeps its headings, lists and tables." onClick={() => void extractBesideIt(source)}>
                          Save its text beside the file
                        </button>
                      )}
                      {isTwinned(source.name) && !source.inContext && (
                        <button className="primary" title="Mate takes the text out itself, with no agent, and writes it as a new document of this project. A Word file keeps its headings, lists and tables." onClick={() => void extractHere(source)}>
                          Make a document from its text
                        </button>
                      )}
                      <button title="Said to the agent in the open session, for a file Mate cannot read, or form it cannot see." onClick={() => void extract(source)}>
                        {isTwinned(source.name) ? 'Ask the agent to write it out' : 'Ask the agent to write out its text'}
                      </button>
                    </>
                  )}
                  {source.inContext && source.where.startsWith('scripts/') && (
                    <button title="Run this script here, given nothing. No agent is asked." onClick={() => run(`card:${source.where}`, source.where)}>
                      Run it
                    </button>
                  )}
                  <button className="quiet" onClick={() => settled(source)}>Close</button>
                </p>
                {outcome(`card:${source.where}`)}
              </div>
            ))}
          {onPage ? (
            <div className="page talk-page" ref={setPageSlot} />
          ) : reading && steerPage.typing !== null ? (
            <>
              {steerPage.error && <p className="error" role="alert">{steerPage.error}</p>}
              <Editor label={`The text of ${reading.path}`} value={steerPage.typing} onChange={steerPage.change} />
            </>
          ) : reading && showsPages ? (
            <Pages key={reading.path} path={reading.path} />
          ) : reading ? (
            <div className={`page prose ${reading.twin ? 'twin' : ''}`}>
              {reading.twin && !reading.text.trim() && <p className="meta">Mate found no text in this file. It may be locked, or hold pictures with no words in them.</p>}
              <Boundary what="This file" of={reading.text}>
                <Rendered text={reading.text} passages={passages} refs={refsHere} onRef={openFile} wiki={wikiHere(reading.path)} image={loadImage} />
              </Boundary>
            </div>
          ) : !view ? (
            <div className="empty"><p>Open a project on the left. The document is the page.</p></div>
          ) : file === null ? (
            <div className="empty">
              {view.drafts.length === 0 ? (
                <>
                  <p>This project has no document yet.</p>
                  <p className="acts">
                    <button className="primary" onClick={() => (setNamingIn(''), setNaming(''))}>New document</button>
                    <button onClick={() => void addSources()}>Add a source…</button>
                  </p>
                </>
              ) : (
                <p>This project has {view.drafts.length} drafts. Pick one on the left.</p>
              )}
            </div>
          ) : typing !== null ? (
            // The text of the file, to type in. What is saved is this text, with the comments kept where they are.
            <Editor
              label={`The text of ${file}`}
              value={typing}
              onChange={setTyping}
              onBlur={() => void save()}
              onKeyDown={(event) => {
                if (event.key !== 's' || !(event.metaKey || event.ctrlKey)) return
                event.preventDefault()
                void save()
              }}
            />
          ) : (
            <div className="page prose" ref={page} onMouseUp={pickPassage}>
              {/* Beside the text, not in it: the front matter stays in the page as the file has it. */}
              {!textFile && file.toLowerCase().endsWith('.md') && (hasProps(view.text) || propsOpen === file) && (
                <Properties
                  text={view.text}
                  open={propsOpen === file}
                  onOpen={(open) => setPropsOpen(open ? file : null)}
                  vocab={vocab}
                  kinds={recordSet.kinds}
                  onTags={() => setTagging(tagsOf(view.text).map((each) => each.tag).join(', '))}
                  onSet={(key, value) =>
                    void window.mate.setField(view.project, file, key, value).then(
                      (next) => (setView(next), setError(null)),
                      (caught) => setError(reason(caught, 'Could not change that field.'))
                    )
                  }
                />
              )}
              <Boundary what="This document" of={view.text}>
                <Rendered text={view.text} passages={passages} active={active} onPick={setActive} plain={textFile} refs={refsHere} onRef={openFile} wiki={wikiHere(documentPath())} image={loadImage} />
              </Boundary>
            </div>
          )}
          {/* Beside the page, not in it: the page holds the text of the file and nothing else. */}
          {popover && !composing && (
            <div className="popover menu" ref={floating} style={popover} role="toolbar" aria-label="Selected passage">
              <button className="quiet" onClick={() => compose('comment')}>Comment</button>
              <button className="quiet" onClick={() => compose('rewrite')}>Rewrite</button>
              <button className="quiet" onClick={() => compose('remove')}>Remove</button>
              <button className="quiet" title="What else in this context is close to this passage in meaning: notes, the shelf, other documents" onClick={nearSelection}>
                Near it
              </button>
              {projects.length > 1 && (
                <button className="quiet" title="Ask another project of this context to deal with this passage. It arrives in its dropbox." onClick={() => compose('send')}>
                  Send to project…
                </button>
              )}
            </div>
          )}
          {popover && mode === 'send' && (
            <div
              className="popover composer"
              ref={floating}
              style={{ ...popover, width: POPOVER_WIDTH }}
              role="dialog"
              aria-label="Send the selected passage to another project"
              onKeyDown={(event) => sends(event) && (event.preventDefault(), void sendRequest())}
            >
              <label className="meta">
                To{' '}
                <select value={sendTo} aria-label="The project to send it to" onChange={(event) => setSendTo(event.target.value)}>
                  {projects.filter((each) => each !== project).map((each) => <option key={each} value={each}>{each}</option>)}
                </select>
              </label>
              <textarea
                aria-label="What is wrong, and what is proposed"
                rows={3}
                autoFocus
                value={text}
                placeholder="What is wrong, and what you propose. The selected passage goes with it."
                onChange={(event) => setText(event.target.value)}
              />
              <footer>
                <button className="quiet" onClick={clearComment}>Cancel</button>
                <button className="primary" title={sendKey(enterKey)} disabled={!sendTo} onClick={sendRequest}>
                  Send…
                </button>
              </footer>
            </div>
          )}
          {popover && composing && mode !== 'send' && (
            <div
              className="popover composer"
              ref={floating}
              style={{ ...popover, width: POPOVER_WIDTH }}
              role="dialog"
              aria-label="Comment on the selected passage"
              onKeyDown={(event) => event.key === 'Enter' && (event.metaKey || event.ctrlKey) && void addComment()}
            >
              {suggestion !== null && (
                <textarea
                  className="replacement"
                  aria-label="Replacement"
                  rows={1}
                  autoFocus
                  value={suggestion}
                  placeholder="Nothing: the passage is removed"
                  onChange={(event) => setSuggestion(event.target.value)}
                />
              )}
              <textarea
                aria-label="Note"
                rows={2}
                autoFocus={suggestion === null}
                value={text}
                placeholder={suggestion === null ? 'Add a note' : 'Say why (optional)'}
                onChange={(event) => setText(event.target.value)}
              />
              <div className="chips">
                {QUICK_NOTES.map((quick) => (
                  <button key={quick.label} onClick={() => setText(quick.text)}>{quick.label}</button>
                ))}
              </div>
              <footer>
                <button className="quiet" onClick={clearComment}>Cancel</button>
                {assist?.present && (
                  <button
                    className="quiet"
                    disabled={!assist.available || drafting}
                    title={assist.available ? 'Written by the model on this computer. Nothing leaves it.' : assist.reason}
                    onClick={draft}
                  >
                    {drafting ? 'Writing…' : mode === 'rewrite' ? 'Draft the rewrite' : 'Draft the note'}
                  </button>
                )}
                <button className="primary" title={document.documentElement.dataset.platform === 'mac' ? '⌘↵' : 'Ctrl+Enter'} onClick={addComment}>Add to the file</button>
              </footer>
            </div>
          )}
        </div>
      </main>
      {compareWith && (
        <section className="center compare-col" aria-label="The document beside this one">
          <header className="bar">
            <span className="title">
              <strong title={compareWith}>{compareWith.split('/').pop()}</strong>
              <span className="meta">Beside {inTree?.split('/').pop() ?? 'the page'}. Read only.</span>
            </span>
            <button className="quiet tool" aria-label="Change the document beside this one" title="Put another document here" onClick={() => setPalette(compareActs())}>
              <Icon name="compare" size={16} />
            </button>
            <button className="quiet tool" aria-label="Stop comparing" title="Stop comparing" onClick={() => setCompareWith(null)}>
              <Icon name="close" size={12} />
            </button>
          </header>
          <div className="scroll">
            {compared?.error && <p className="error" role="alert">{compared.error}</p>}
            {compared && !compared.error && (
              <div className="page prose">
                <Boundary what="This document" of={compared.text}>
                  <Rendered text={compared.text} plain={!/\.md$/i.test(compared.path)} refs={refsHere} wiki={wikiHere(`projects/${project}/${compared.path}`)} image={loadImage} />
                </Boundary>
              </div>
            )}
          </div>
        </section>
      )}
      <aside className="margin">
        <Divider which="margin" width={margin} set={setMargin} />
        <div className="margin-main">
        <header className="bar">
          {reading && !view && 'Read only'}
          {view && (
            <span className="tabs" ref={tabsBar}>
              <button className={shown === 'review' ? 'quiet active' : 'quiet'} onClick={() => setTab('review')}>Review</button>
              {typing !== null && (
                <button className={shown === 'preview' ? 'quiet active' : 'quiet'} title="The page as it will be drawn, with its diagrams" onClick={() => setTab('preview')}>Preview</button>
              )}
              {noteTarget && (
                <button className={shown === 'notes' ? 'quiet active' : 'quiet'} title="Your note about this file" onClick={() => setTab('notes')}>
                  {fileNote.trim() ? 'Notes •' : 'Notes'}
                </button>
              )}
              <button className={shown === 'sessions' ? 'quiet active' : 'quiet'} title="The conversations with agents, in every project of this context. Invite an agent from here." onClick={() => setTab('sessions')}>Sessions</button>
              {!agentOnPage && (
                <button className={shown === 'agent' ? 'quiet active' : 'quiet'} title="The conversation that is open in this project" onClick={() => setTab('agent')}>Chat</button>
              )}
              {/* ponytail: a pane is a tab of the margin, so it hides the review and the agent.
                  Give it a column of its own when that gets in the way. */}
              {barPanes.map((each) => (
                <span key={each.name} className={pane === each ? 'pane-tab active' : fresh.includes(each.name) ? 'pane-tab fresh' : 'pane-tab'} {...onRightClick(() => paneMenu(each.name, true))}>
                  <button
                    className="quiet"
                    title={`panes/${each.name}`}
                    onClick={() => {
                      setTab(`pane:${each.name}`)
                      setFresh((marked) => marked.filter((name) => name !== each.name))
                    }}
                  >
                    {each.name.replace(/\.md$/i, '')}
                  </button>
                  <button className="quiet close" aria-label={`Close ${each.name.replace(/\.md$/i, '')}`} title="Close the pane. Its file stays. Right click for more." onClick={() => closePane(each.name)}>
                    <Icon name="close" size={10} />
                  </button>
                </span>
              ))}
              <button
                className="quiet"
                title="Start a pane, or open one that is closed"
                aria-label="Panes"
                {...dropMenu(() => [
                  ...closedPanes.map((each): Item => ({ label: each.name.replace(/\.md$/i, ''), run: () => setTab(`pane:${each.name}`) })),
                  ...(closedPanes.length > 0 ? [null] : []),
                  { label: 'New Pane…', run: () => setPaneNaming({ from: null, text: '' }) }
                ])}
              >
                <Icon name="plus" size={12} />
              </button>
            </span>
          )}
        </header>
        {paneNaming && (
          <form className="pane-name" onSubmit={(event) => void namePane(event)}>
            <input
              autoFocus
              aria-label={paneNaming.from ? 'New name of the pane' : 'Name of the new pane'}
              placeholder={paneNaming.from ? 'New name of the pane' : 'Name of the new pane'}
              value={paneNaming.text}
              onChange={(event) => setPaneNaming({ ...paneNaming, text: event.target.value })}
              onKeyDown={(event) => event.key === 'Escape' && setPaneNaming(null)}
            />
            <button className="primary" disabled={!paneNaming.text.trim()}>{paneNaming.from ? 'Rename' : 'Start'}</button>
            <button type="button" className="quiet" onClick={() => setPaneNaming(null)}>Cancel</button>
          </form>
        )}
        <div className="scroll">
          {error && <p className="error" role="alert">{error}</p>}
          {linking?.busy && (
            <p className="notice" role="status">
              <span className="spin" aria-hidden="true" /> Fetching {linking.link.trim()} through Firecrawl. A page can take up to a minute.
            </p>
          )}
          {opening && (
            <p className="notice" role="status">
              <span className="spin" aria-hidden="true" /> Opening {opening}. A file kept only in the cloud is fetched first, and that can take a minute.
            </p>
          )}
          {notice && <p className="notice" role="status">{notice}</p>}
          {reading && (!view || shown === 'review') && <p className="meta hint">{KINDS[reading.kind].note}</p>}
          {view && shown === 'preview' && (
            <div className="prose pane preview">
              <Boundary what="This preview" of={typed}>
                <Rendered text={typed} image={loadImage} />
              </Boundary>
            </div>
          )}
          {view && shown === 'notes' && noteTarget && (
            <Notes key={`${view.project} ${noteTarget}`} project={view.project} files={view.files} target={noteTarget} text={fileNote} onSave={saveNote} onOpen={openFile} />
          )}
          {view && shown === 'sessions' && <div ref={setListSlot} />}
          {view && shown === 'agent' && (
            <>
              <div ref={setMarginSlot} />
            </>
          )}
          {pane && paneBody(pane)}
          {view && shown === 'review' && file !== null && !reading && (
            <>
              {view.comments.length === 0 && (
                <p className="meta hint">Select a passage in the document to comment on it.</p>
              )}
              {view.comments.length > 0 && propsOf(view.text).some((each) => each.key === 'source' && /\.docx$/i.test(each.value)) && (
                <p className="meta">
                  <button title="A copy of the Word file this was made from, with the comments you pick." onClick={() => void openWordExport()}>
                    Export comments to Word…
                  </button>
                </p>
              )}
              {view.comments.map((thread, index) => {
                const unanchored = !thread.resolved && thread.start === null
                const classes = ['thread', active === thread.id && 'active', unanchored && 'unanchored', thread.resolved && 'resolved']
                return (
                  <article
                    key={`${index}:${thread.id}`}
                    className={classes.filter(Boolean).join(' ')}
                    data-threads={thread.id}
                    onClick={() => setActive(thread.id)}
                  >
                    {thread.suggestion === undefined ? (
                      <blockquote>{thread.anchor}</blockquote>
                    ) : (
                      <p className="swap">
                        <del>{thread.anchor}</del>{' '}
                        {thread.suggestion ? <ins>{thread.suggestion}</ins> : <span className="meta">(remove)</span>}
                      </p>
                    )}
                    {editing?.id === thread.id && editing.reply === undefined ? (
                      <form onSubmit={(event) => editComment(event, thread.id)}>
                        <textarea name="words" defaultValue={thread.text} aria-label="Comment" autoFocus />
                        <button className="primary">Save</button>
                        <button type="button" className="quiet" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      thread.text && <p className="note">{note(thread.text)}</p>
                    )}
                    <p className="meta">
                      {thread.author}
                      {unanchored && <span className="pill warn">Unanchored</span>}
                      {view.drafts.includes(file) && !thread.private && <span className="pill" title="This comment is written in the file, and goes wherever the file goes.">In the file</span>}
                      {thread.resolved && (
                        <span className="pill">{thread.suggestion === undefined ? 'Resolved' : 'Applied'}</span>
                      )}
                    </p>
                    {unanchored && (
                      <p className="flag">
                        The quoted text is no longer in the file.{' '}
                        <button disabled={!anchor} onClick={() => anchorComment(thread.id)}>Anchor to selection</button>
                      </p>
                    )}
                    <p className="actions">
                      {thread.author === 'you' && (
                        <button className="quiet" onClick={() => setEditing({ id: thread.id })}>Edit</button>
                      )}
                      {view.drafts.includes(file) && (
                        <button
                          className="quiet"
                          title={thread.private ? 'Write this comment into the file. It then goes wherever the file goes, into a commit too.' : 'Take this comment out of the file and keep it in the context.'}
                          onClick={() => shareComment(thread.id, !thread.private)}
                        >
                          {thread.private ? 'Share' : 'Make private'}
                        </button>
                      )}
                      {thread.suggestion === undefined && (
                        <button className="quiet" onClick={() => resolveComment(thread.id, !thread.resolved)}>
                          {thread.resolved ? 'Reopen' : 'Resolve'}
                        </button>
                      )}
                      {!thread.resolved && !unanchored && (
                        <button className="quiet" disabled={!anchor} title="Select the new passage in the document first" onClick={() => anchorComment(thread.id)}>
                          Move to selection
                        </button>
                      )}
                      <button className="quiet" onClick={() => removeComment(thread.id)}>Delete</button>
                    </p>
                    {thread.suggestion !== undefined && !thread.resolved && (
                      <p><button className="primary" disabled={unanchored} onClick={() => applySuggestion(thread.id)}>Apply</button></p>
                    )}
                    {thread.replies.map((reply, replyIndex) => (
                      <div className="reply" key={replyIndex}>
                        {editing?.id === thread.id && editing.reply === replyIndex ? (
                          <form onSubmit={(event) => editComment(event, thread.id, replyIndex)}>
                            <textarea name="words" defaultValue={reply.text} aria-label="Reply" autoFocus />
                            <button className="primary">Save</button>
                            <button type="button" className="quiet" onClick={() => setEditing(null)}>Cancel</button>
                          </form>
                        ) : (
                          <p className="note">{note(reply.text)}</p>
                        )}
                        <p className="meta">
                          {reply.author}
                          {reply.author === 'you' && (
                            <button className="quiet" onClick={() => setEditing({ id: thread.id, reply: replyIndex })}>Edit</button>
                          )}
                          <button className="quiet" onClick={() => removeComment(thread.id, replyIndex)}>Delete</button>
                        </p>
                      </div>
                    ))}
                    <form onSubmit={(event) => addReply(event, thread.id)}>
                      <input name="reply" placeholder="Reply" aria-label="Reply" />
                      <button className="quiet">Reply</button>
                    </form>
                  </article>
                )
              })}
            </>
          )}
        </div>
        </div>
        {besidePanes.map((each) => (
          <section key={each.name} className="margin-col" aria-label={`The pane ${each.name}`}>
            <header className="bar" {...onRightClick(() => paneMenu(each.name, false))}>
              <span className="pane-title" title={`panes/${each.name}`}>{each.name.replace(/\.md$/i, '')}</span>
              <button className="quiet tool" aria-label={`${each.name}: more`} title="Move it to the tabs, rename it, remove it" {...dropMenu(() => paneMenu(each.name, false))}>
                <Icon name="more" size={14} />
              </button>
              <button className="quiet tool" aria-label={`Close ${each.name.replace(/\.md$/i, '')}`} title="Close the pane. Its file stays." onClick={() => closePane(each.name)}>
                <Icon name="close" size={12} />
              </button>
            </header>
            <div className="scroll">{paneBody(each)}</div>
          </section>
        ))}
      </aside>
      <Palette acts={palette} onClose={() => setPalette(null)} />
      {wordList && view && <WordExport list={wordList} comments={view.comments} onClose={() => setWordList(null)} onExport={(ids, name) => void exportToWord(ids, name)} />}
      <WhatsNew news={news} onClose={() => (setNews(null), void window.mate.newsSeen())} />
      {/* One agent for the open project, drawn into the margin or the page. It is not started again when it moves. */}
      {view && (
        <Agent
          project={view.project}
          onChanged={() => window.mate.openProject(view.project, view.file ?? undefined).then(setView, () => {})}
          into={onPage ? pageSlot : shown === 'agent' ? marginSlot : null}
          page={onPage}
          onMove={toPage}
          listInto={shown === 'sessions' ? listSlot : null}
          wanted={wantedSession}
          onWanted={() => setWantedSession(null)}
          onPick={(project, id) => void pickSession(project, id)}
          onChat={() => !agentOnPage && setTab('agent')}
          onSessions={() => setTab('sessions')}
          onSession={setSessionOpen}
          files={view.files}
          onOpen={openFile}
          onSettings={openSettings}
          settingsOpen={settingsOpen}
          fresh={freshChat}
          onFresh={() => setFreshChat(false)}
          reading={view.file === null || (centre !== null && centre !== 'table') ? null : view.file.startsWith('/') ? view.file.slice(1) : `${view.draftsIn}${view.file}`}
        />
      )}
    </div>
  )
}
