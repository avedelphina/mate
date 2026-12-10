import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { EFFORTS } from '../../shared/effort'
import { fileNamed } from '../../shared/named'
import { sendKey, sends, useEnterSends } from './keys'
import { dropMenu, onRightClick, type Item } from './menu'
import type { AgentInfo, AgentKind, Compared, Models, Session, SessionRow } from './env'
import { Boundary } from './Boundary'
import { Icon } from './Icon'
import { Rendered } from './Rendered'
import { when } from './when'

/** What an agent calls a kind of step, in words a reader would use for "allow ... for this conversation". */
const WHAT: Record<string, string> = {
  execute: 'commands',
  edit: 'edits',
  delete: 'deletions',
  move: 'moves',
  fetch: 'web requests',
  read: 'reads',
  search: 'searches'
}

function reason(caught: unknown): string {
  if (!(caught instanceof Error)) return 'That did not work.'
  return caught.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
}

/** The conversation as it was said. It is drawn again only when a message changes, not with each letter typed. */
const Transcript = memo(function Transcript({ session, who, project, files, onOpen }: { session: Session; who: string; project: string; files: string[]; onOpen: (path: string) => void }) {
  return (
    <>
      {session.messages.map((message, index) => (
        <div key={index} className={`said ${message.role}${message.waiting ? ' waiting' : ''}`}>
          {/* Who speaks, so a long session shows where one message ends and the next begins. */}
          {message.role === 'agent' && <p className="meta who">{who}</p>}
          {message.tools.length > 0 && (
            <details className="steps">
              <summary>{message.tools.length === 1 ? '1 step' : `${message.tools.length} steps`}</summary>
              {/* What the agent said while it worked. The answer is below, so it is not read twice. */}
              {message.aside?.map((said, at) => <p key={`said${at}`} className="aside">{said}</p>)}
              {message.tools.map((tool, step) => <p key={step}>{tool}</p>)}
            </details>
          )}
          {message.role === 'agent' ? (
            <div className="prose">
              <Boundary what="This answer" of={message.text}>
                <Rendered
                  text={message.text}
                  onName={(words) => {
                    const path = fileNamed(words, project, files)
                    return path === null ? null : () => onOpen(path)
                  }}
                />
              </Boundary>
            </div>
          ) : (
            <p>{message.text}</p>
          )}
          {message.waiting && <p className="meta">Waits until the agent has finished this turn.</p>}
        </div>
      ))}
    </>
  )
})

/**
 * The agent's side of the margin: invite one into the project, talk to it, approve its plan,
 * and decide about every file it touched. What the agent may write is decided in the main
 * process, by the guard. Nothing here can let a change through on its own.
 */
/**
 * The agent's side of a project. It is there for as long as the project is open, and is drawn
 * into whichever place the window gives it: the margin, or the page for a session that is not
 * about a draft. With no place it draws nothing, and still keeps up with its sessions.
 */
export function Agent(props: {
  project: string
  onChanged: () => void
  into: HTMLElement | null
  /** Whether `into` is the page. With no session open, the page offers the agents to invite, and the margin points to the list. */
  page: boolean
  /** Where the list of every session of the context is drawn, with the buttons to invite an agent. */
  listInto: HTMLElement | null
  /** A session of this project the reader picked from the list while another project was open: open it once it is read. */
  wanted: string | null
  onWanted: () => void
  /** A session of another project was picked: the window opens that project. */
  onPick: (project: string, id: string) => void
  /** A session is open now, so the window shows the chat. And the way back to the list. */
  onChat: () => void
  onSessions: () => void
  /** Move the conversation from the margin to the page. */
  onMove: () => void
  /** Told which session is open, so that a pane can say something to it. */
  onSession: (id: string | null) => void
  /** The files of the project, and how one is opened: a file an agent names in its answer opens from there. */
  files: string[]
  onOpen: (path: string) => void
  /** The settings page, where the endpoint is set. What it shows is read again when the page closes. */
  onSettings: () => void
  settingsOpen: boolean
  /** The document open in the window, by its path from the project folder. Said to the agent with each message. */
  reading: string | null
  /** "Chat about this file" was pressed: start a new session and leave the box ready. */
  fresh: boolean
  onFresh: () => void
}) {
  const { project, onChanged, into, page, listInto, wanted, onWanted, onPick, onChat, onSessions, onMove, onSession, files, onOpen, onSettings, settingsOpen, reading, fresh, onFresh } = props
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [open, setOpen] = useState<string | null>(null)
  // Every session of the context, for the list. Read when the list is shown.
  const [every, setAll] = useState<SessionRow[]>([])
  const [find, setFind] = useState('')
  // Which key sends: a setting of Settings, read again when it changes.
  const enterKey = useEnterSends()
  const [text, setText] = useState('')
  // What the reader attached to the next message of a session: pictures and files, each copied into the project's dropbox.
  const [attachments, setAttachments] = useState<{ id: string; path: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  // Where the reader's own agent connects, while a session for it is open.
  const [door, setDoor] = useState<{ url: string; token: string } | null>(null)
  const chat = useRef<HTMLDivElement>(null)
  // Whether the reader is at the end of the conversation. Only then does it follow what is written.
  const atEnd = useRef(true)
  const box = useRef<HTMLTextAreaElement>(null)
  // The change the reader is looking at, as lines. One at a time.
  const [compared, setCompared] = useState<({ key: string } & Compared) | null>(null)
  // Whether the reader trusts this context. It decides what an invited Hermes may use.
  const [trusted, setTrusted] = useState(false)
  const [together, setTogether] = useState(false)
  const [commands, setCommands] = useState(false)
  // The folder of the project a new agent works in. Empty: the whole project.
  const [inFolder, setInFolder] = useState('')
  // Whether a new agent works on a copy of the project.
  const [onCopy, setOnCopy] = useState(false)
  // The folders of the project an agent can be given, from the files it has.
  const folders = useMemo(
    () =>
      [...new Set(files.flatMap((each) => each.split('/').slice(0, -1).map((_, at, parts) => parts.slice(0, at + 1).join('/'))))]
        .filter((each) => !each.split('/').some((part) => part.startsWith('.')) && each.split('/')[0] !== 'panes')
        .sort(),
    [files]
  )
  // Whether the context is private. Then no agent can be invited, and main refuses one all the same.
  const [kept, setKept] = useState(false)
  // In a private context: whether Hermes on the reader's own endpoint may read it, and that endpoint.
  const [opened, setOpened] = useState(false)
  const [endpoint, setEndpoint] = useState<{ url: string; model: string; hasKey: boolean } | null>(null)

  const [sending, setSending] = useState(false)

  const session = sessions.find((each) => each.id === open) ?? null
  useEffect(() => onSession(session?.id ?? null), [session?.id])
  const label = (each: { agent: AgentKind; host: string | null }) =>
    agents.find((agent) => agent.kind === each.agent && agent.host === each.host)?.label ?? each.agent
  const rowOf = (next: Session): SessionRow => ({
    id: next.id,
    project: next.project,
    agent: next.agent,
    host: next.host,
    created: next.created,
    // It has just changed: that is why it is here.
    last: new Date().toISOString(),
    running: next.running,
    planApproved: next.planApproved,
    title: next.messages.find((message) => message.role === 'you')?.text ?? null,
    said: next.messages.map((message) => message.text).join('\n').slice(0, 20000),
    pinned: next.pinned === true,
    folder: next.folder,
    copy: next.copy === true,
    empty: !next.pinned && next.messages.length === 0 && next.changes.length === 0 && next.held.length === 0 && (next.shelve ?? []).length === 0,
    cloud: false
  })
  // Words match without regard to case or accents, so a Czech word is found as it is typed on any keyboard.
  const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const needle = plain(find.trim())
  // Only the agents Mate started: the sessions of the reader's own agents, which come in over MCP, are left out. Kept for next time.
  const [onlyMate, setOnlyMate] = useState(() => {
    try {
      return localStorage.getItem('sessions:only-mate') === '1'
    } catch {
      return false
    }
  })
  // A conversation nothing happened in is not listed, unless it is the open one. They are deleted by the button below.
  const empties = every.filter((each) => each.empty && !each.running && !each.cloud)
  const all = every
    .filter((each) => !(each.empty && !each.running && !each.cloud && each.id !== open))
    .filter((each) => !(onlyMate && each.agent === 'mcp'))
    .filter((each) => !needle || plain(`${each.title ?? ''}\n${each.said ?? ''}`).includes(needle))
    .sort((a, b) => b.last.localeCompare(a.last))
  const upsert = (next: Session) =>
    setAll((rows) => (rows.some((each) => each.id === next.id) ? rows.map((each) => (each.id === next.id ? rowOf(next) : each)) : [rowOf(next), ...rows]))
  const keep = (next: Session) => {
    upsert(next)
    setSessions((all) => (all.some((each) => each.id === next.id) ? all.map((each) => (each.id === next.id ? next : each)) : [next, ...all]))
  }

  // Read again when the settings close: the reader adds hosts there.
  useEffect(() => {
    void window.mate.listAgents().then(setAgents)
  }, [settingsOpen])

  useEffect(() => {
    setOpen(null)
    window.mate.listSessions(project).then(setSessions, () => setSessions([]))
  }, [project])

  // The list is read each time it is shown: a session may have been made in another window of the project, or finished.
  useEffect(() => {
    if (!listInto) return
    let current = true
    window.mate.listAllSessions().then(
      (rows) => current && setAll(rows),
      () => current && setAll([])
    )
    return () => {
      current = false
    }
  }, [listInto, project])

  // A session picked in the list while another project was open: the project is open now, and its sessions are read.
  useEffect(() => {
    if (wanted && sessions.some((each) => each.id === wanted)) {
      setOpen(wanted)
      onWanted()
      onChat()
    }
  }, [wanted, sessions])

  // What may be changed on the settings page is read again when it closes.
  useEffect(() => {
    window.mate.isTrusted().then(setTrusted, () => setTrusted(false))
    window.mate.isParallel().then(setTogether, () => setTogether(false))
    window.mate.isCommands().then(setCommands, () => setCommands(false))
    window.mate.isPrivate().then(setKept, () => setKept(false))
    window.mate.isOpened().then(setOpened, () => setOpened(false))
    window.mate.getEndpoint().then(setEndpoint, () => setEndpoint(null))
  }, [project, settingsOpen])


  useEffect(
    () =>
      window.mate.onSession((next) => {
        if (next.project !== project) return upsert(next)
        keep(next)
      }),
    [project]
  )

  const own = session?.agent === 'mcp' ? session.id : null
  useEffect(() => {
    setDoor(null)
    if (!own) return
    // The answer for a session the reader has left is not shown: it would give the address and token of another.
    let current = true
    window.mate.bindMcp(project, own).then(
      (next) => current && setDoor(next),
      (caught) => current && setError(reason(caught))
    )
    return () => {
      current = false
    }
  }, [project, own])

  // The conversation follows what is written while the reader is at its end, however late it is drawn.
  // Scrolled up to read, it stays where they are.
  const scroller = () => chat.current?.closest<HTMLElement>('.scroll') ?? null
  const showing = session !== null
  useLayoutEffect(() => {
    // A conversation opened, or moved to the page, starts at its end.
    atEnd.current = true
    const pane = scroller()
    if (pane) pane.scrollTop = pane.scrollHeight
  }, [open, into, showing])
  useEffect(() => {
    const pane = scroller()
    if (!pane || !chat.current) return
    const watch = () => (atEnd.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 48)
    const follow = new ResizeObserver(() => atEnd.current && (pane.scrollTop = pane.scrollHeight))
    pane.addEventListener('scroll', watch, { passive: true })
    follow.observe(chat.current)
    return () => (pane.removeEventListener('scroll', watch), follow.disconnect())
  }, [open, into, showing])

  async function act(action: () => Promise<Session>, after?: () => void): Promise<boolean> {
    setError(null)
    try {
      keep(await action())
      after?.()
      return true
    } catch (caught) {
      setError(reason(caught))
      return false
    }
  }

  const invite = (agent: AgentInfo) =>
    act(async () => {
      const started = await window.mate.startSession(project, agent.kind, agent.host ?? undefined, inFolder.trim() || undefined, onCopy || undefined)
      setOpen(started.id)
      onChat()
      return started
    })

  // A new session, with the agent of the one open, else the first found on this computer. The box is ready for the first words.
  useEffect(() => {
    if (!fresh || agents.length === 0) return
    onFresh()
    const mine = agents.filter((each) => each.found && !each.host && each.kind !== 'mcp')
    const agent = mine.find((each) => each.kind === sessions.find((one) => one.id === open)?.agent) ?? mine[0]
    if (!agent) {
      setError('No agent was found on this computer. Settings lists the agents Mate can invite.')
      onSessions()
      return
    }
    void invite(agent).then((started) => started && setTimeout(() => box.current?.focus(), 80))
  }, [fresh, agents])

  /** Show what a change is, or put it away again. */
  const look = (which: 'kept' | 'held', index: number) => {
    const key = `${open}:${which}:${index}`
    if (compared?.key === key || !open) return setCompared(null)
    window.mate.compare(project, open, which, index).then(
      (found) => setCompared({ key, ...found }),
      (caught) => setCompared({ key, note: reason(caught) })
    )
  }
  const lines = (which: 'kept' | 'held', index: number) =>
    compared?.key === `${open}:${which}:${index}` &&
    (compared.lines ? (
      <pre className="diff">
        {compared.lines.map((line, at) => (
          <span key={at} className={line.kind === '+' ? 'in' : line.kind === '-' ? 'out' : undefined}>
            {line.kind} {line.text}
          </span>
        ))}
      </pre>
    ) : (
      <p className="meta diff-note">{compared.note}</p>
    ))

  // The agent takes a moment to start, and the message shows only when it has. The box is emptied at once, so
  // Send is seen to work, and the words come back if the message was not taken.
  const shown = session ? attachments.filter((each) => each.id === session.id) : []
  const send = (approve: boolean, wait = false) => {
    if (!session || sending) return
    const said = text
    const sent = shown
    // What the reader sends, and the answer, are what they want to see.
    atEnd.current = true
    setText('')
    setAttachments((now) => now.filter((each) => !sent.includes(each)))
    setSending(true)
    void act(() => window.mate.sendMessage(project, session.id, said, approve, wait, sent.map((each) => each.path), reading ?? undefined)).then((taken) => {
      if (!taken) {
        setText((now) => now || said)
        setAttachments((now) => [...now, ...sent])
      }
      setSending(false)
    })
  }

  // The reader picks a file, or pastes a picture; the main process copies it into the project's dropbox.
  async function attach(take: (project: string) => Promise<string | null>) {
    if (!session) return
    setError(null)
    try {
      const path = await take(project)
      if (path) setAttachments((now) => [...now, { id: session.id, path }])
    } catch (caught) {
      setError(reason(caught))
    }
  }

  if (!into && !listInto) return null

  // What holds in this context for every agent, in a few words. The parts open under it.
  const rules = [trusted ? 'trusted' : 'not trusted', together ? 'several projects at once' : 'one agent at a time', kept ? 'private' : 'agents may read it'].join(' · ')
  const where = `${inFolder.trim() ? `In ${inFolder.trim().replace(/\/$/, '')}/` : 'In the whole project'}${onCopy && trusted ? ', on a copy' : ''}`

  const listView = (
      <>
        {error && <p className="error" role="alert">{error}</p>}
        {/* A new conversation first: an agent, and where it works. Most of the time the defaults hold, so they fold. */}
        <section className="start">
          <h3>New conversation</h3>
          <p className="invite">
            {/* In a private context only Hermes on the reader's endpoint is offered, and only once it may read it. */}
            {agents.filter((agent) => (agent.kind === 'private') === kept).map((agent) => (
              <button
                key={agent.label}
                disabled={!agent.found || (kept && !(opened && endpoint)) || (agent.kind === 'kimi' && !trusted)}
                title={
                  kept
                    ? opened && endpoint
                      ? `Hermes in ${document.documentElement.dataset.platform === 'mac' ? 'the macOS sandbox' : 'Bubblewrap'}, with your endpoint ${new URL(endpoint.url).host} as its only way out.`
                      : 'This context is private. Allow your endpoint here first.'
                    : agent.kind === 'kimi' && !trusted
                      ? 'Kimi has a shell and the web, and cannot be held to files. It works only in a context you trust.'
                      : agent.host
                      ? 'On another machine. It has no folder there: Mate sends it the text of the files.'
                      : agent.found
                        ? undefined
                        : `${agent.label} was not found on this computer.`
                }
                onClick={() => invite(agent)}
              >
                {agent.label}
              </button>
            ))}
          </p>
          <p className="meta">It may read the whole context. It plans first, and writes only in {project}.</p>
          <details className="fold">
            <summary>{where}</summary>
            <p className="meta">
              <label>
                Work in the folder{' '}
                <input list="agent-folders" value={inFolder} placeholder="the whole project" aria-label="The folder of the project the agent works in" onChange={(event) => setInFolder(event.target.value)} />
              </label>{' '}
              An agent given a folder changes only files there. Where work on several projects is allowed, another agent can work in another folder of the project.
              <datalist id="agent-folders">
                {folders.map((each) => <option key={each} value={each} />)}
              </datalist>
            </p>
            <p className="meta">
              <label title={trusted ? 'The agent works on a copy of the project, a repository, so it never writes the real files while it works. What it changes is put back at the end of each turn. Another agent can work at the same time.' : 'A copy is made only in a context you trust.'}>
                <input type="checkbox" checked={onCopy && trusted} disabled={!trusted} onChange={(event) => setOnCopy(event.target.checked)} /> Work on a copy of the project
              </label>
            </p>
          </details>
        </section>
        {(every.length > 0 || find) && <h3>Sessions <span className="count">{all.length}</span></h3>}
        {every.length > 3 && (
          <input className="search" type="search" value={find} placeholder="Search the sessions" aria-label="Search the sessions" onChange={(event) => setFind(event.target.value)} onKeyDown={(event) => event.key === 'Escape' && setFind('')} />
        )}
        {every.some((each) => each.agent === 'mcp') && (
          <label className="meta only-mate">
            <input
              type="checkbox"
              checked={onlyMate}
              onChange={(event) => {
                setOnlyMate(event.target.checked)
                try {
                  localStorage.setItem('sessions:only-mate', event.target.checked ? '1' : '0')
                } catch {
                  // The choice is not kept. The list still works.
                }
              }}
            />{' '}
            Only agents Mate started
          </label>
        )}
        {find && all.length === 0 && <p className="meta">No session says that.</p>}
        {[...new Set([project, ...all.map((each) => each.project)])]
          .filter((name) => all.some((each) => each.project === name))
          .map((name) => (
            <div key={name} className="session-group">
              <p className="meta session-project">{name === project ? `${name} · open` : name}</p>
              {all
                .filter((each) => each.project === name)
                .sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true))
                .map((each) => (
                  <div key={each.id} className="session-row" {...onRightClick(() => menuOf(each))}>
                  <button className={each.id === open && name === project ? 'row session active' : 'row session'} onClick={() => pick(each)}>
                    {/* Working, allowed to edit, or still at its plan. */}
                    <span className={each.running ? 'dot running' : each.planApproved ? 'dot on' : 'dot'} />
                    <span className="title">{each.cloud ? 'Kept in the cloud, not read yet' : (each.title ?? 'Nothing said yet')}</span>
                    <span className="when" title={`Last spoken in ${new Date(each.last).toLocaleString()}. Begun ${new Date(each.created).toLocaleString()}.`}>
                      {each.running ? 'Now' : when(each.last)}
                    </span>
                    <span className="meta">
                      {each.agent ? label({ agent: each.agent, host: each.host }) : ''}
                      {each.folder ? ` · ${each.folder}/` : ''}
                      {each.copy ? ' · on a copy' : ''}
                      {each.pinned ? ' · pinned' : ''}
                      {each.running ? ' · working' : each.agent && !each.planApproved ? ' · plan not approved' : ''}
                    </span>
                  </button>
                  <button className="quiet tool more" aria-label="Pin or delete this conversation" {...dropMenu(() => menuOf(each))}><Icon name="more" /></button>
                  </div>
                ))}
            </div>
          ))}
        {empties.length > 0 && !find && (
          <p className="meta">
            {empties.length} empty {empties.length === 1 ? 'session is' : 'sessions are'} hidden.{' '}
            <button className="quiet" onClick={() => void window.mate.pruneSessions().then(() => window.mate.listAllSessions()).then(setAll, (caught) => setError(reason(caught)))}>
              Delete {empties.length === 1 ? 'it' : 'them'}
            </button>
          </p>
        )}
        {/* What every agent in this context may do. Open while the context is private: then no agent can start until it is changed here. */}
        <details className="fold rules" open={kept && !(opened && endpoint)}>
          <summary>This context: {rules}</summary>
        <p className="meta hint trust">
          {trusted
            ? 'This context is trusted. Hermes on this computer runs here as it does in your terminal: its own tools, your connections, commands. Kimi runs here with all its tools too, and asks before each step but a read. Mate still rules on what changes in this folder, and does not see the rest. Other agents get tools for files only.'
            : 'This context is not trusted. An agent gets tools for files and nothing else, and Kimi waits.'}
          <button
            onClick={() =>
              window.mate.setTrusted(!trusted).then(
                (now) => {
                  setTrusted(now)
                  window.mate.isCommands().then(setCommands, () => setCommands(false))
                },
                (caught) => setError(reason(caught))
              )
            }
          >
            {trusted ? 'Stop trusting' : 'Trust this context…'}
          </button>
        </p>
        <p className="meta hint trust">
          {commands
            ? 'Agents may run commands here once a plan is approved. Claude and Codex run them as they would in a terminal; Kimi and Hermes run theirs without asking. Commands can change files outside this folder, and Mate does not see those.'
            : trusted
              ? 'Agents run no commands here, except that Hermes runs its own as it does in its terminal. Claude and Codex have no shell. Kimi asks before each step, and Hermes asks before each dangerous command.'
              : 'Agents run no commands here. Trust this context first to allow them.'}
          <button
            disabled={!trusted && !commands}
            onClick={() => window.mate.setCommands(!commands).then(setCommands, (caught) => setError(reason(caught)))}
          >
            {commands ? 'Stop allowing commands' : 'Allow commands…'}
          </button>
        </p>
        <p className="meta hint trust">
          {together
            ? 'Agents may work on different projects of this context at the same time, one in each project. Two in one project never run together.'
            : 'One agent works in this context at a time.'}
          <button onClick={() => window.mate.setParallel(!together).then(setTogether, (caught) => setError(reason(caught)))}>
            {together ? 'Stop allowing it' : 'Allow work on several projects…'}
          </button>
        </p>
        <p className="meta hint trust private">
          {kept
            ? 'This context is private. No agent works in it, so nothing of it leaves this computer. Search, reading and the comment box still work.'
            : 'An agent sends what it reads to where its model runs.'}
          <button
            onClick={() =>
              window.mate.setPrivate(!kept).then(
                (now) => {
                  setKept(now)
                  window.mate.isOpened().then(setOpened, () => setOpened(false))
                },
                (caught) => setError(reason(caught))
              )
            }
          >
            {kept ? 'Let agents in…' : 'Keep this context private'}
          </button>
        </p>
        {/* The endpoint is set here in any context: it judges questions in any, and works as an agent only in a private one opened to it. */}
        {(
          <div className="meta hint trust endpoint">
            {(
              <>
                {endpoint
                  ? !kept
                    ? `Your endpoint is ${new URL(endpoint.url).host}, with ${endpoint.model}. It can judge a question here.`
                    : opened
                      ? `Hermes on your endpoint, ${new URL(endpoint.url).host}, may read this context. It runs in ${document.documentElement.dataset.platform === 'mac' ? 'the macOS sandbox' : 'Bubblewrap'} and reaches nothing else.`
                      : `Your endpoint is ${new URL(endpoint.url).host}, with ${endpoint.model}. It may not read this context.`
                  : kept
                    ? 'An agent can work here on your own inference endpoint, and nowhere else.'
                    : 'Your own inference endpoint, a server you control, can judge questions, and work in a private context.'}
                {endpoint && kept && (
                  <button onClick={() => window.mate.setOpened(!opened).then(setOpened, (caught) => setError(reason(caught)))}>
                    {opened ? 'Close it to your endpoint' : 'Allow your endpoint here…'}
                  </button>
                )}
                <button className="quiet" onClick={onSettings}>
                  {endpoint ? 'Change the endpoint…' : 'Set your endpoint…'}
                </button>
              </>
            )}
          </div>
        )}
        </details>
      </>
  )

  const chatView = !session ? (
    page ? listView : <>
      <p className="meta hint">No session is open in {project}. Open one from the list, or invite an agent there.</p>
      <p><button onClick={onSessions}>Sessions</button></p>
    </>
  ) : (
    chatOf(session)
  )

  return (
    <>
      {listInto && createPortal(listView, listInto)}
      {into && createPortal(chatView, into)}
    </>
  )

  /** The session of this project that was picked, or the one of another project: that project is opened first. */
  /** What the reader can do with a conversation of the list. */
  function menuOf(row: SessionRow): Item[] {
    const again = () => window.mate.listAllSessions().then(setAll, (caught) => setError(reason(caught)))
    return [
      { label: row.pinned ? 'Unpin' : 'Pin to the Top', run: () => void window.mate.pinSession(row.project, row.id, !row.pinned).then(again, (caught) => setError(reason(caught))) },
      null,
      {
        label: 'Delete…',
        enabled: !row.running,
        run: () =>
          void window.mate.deleteSession(row.project, row.id).then((gone) => {
            if (!gone) return
            if (row.id === open) setOpen(null)
            setSessions((now) => now.filter((each) => each.id !== row.id))
            return again()
          }, (caught) => setError(reason(caught)))
      }
    ]
  }

  function pick(row: SessionRow) {
    if (row.project !== project) return onPick(row.project, row.id)
    setOpen(row.id)
    onChat()
  }

  function chatOf(session: Session) {

  // The answer being written does not count: there is no plan to approve until one has been given.
  const answers = session.messages.filter((message) => message.role === 'agent').length - (session.running ? 1 : 0)
  const planned = answers > 0
  const approving = session.queue.some((each) => each.approve)
  // In a trusted context Hermes on this computer stays between turns, and can be told something while it works.
  const listens = trusted && session.agent === 'hermes' && !session.host

  const title = session.messages.find((message) => message.role === 'you')?.text ?? 'New conversation'
  return (
    <div className="chat" ref={chat}>
      {/* The head stays while the conversation scrolls: the way back, what this is, and who may do what. */}
      <div className="talk-head">
        <button className="quiet tool" title="Sessions" aria-label="Back to the sessions" onClick={() => (setOpen(null), page || onSessions())}>
          <Icon name="back" />
        </button>
        <span className="what">
          <strong title={title}>{title}</strong>
          <span className="meta">
            {label(session)} · {session.planApproved ? (session.folder ? `may edit ${session.folder}/` : 'may edit this project') : 'plan not approved'}{session.copy && ' · on a copy'}
            {listens && ' · trusted'}
          </span>
        </span>
        {!page && (
          <button className="quiet tool" title="Open in the page" aria-label="Open the conversation in the page" onClick={onMove}>
            <Icon name="expand" />
          </button>
        )}
      </div>
      {door && (
        <details className="door" open={session.messages.length === 0}>
          <summary>How your agent connects</summary>
          <p>Over MCP, on this computer only. Give your agent this address and header:</p>
          <pre>{door.url}{'\n'}Authorization: Bearer {door.token}</pre>
          <p>In Claude Code, for example:</p>
          <pre>claude mcp add --transport http mate {door.url} --header "Authorization: Bearer {door.token}"</pre>
          <p>This address is for this session only, so another agent can work in another session at the same time: open that session and give that agent its own. It follows the same rules as an invited agent.</p>
        </details>
      )}
      <Transcript session={session} who={label(session)} project={project} files={files} onOpen={onOpen} />
      {session.running && <p className="meta working">Working…</p>}

      {/* What the reader let the agent do without asking. It can be taken back at any time. */}
      {session.auto && (
        <p className="meta">
          {session.auto.all ? 'Everything is allowed without asking' : `Allowed without asking: ${session.auto.kinds.map((each) => WHAT[each] ?? each).join(', ')}`}, in this conversation.{' '}
          <button className="quiet" onClick={() => void act(() => window.mate.allowNoMore(project, session.id))}>Ask again</button>
        </p>
      )}

      {/* The agent waits here for a yes or a no. Yes is for this one thing, once. */}
      {(session.asks ?? []).map((ask) => (
        <div key={ask.id} className="decide" role="alert">
          {ask.choices ? (
            <>
              <p>{label(session)} asks:</p>
              <p>{ask.detail}</p>
              <p>
                {ask.choices.map((choice) => (
                  <button key={choice.id} onClick={() => void window.mate.answerAsk(session.id, ask.id, true, choice.id)}>{choice.name}</button>
                ))}
                <button className="quiet" onClick={() => void window.mate.answerAsk(session.id, ask.id, false)}>Skip</button>
              </p>
            </>
          ) : (
            <>
              <p>{label(session)} asks: {ask.title}</p>
              {ask.detail && <pre>{ask.detail}</pre>}
              <p>
                <button className="primary" onClick={() => void window.mate.answerAsk(session.id, ask.id, true)}>Allow once</button>
                <button
                  title={`${label(session)} will not ask again for this in this conversation, once the plan is approved. It asks again when Mate is closed. Mate still holds any change outside the project.`}
                  onClick={() => void window.mate.answerAsk(session.id, ask.id, true, undefined, 'kind')}
                >
                  {`Allow ${WHAT[ask.kind ?? ''] ?? 'this'} for this conversation`}
                </button>
                <button
                  className="quiet"
                  title="Nothing it asks is asked again in this conversation, once the plan is approved, except a question with answers to pick from. It asks again when Mate is closed. Mate still holds any change outside the project."
                  onClick={() => void window.mate.answerAsk(session.id, ask.id, true, undefined, 'all')}
                >
                  Allow everything
                </button>
                <button className="quiet" onClick={() => void window.mate.answerAsk(session.id, ask.id, false)}>Deny</button>
              </p>
            </>
          )}
        </div>
      ))}

      {(() => {
        const waiting = (session.shelve ?? []).filter((each) => each.state === 'waiting')
        return (
          waiting.length > 0 && (
            <div className="decide">
              <p>The agent proposes {waiting.length} {waiting.length === 1 ? 'document' : 'documents'} for the shelf. Nothing is published yet.</p>
              <details className="changes">
                <summary>See the list</summary>
                {waiting.map((each) => (
                  <p key={each.path} className="changed"><span><code>{each.path.split('/').slice(2).join('/')}</code> → <code>shelf/{each.name}</code></span></p>
                ))}
              </details>
              <p>
                <button onClick={() => act(() => window.mate.settleShelve(project, session.id, true), onChanged)}>Review and publish {waiting.length}…</button>
                <button className="quiet" onClick={() => act(() => window.mate.settleShelve(project, session.id, false))}>Discard</button>
              </p>
            </div>
          )
        )
      })()}

      {session.held.map(
        (held, index) =>
          held.state === 'waiting' && (
            <div key={index} className="decide">
              <p>The agent wants to change <code>{held.path}</code>. The file is as it was.</p>
              <p>
                <button onClick={() => act(() => window.mate.settleHeld(project, session.id, index, true), onChanged)}>
                  Approve this file
                </button>
                <button className="quiet" onClick={() => act(() => window.mate.settleHeld(project, session.id, index, false))}>
                  Discard
                </button>
                <button className="quiet" onClick={() => look('held', index)}>See the change</button>
              </p>
              {lines('held', index)}
            </div>
          )
      )}
      {/* Many files at once would fill the pane, so more than one folds up, closed. */}
      <Fold count={session.changes.filter((change) => !change.reverted).length}>
      {session.changes.map(
        (change, index) =>
          !change.reverted && (
            <div key={index}>
              <p className="changed">
                <span>Changed <code>{change.path}</code></span>
                <span className="acts">
                  <button className="quiet" onClick={() => look('kept', index)}>Diff</button>
                  <button className="quiet" onClick={() => act(() => window.mate.revertChange(project, session.id, index), onChanged)}>
                    Revert
                  </button>
                </span>
              </p>
              {lines('kept', index)}
            </div>
          )
      )}
      </Fold>
      {/* The box to write in stays at the foot, over the conversation, which scrolls under it. */}
      <div className="dock">
      {error && <p className="error" role="alert">{error}</p>}
      {/* The plan is the step that waits for the reader, so it is said over the box, not among its buttons. What is typed goes with it. */}
      {!session.planApproved && planned && !approving && !session.running && (
        <div className="plan-ready">
          <span>{label(session)} has a plan. It changes nothing until you approve it.</span>
          <button className="primary" disabled={sending} onClick={() => send(true)}>Approve the plan</button>
        </div>
      )}
      <div className="composer talk" onKeyDown={(event) => sends(event) && (event.preventDefault(), send(false))}>
        {shown.map((each) => (
          <p key={each.path} className="meta picture">
            Attached: {each.path.split('/').pop()}{' '}
            <button className="quiet" onClick={() => setAttachments((now) => now.filter((item) => item !== each))}>Remove</button>
          </p>
        ))}
        <textarea
          ref={box}
          aria-label="Message to the agent"
          rows={2}
          value={text}
          onPaste={(event) => {
            // A picture on the clipboard is saved into the dropbox. Text pastes as it always has.
            if (!session || session.running || session.host) return
            if (!Array.from(event.clipboardData.items).some((item) => item.type.startsWith('image/'))) return
            event.preventDefault()
            void attach(window.mate.pastePicture)
          }}
          placeholder={
            session.running
              ? listens
                ? 'Add something. Send puts it into what the agent is doing. After this turn keeps it until then.'
                : 'Add something. It goes to the agent when this turn has ended.'
              : !planned
                ? 'Say what you want done'
                : session.planApproved
                  ? 'Say what comes next'
                  : 'Answer, or ask for a change to the plan'
          }
          onChange={(event) => setText(event.target.value)}
        />
        <footer>
          {/* What goes with the message, at the start; what is done with it, at the end. */}
          <span className="with">
            {!session.host && (
              <>
                <button className="quiet tool" aria-label="Add a picture" disabled={session.running || shown.length >= 5} title="Add a picture. It is copied into the project's dropbox, and the agent can look at it. You can also paste one." onClick={() => void attach(window.mate.addPicture)}>
                  <Icon name="image" />
                </button>
                <button className="quiet tool" aria-label="Add a file" disabled={session.running || shown.length >= 5} title="Add a Markdown, text, CSV or PDF file. It is copied into the project's dropbox, and the agent reads it there." onClick={() => void attach(window.mate.addFile)}>
                  <Icon name="attach" />
                </button>
              </>
            )}
            {(session.agent === 'hermes' || session.agent === 'kimi' || session.agent === 'claude') && !session.host && (
              <Tune
                agent={session.agent}
                session={session}
                stays={listens}
                onTune={(model, effort) => void act(() => window.mate.tuneSession(project, session.id, model, effort))}
              />
            )}
          </span>
          {session.running && <button className="quiet" onClick={() => window.mate.stopTurn(session.id)}>Stop</button>}
          {/* The last turn was cut off when the app was closed. The agent is asked to take it up again. */}
          {!session.running && session.messages.at(-1)?.cut && (
            <button onClick={() => void act(() => window.mate.sendMessage(project, session.id, 'Go on from where you were cut off.', false))}>
              Go on
            </button>
          )}
          {/* An agent that listens takes a message into the turn it is in. The reader may want it to wait for the turn to end. */}
          {session.running && listens && (
            <button title="It goes to the agent when this turn has ended, and does not change what it is doing now" disabled={!text.trim()} onClick={() => send(false, true)}>
              After this turn
            </button>
          )}
          <button className="primary" title={sendKey(enterKey)} disabled={(!text.trim() && shown.length === 0) || sending} onClick={() => send(false)}>
            {sending ? 'Sending…' : 'Send'}
          </button>
        </footer>
      </div>
      </div>
    </div>
  )
  }
}

/** The end of a model's name, for the line under the message, which has no room for all of it. */
const brief = (name: string) => name.slice(name.lastIndexOf('/') + 1).replace(/^[a-z-]+:/, '')

/**
 * The model Hermes or Kimi thinks with in this conversation, and how hard it thinks. The choice holds
 * from the next turn on. The agent is asked what it offers only when the reader opens this.
 */
function Tune(props: {
  agent: 'hermes' | 'kimi' | 'claude'
  session: Session
  /** The agent stays between turns here. It can be given a model then, and an effort only if it lists some. */
  stays: boolean
  onTune: (model: string | null, effort: string | null) => void
}) {
  const { agent, session, stays, onTune } = props
  const name = agent === 'kimi' ? 'Kimi' : agent === 'claude' ? 'Claude' : 'Hermes'
  const [models, setModels] = useState<Models | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [find, setFind] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const chosen = session.model ?? null
  const effort = session.effort ?? null
  const named = (id: string) => models?.all.find((each) => each.id === id)?.name ?? id
  const thinks = chosen ?? models?.current
  const seek = useRef<HTMLInputElement>(null)
  // Opened: the whole list again, ready to be searched. The agent is asked for it the first time.
  const opened = () => {
    setFind('')
    seek.current?.focus()
    if (models) return
    setFailed(null)
    window.mate.listModels(agent).then(setModels, (caught) => setFailed(reason(caught)))
  }
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const groups = new Map<string, Models['all']>()
  for (const each of models?.all ?? []) {
    // The agent lists the model it starts with once more under a name of its own. The first row stands for it.
    if (each.id === models?.current) continue
    if (!words.every((word) => `${each.from} ${each.name}`.toLowerCase().includes(word))) continue
    groups.set(each.from, [...(groups.get(each.from) ?? []), each])
  }
  const pick = (model: string | null) => {
    onTune(model, effort)
    box.current?.hidePopover()
  }
  return (
    <>
      <button className="quiet tune" popoverTarget="tune" title={thinks ? named(thinks) : 'The model, and how hard it thinks'}>
        <span>{thinks ? brief(named(thinks)) : 'Model'}</span>
        {effort && (!stays || agent === 'kimi') && ` · ${effort}`}
      </button>
      <div id="tune" popover="auto" ref={box} className="popover picker" onToggle={(event) => event.newState === 'open' && opened()}>
        <input ref={seek} className="search" aria-label="Find a model" placeholder="Find a model" value={find} onChange={(event) => setFind(event.target.value)} />
        <div className="models">
          {!models && !failed && <p className="meta">Asking {name} what it offers…</p>}
          {failed && <p className="error" role="alert">{failed}</p>}
          {models && words.length === 0 && (
            <button className={chosen ? 'row' : 'row active'} onClick={() => pick(null)}>
              {name}’s own{models.current && ` · ${named(models.current)}`}
            </button>
          )}
          {[...groups].map(([from, all]) => (
            <div key={from}>
              {from && <h4>{from}</h4>}
              {all.map((each) => (
                <button key={each.id} className={each.id === chosen ? 'row active' : 'row'} title={each.id} onClick={() => pick(each.id)}>
                  {each.name}
                </button>
              ))}
            </div>
          ))}
          {models && words.length > 0 && groups.size === 0 && <p className="meta">{name} offers no such model.</p>}
        </div>
        <div className="efforts">
          <h4>Thinking</h4>
          {stays && !models?.efforts ? (
            <p className="meta">In a trusted context {name} thinks as hard as its own settings say. It cannot be told otherwise from here yet.</p>
          ) : (
            [null, ...(stays || agent === 'claude' ? (models?.efforts ?? []) : EFFORTS)].map((each) => (
              <button key={each ?? 'own'} className={each === effort ? 'chip on' : 'chip'} aria-pressed={each === effort} onClick={() => onTune(chosen, each)}>
                {each ?? 'own'}
              </button>
            ))
          )}
        </div>
      </div>
    </>
  )
}

/** One changed file shows as it is. More fold into a line that says how many. */
function Fold({ count, children }: { count: number; children: ReactNode }) {
  if (count < 2) return <>{children}</>
  return (
    <details className="changes">
      <summary>{count} files changed</summary>
      {children}
    </details>
  )
}
