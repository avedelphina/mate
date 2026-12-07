import { isBuiltIn } from '../../shared/icons'
import type { DragEvent } from 'react'
import { isTwinned } from '../../shared/twin'
import { Icon, type IconName } from './Icon'
import { onRightClick, type Item } from './menu'

/** What a row carries when it is dragged: its path from the project. */
export const MOVE = 'text/x-mate-path'

/**
 * The files of the open project, as folders that fold. `paths` are counted from the project
 * folder. Mate draws markdown and nothing else. Any other file is shown where it lies on the
 * computer, for the reader to open with what they have.
 */
export function Tree(props: {
  paths: string[]
  /** Folders with nothing in them show too, so a folder the reader just made is there. */
  folders?: string[]
  base?: string
  current: string | null
  onOpen: (path: string) => void
  /** A double click on a file: the tab it opened in is kept, not replaced by the next file. */
  onKeep?: (path: string) => void
  onReveal: (path: string) => void
  /** The folder that starts unfolded: in a project, its drafts. */
  unfolded?: string
  /** A file or a folder is dropped on a folder. `to` is empty for the project itself. With this, the rows can be dragged. */
  onMove?: (from: string, to: string) => void
  /** A draft is to be started in this folder. With this, a folder of the drafts has a plus. `draftsIn` is where the drafts are. */
  onNewDraft?: (folder: string) => void
  /** A file is to be started in this folder of the project, one that does not keep drafts. `folder` is counted from the project folder. */
  onNewFile?: (folder: string) => void
  draftsIn?: string
  /** Files that say they are final, by their path from the project. */
  final?: string[]
  /** What a right click on a row offers. */
  onMenu?: (path: string, folder: boolean) => Item[]
  /** The picture of every folder, where they are not folders on the disk: the tags. */
  folderIcon?: IconName
  /** The pictures the reader gave to folders, by path from the project: one of Mate's, or an emoji. */
  icons?: Record<string, string>
}) {
  const { paths, folders = [], base = '', current, onOpen, onKeep, onReveal, unfolded = 'draft', onMove, onNewDraft, onNewFile, draftsIn = 'draft/', final = [], onMenu, folderIcon, icons } = props
  const menu = (full: string, folder: boolean) => (onMenu ? onRightClick(() => onMenu(full, folder)) : {})
  const manager = document.documentElement.dataset.platform === 'mac' ? 'Finder' : 'the file manager'
  const isFile = (name: string) => paths.includes(base + name)
  // What is directly in this folder: a file, or the folder that something deeper is in.
  const here = [...new Set([...paths, ...folders].map((each) => each.slice(base.length).split('/')[0]))]
  // What a project keeps for itself stays where it is. A comment file or a note moves with its file.
  const kept = (full: string) => ['draft', 'dropbox', 'panes', 'scripts', 'intents.md', 'principles.md'].includes(full) || /\.(comments|notes)\.md$/i.test(full)
  const drag = (full: string) =>
    onMove && !kept(full) ? { draggable: true, onDragStart: (event: DragEvent) => (event.dataTransfer.setData(MOVE, full), (event.dataTransfer.effectAllowed = 'move')) } : {}
  // Where the project keeps its drafts, a new file is a draft. Elsewhere it is a file of the project.
  const drafts = (full: string) => draftsIn === '' || full === draftsIn.slice(0, -1) || full.startsWith(draftsIn)
  // Folders first, then files, each by name. What Mate keeps is not set apart: a project holds little of it now.
  const ordered = here.sort((a, b) => Number(isFile(a)) - Number(isFile(b)) || a.localeCompare(b))
  return (
    <ul className="tree">
      {ordered.map((name) => {
        const full = base + name
        if (isFile(name)) {
          const markdown = name.toLowerCase().endsWith('.md')
          return (
            <li key={name}>
              <button
                {...drag(full)}
                {...menu(full, false)}
                className={`${current === full ? 'row active' : markdown || isTwinned(name) ? 'row' : 'row other'}${final.includes(full) ? ' final' : ''}`}
                title={final.includes(full) ? 'Final: the finished document of this project' : markdown ? undefined : isTwinned(name) ? 'Mate reads its text.' : `A file of text opens to be reviewed, its comments kept beside it. Any other is shown with what can be done with it, or in ${manager}.`}
                onClick={() => (markdown ? onOpen(full) : onReveal(full))}
                onDoubleClick={() => markdown && onKeep?.(full)}
              >
                <Icon name={fileIcon(full)} />
                {name}
              </button>
            </li>
          )
        }
        return (
          <li key={name}>
            {/* The draft is what the project is for, so its folder starts unfolded. The reader folds the rest. */}
            {/* Unfolded too when the file on the page is in it, so the reader sees where it is. */}
            <details open={full === unfolded || (current?.startsWith(`${full}/`) ?? false)}>
              <summary
                {...drag(full)}
                {...(onMove && !['panes', 'scripts'].includes(full.split('/')[0]) ? dropOn(full, onMove) : {})}
                {...menu(full, true)}
              >
                {folderIcon ? <Icon name={folderIcon} /> : folderPicture(icons, full)}
                {name}
                {onNewDraft && !['dropbox', 'panes', 'scripts'].includes(full.split('/')[0]) && (
                  <button
                    className="add"
                    title={drafts(full) ? `A new document in ${name}` : `A new file in ${name}`}
                    aria-label={drafts(full) ? `A new document in ${name}` : `A new file in ${name}`}
                    onClick={(event) => (event.preventDefault(), event.stopPropagation(), drafts(full) ? onNewDraft(full.slice(draftsIn.length)) : onNewFile?.(full))}
                  >
                    <Icon name="plus" size={14} />
                  </button>
                )}
              </summary>
              <Tree paths={paths.filter((each) => each.startsWith(`${full}/`))} folders={folders.filter((each) => each.startsWith(`${full}/`))} base={`${full}/`} current={current} onOpen={onOpen} onKeep={onKeep} onReveal={onReveal} unfolded={unfolded} onMove={onMove} onNewDraft={onNewDraft} onNewFile={onNewFile} draftsIn={draftsIn} final={final} onMenu={onMenu} folderIcon={folderIcon} icons={icons} />
            </details>
          </li>
        )
      })}
    </ul>
  )
}

/** The picture of a folder: the one the reader gave it, else the one of a folder Mate keeps, else a folder. */
export function folderPicture(icons: Record<string, string> | undefined, full: string) {
  const given = icons?.[full]
  if (given && !isBuiltIn(given)) return <span className="emoji" aria-hidden="true">{given}</span>
  return <Icon name={(given as IconName | undefined) ?? FOLDERS.get(full) ?? 'folder'} />
}

/** The folders a project keeps for itself have pictures of their own. */
const FOLDERS = new Map<string, IconName>([['dropbox', 'dropbox'], ['panes', 'pane'], ['scripts', 'script']])

/** The picture of a file: the two that steer, a script, a document Mate draws, or any other file. */
export function fileIcon(path: string): IconName {
  if (path === 'intents.md') return 'intents'
  if (path === 'principles.md') return 'principles'
  if (path.startsWith('scripts/')) return 'script'
  return /\.md$/i.test(path) || isTwinned(path) ? 'text' : 'file'
}

/** What a place that takes a dropped row does: it says so while a row is over it, and gives the path of the row that fell. */
export function dropOn(to: string, onMove: (from: string, to: string) => void) {
  return {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(MOVE)) return
      event.preventDefault()
      event.currentTarget.classList.add('over')
    },
    onDragLeave: (event: DragEvent) => event.currentTarget.classList.remove('over'),
    onDrop: (event: DragEvent) => {
      event.currentTarget.classList.remove('over')
      const from = event.dataTransfer.getData(MOVE)
      if (!from) return
      event.preventDefault()
      event.stopPropagation()
      onMove(from, to)
    }
  }
}
