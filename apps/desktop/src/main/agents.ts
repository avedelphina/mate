import { execFile } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EFFORTS } from '../shared/effort'
import { PROFILE, preparePrivate } from './endpoint'
import { AGENT_TOOLS } from './grants'

export type AgentKind = 'claude' | 'codex' | 'kimi' | 'hermes' | 'private'

/** What an agent said or did, whichever agent it is. */
export type AgentEvent =
  | { type: 'session'; id: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; detail: string }
  | { type: 'error'; message: string }

export type Turn = {
  /** The project folder. The agent works here. */
  cwd: string
  contextDir: string
  /** The agent works on a copy of the project. It may read the context, and writes only in its working folder. */
  copy?: boolean
  /** Folders outside the context that the reader gave as references: read, never written. See references.ts. */
  references?: string[]
  /** The agent's own id for this conversation, from an earlier turn. */
  resume: string | null
  /** False until the reviewer has approved the plan. */
  mayWrite: boolean
  /** The model and the thinking effort the reader chose, when they did. See `isModel` and shared/effort.ts. */
  model?: string
  effort?: string
  /** An absolute path of a picture in the context, for an agent that looks at it. At most one. */
  picture?: string
  /** A file of MCP servers, with a server that moves the files of the project. See grants.ts. */
  mcpConfig?: string
  /** The address of that server, for an agent that takes its settings on the command line. Its token is in MATE_FILES_TOKEN. */
  mcpUrl?: string
  /** A trusted context: Claude also gets the reader's MCP servers (their connectors), but not their hooks. See architecture.md. */
  trusted?: boolean
  /** Commands may run in this turn: the reader let them in this context, and the plan is approved. See `commandStep`. */
  commands?: boolean
  /** The permission rule of each of those servers, from connectorRules. Claude asks for each one in a turn that writes. */
  connectors?: string[]
}

/**
 * A model as an agent names it, such as `openrouter:anthropic/claude-sonnet-4.6`. It becomes a word
 * on a command line and a session file may carry any text, so it is checked where it is used: it
 * must not read as an option.
 */
export const isModel = (model: unknown): model is string =>
  typeof model === 'string' && model.length <= 200 && /^[A-Za-z0-9][^\s\0]*$/.test(model)

type Adapter = {
  label: string
  command: string
  /** The message goes in on stdin, never on the command line. */
  args(turn: Turn): string[]
  /**
   * The arguments that start the agent speaking the Agent Client Protocol, with all its own tools.
   * It is started this way only in a context the reader trusts. See acp.ts and trust.ts.
   */
  acp?: string[]
  /**
   * Set for an agent that can be held to file tools only by nothing but its own command line, and has no
   * such way here. It is started in a context the reader trusts and in no other.
   */
  trustedOnly?: boolean
  /** Whether a message can be put into a turn while the agent works (Hermes `/steer`). Else it waits behind the turn. */
  steers?: boolean
  /**
   * The agent's own modes over ACP, for a turn before the plan is approved and for one after. Without
   * this, `default` asks before every edit and `accept_edits` lets edits through.
   */
  modes?: { plan: string; write: string }
  /**
   * The ask with which the agent shows a plan it made in its plan mode. Mate puts the plan into the
   * answer, where the reader approves it as any other, and says `no` with the option that ends the
   * plan mode: "revise" makes the agent send the plan again and again.
   */
  planAsk?: { title: string; no: string }
  /**
   * The titles under which the agent asks to change a file. Once the plan is approved, Mate says yes to
   * these, as `accept_edits` does for Hermes. It asks the reader about everything else.
   */
  edits?: string[]
  /**
   * The arguments on another machine, where the agent has no folder and is given no file tools.
   * Only an agent that has this can be invited over SSH.
   */
  remoteArgs?(resume: string | null): string[]
  /** One line of what the agent prints on another machine, when that is not what it prints here. */
  remoteRead?(line: string): AgentEvent[]
  /** One line of the agent's output. A line that is not an event gives nothing. */
  read(line: string): AgentEvent[]
  /** What the agent runs inside, set up first: the words of the command line before its own. */
  within?(env: NodeJS.ProcessEnv, turn: Turn): Promise<string[]>
}

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const short = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value ?? '')).slice(0, 200)

/**
 * Each agent is run without a terminal, with tools for reading and editing files and nothing else:
 * no shell, no web. What it may write is not left to the agent. The guard in guard.ts decides.
 *
 * In a context the reader trusts, Hermes is not held to that: it runs with the tools it has in the
 * reader's own terminal, and asks the reader before what it would ask there. The guard still rules
 * on the context folder, and sees nothing outside it.
 */
// ponytail: trust changes Hermes only. Claude and Codex keep their limits in every context.
// Give each its own `acp` when someone works with them that way.
/** What Claude Code is offered in the picker: its own aliases, so the newest of each is meant. Not asked of the CLI. */
export const CLAUDE_MODELS = [
  { id: 'fable', name: 'Fable', from: 'Anthropic' },
  { id: 'opus', name: 'Opus', from: 'Anthropic' },
  { id: 'sonnet', name: 'Sonnet', from: 'Anthropic' },
  { id: 'haiku', name: 'Haiku', from: 'Anthropic' }
]
/** The steps `claude --effort` takes. A shorter list than Hermes has. */
export const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

/** The rules Claude is allowed to use in a turn: the reader's servers in a trusted context, and Mate's file tools. */
function allowedTools(turn: Turn): string[] {
  const rules = [...(turn.trusted ? (turn.connectors ?? []) : []), ...(turn.mcpConfig ? AGENT_TOOLS.map((tool) => `mcp__mate-files__${tool}`) : [])]
  return rules.length ? ['--allowedTools', ...rules] : []
}

let connectorCache: { at: number; rules: string[] } | null = null

/** The rule of each server in the output of `claude mcp list`: a line is `NAME: ADDRESS - STATUS`. */
export function serverRules(output: string): string[] {
  return output
    .split('\n')
    .map((line) => /^(.+?): /.exec(line)?.[1])
    .filter((name): name is string => !!name)
    .map((name) => `mcp__${name.replace(/[^A-Za-z0-9_-]/g, '_')}`)
}

/**
 * A permission rule for each MCP server the reader has, as Claude names them: `mcp__` and the name with every
 * character but a letter, digit, `_` or `-` as `_`. A wildcard is not taken in a turn that writes, so each is named.
 * `claude mcp list` checks every server, which takes seconds: the list is kept for ten minutes.
 */
export function connectorRules(): Promise<string[]> {
  if (connectorCache && Date.now() - connectorCache.at < 10 * 60_000) return Promise.resolve(connectorCache.rules)
  return new Promise((resolve) => {
    execFile('claude', ['mcp', 'list'], { env: agentEnvironment(), timeout: 120_000, maxBuffer: 1 << 20 }, (_error, stdout) => {
      const rules = serverRules(String(stdout ?? ''))
      if (rules.length) connectorCache = { at: Date.now(), rules }
      resolve(rules)
    })
  })
}

/**
 * Whether a step an agent asks about is a command the reader has let run without asking: Kimi and Hermes ask before
 * their commands, and this answers yes once commands are allowed. An ask with answers to pick from is not one.
 * Hermes marks its commands `execute`; Kimi marks none, and titles its shell `Bash`.
 */
export function commandStep(ask: { kind?: string; title?: string; choices?: unknown }, commands: boolean): boolean {
  // Kimi sends no kind for its shell: its step is titled with the tool, `Bash`.
  const execute = ask.kind === 'execute' || (ask.kind === undefined && ask.title === 'Bash')
  return commands && execute && !ask.choices
}

export const AGENTS: Record<AgentKind, Adapter> = {
  claude: {
    label: 'Claude',
    command: 'claude',
    // In a trusted context the connectors must be ready before the first message, or the turn is
    // started without them.
    async within(env, turn) {
      if (turn.trusted) env.MCP_CONNECTION_NONBLOCKING = '0'
      return []
    },
    args: (turn) => [
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--permission-mode',
      turn.mayWrite ? 'acceptEdits' : 'plan',
      '--tools',
      // Bash is in the list only when the reader let commands run here, after the plan is approved.
      turn.commands ? 'Read,Glob,Grep,Edit,Write,Bash' : 'Read,Glob,Grep,Edit,Write',
      ...(turn.mcpConfig ? ['--mcp-config', turn.mcpConfig] : []),
      // A trusted context may use the reader's servers, each by its rule. Mate's file tools are allowed by their own rules.
      ...allowedTools(turn),
      ...(isModel(turn.model) ? ['--model', turn.model] : []),
      ...(turn.effort && CLAUDE_EFFORTS.includes(turn.effort) ? ['--effort', turn.effort] : []),
      '--add-dir',
      turn.contextDir,
      ...(turn.references ?? []),
      // On a copy the context is there to be read, and so is a reference. Claude Code lets an added folder be written too, so editing
      // it is refused here: the copy is the one place it writes. The rule names the real path, which is what Claude Code checks a link against.
      ...(turn.copy || turn.references?.length
        ? ['--disallowedTools', ...(turn.copy ? [`Edit(/${realpathSync(turn.contextDir)}/**)`] : []), ...(turn.references ?? []).map((each) => `Edit(/${each}/**)`)]
        : []),
      // The context may come from someone else's repository. Its own settings and hooks are not run,
      // and the reader's plugins do not see what is said here. In a trusted context the reader's own
      // settings load, with their connectors, and their hooks stay off: a hook would send this turn
      // to a memory service.
      ...(turn.trusted ? ['--setting-sources', 'user', '--settings', '{"disableAllHooks":true}'] : ['--strict-mcp-config', '--setting-sources', '']),
      ...(turn.resume ? ['--resume', turn.resume] : [])
    ],
    read(line) {
      const event = parse(line)
      if (event.type === 'system' && event.subtype === 'init') return [{ type: 'session', id: String(event.session_id) }]
      if (event.type === 'result' && event.is_error) return [{ type: 'error', message: short(event.result) }]
      if (event.type !== 'assistant') return []
      const blocks: Json[] = event.message?.content ?? []
      return blocks.flatMap((block): AgentEvent[] => {
        if (block.type === 'text') return [{ type: 'text', text: block.text + '\n\n' }]
        if (block.type !== 'tool_use') return []
        const input: Json = block.input ?? {}
        return [{ type: 'tool', name: block.name, detail: short(input.file_path ?? input.pattern ?? input.path ?? input) }]
      })
    }
  },

  codex: {
    label: 'Codex',
    command: 'codex',
    // The token is read from the environment, so it stays out of the process list. `exec` refuses any
    // approval it is asked for, so this server's tools are approved here: they are judged, and the sandbox is unchanged.
    // Its shell is off unless commands are allowed: with the shell off Codex can still edit files.
    args: (turn) => [
      ...(turn.commands ? [] : ['-c', 'features.shell_tool=false', '-c', 'features.unified_exec=false']),
      ...(turn.mcpUrl
        ? ['-c', `mcp_servers.mate-files.url=${JSON.stringify(turn.mcpUrl)}`, '-c', 'mcp_servers.mate-files.bearer_token_env_var="MATE_FILES_TOKEN"', '-c', `mcp_servers.mate-files.enabled_tools=${JSON.stringify(AGENT_TOOLS)}`, '-c', 'mcp_servers.mate-files.default_tools_approval_mode="approve"']
        : []),
      'exec',
      '--json',
      '--skip-git-repo-check',
      '--sandbox',
      turn.mayWrite ? 'workspace-write' : 'read-only',
      '-C',
      turn.cwd,
      ...(turn.resume ? ['resume', turn.resume] : []),
      '-'
    ],
    // codex-cli 0.174 (`exec --json`): one event per line, with the work in `item`.
    read(line) {
      const event: Json = parse(line)
      const item: Json = event.item ?? {}
      switch (event.type) {
        case 'thread.started':
          return [{ type: 'session', id: String(event.thread_id) }]
        case 'item.started':
          if (item.type === 'command_execution') return [{ type: 'tool', name: 'shell', detail: short(item.command) }]
          if (item.type === 'file_change') return [{ type: 'tool', name: 'edit', detail: short((item.changes ?? []).map((change: Json) => change.path).join(', ')) }]
          if (item.type === 'mcp_tool_call') return [{ type: 'tool', name: String(item.tool), detail: short(Object.values(item.arguments ?? {}).join(' ')) }]
          return []
        case 'item.completed':
          return item.type === 'agent_message' ? [{ type: 'text', text: item.text + '\n\n' }] : []
        case 'turn.failed':
        case 'error':
          return [{ type: 'error', message: short(event.error?.message ?? event.message) }]
        default:
          return []
      }
    }
  },

  // `kimi acp` takes no list of tools: it has a shell and the web whatever its agent file says, and in
  // its `auto` mode it runs them unasked. So it stays between turns, in a trusted context only, and
  // asks before every step but a read.
  kimi: {
    label: 'Kimi',
    command: 'kimi',
    args: () => {
      throw new Error('Kimi works only in a context you trust.')
    },
    read: () => [],
    acp: ['acp'],
    trustedOnly: true,
    edits: ['Write', 'Edit'],
    // Its plan mode reads and writes nothing in the folder; it saves the plan where its sessions are.
    modes: { plan: 'plan', write: 'default' },
    planAsk: { title: 'ExitPlanMode', no: 'plan_reject_and_exit' }
  },

  hermes: {
    label: 'Hermes',
    command: 'hermes',
    args: (turn) => [
      'chat',
      '--query-file',
      '-',
      // Hermes refuses --image in its stream format, so a turn with a picture is quiet text, read as text.
      ...(turn.picture ? ['-Q'] : ['--format', 'stream-json']),
      '--in',
      turn.cwd,
      '--source',
      'tool',
      '-t',
      'file',
      // Hermes reads the provider out of the model's name itself.
      ...(isModel(turn.model) ? ['-m', turn.model] : []),
      ...(turn.effort && EFFORTS.includes(turn.effort) ? ['--reasoning', turn.effort] : []),
      // A path, never a name the agent could take for an option: it is absolute, checked in sessions.ts.
      ...(turn.picture ? ['--image', turn.picture] : []),
      ...(turn.resume ? ['--resume', turn.resume] : [])
    ],
    acp: ['acp'],
    steers: true,
    // `todo` is a toolset that touches nothing. Hermes must not read or write the other machine's files.
    // Quiet text, not the event stream: an older Hermes on the other machine does not have the stream.
    // In quiet mode the answer is all that is printed, and the session id goes to stderr.
    remoteArgs: (resume) => [
      'chat',
      '-Q',
      '--query-file',
      '-',
      '--source',
      'tool',
      '-t',
      'todo',
      ...(resume ? ['--resume', resume] : [])
    ],
    remoteRead: (line) => [{ type: 'text', text: line + '\n' }],
    read(line) {
      const event = parse(line)
      switch (event.type) {
        case 'system':
          return event.session_id ? [{ type: 'session', id: String(event.session_id) }] : []
        case 'text':
          return [{ type: 'text', text: String(event.text) }]
        case 'tool_use':
          return [{ type: 'tool', name: event.name, detail: short(event.input?.path ?? event.input) }]
        case 'error':
          return [{ type: 'error', message: short(event.message ?? event.error) }]
        case 'result':
          return event.exit_code ? [{ type: 'error', message: short(event.text || 'Hermes stopped with an error.') }] : []
        default:
          return []
      }
    }
  },

  // Hermes on the reader's own endpoint, in a private context that allows it. The platform sandbox
  // lets it reach Mate's relay and nothing else, under Mate's own profile: the reader's may fall
  // back to the cloud. Files only, whatever the trust, and the model is the endpoint's.
  private: {
    label: 'Hermes on your endpoint',
    command: 'hermes',
    args: (turn) => ['-p', PROFILE, ...AGENTS.hermes.args({ ...turn, model: undefined, effort: undefined })],
    within: (env, turn) => preparePrivate(env, turn.contextDir),
    read: (line) => AGENTS.hermes.read(line),
    remoteRead: (line) => AGENTS.hermes.remoteRead!(line)
  }
}

function parse(line: string): Json {
  try {
    const value = JSON.parse(line)
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

/**
 * The environment an agent is started in. A window opened from the Finder has a short PATH, so
 * the usual places for these tools are added. What marks this process as Electron, or as running
 * inside another agent, is taken out.
 */
export function agentEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SSE_PORT']) delete env[name]
  const extra = [path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.kimi-code/bin'), '/opt/homebrew/bin', '/usr/local/bin']
  env.PATH = [env.PATH, ...extra].filter(Boolean).join(path.delimiter)
  return env
}

/** A test puts a stand-in here. */
export const SSH = { command: 'ssh' }

/** A host name as ssh takes it. Nothing that ssh could read as an option. */
export const isHost = (host: string) => /^[A-Za-z0-9][A-Za-z0-9._@-]*$/.test(host)

/** Run a command on another machine. ssh hands the words to a shell there, so each one is quoted. */
export function sshArgs(host: string, command: string, args: string[]): string[] {
  if (!isHost(host)) throw new Error('That is not a host name.')
  const quoted = [command, ...args].map((word) => `'${word.replace(/'/g, `'\\''`)}'`)
  return ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, '--', ...quoted]
}

/** The hosts named in the reader's ssh config. A pattern such as `*` is not a host. */
function listHosts(): string[] {
  try {
    const config = readFileSync(path.join(os.homedir(), '.ssh', 'config'), 'utf8')
    const names = [...config.matchAll(/^[ \t]*Host[ \t]+(.+)$/gim)].flatMap((match) => match[1].trim().split(/\s+/))
    return [...new Set(names)].filter(isHost)
  } catch {
    return []
  }
}

export type AgentInfo = { kind: AgentKind; label: string; found: boolean; host: string | null }

/** Where to look for agents: the PATH of this computer, or the hosts in the reader's ssh config. */
export type Way = 'here' | 'ssh'

/** What a way finds. Those on this computer are offered as they are; those over ssh the reader picks from. */
export function discoverAgents(way: Way): AgentInfo[] {
  const kinds = Object.keys(AGENTS) as AgentKind[]
  if (way === 'ssh')
    return listHosts().flatMap((host) =>
      kinds.filter((kind) => AGENTS[kind].remoteArgs).map((kind) => ({ kind, label: `${AGENTS[kind].label} on ${host}`, found: true, host }))
    )
  const folders = (agentEnvironment().PATH ?? '').split(path.delimiter)
  const present = (command: string) => folders.some((folder) => existsSync(path.join(folder, command)))
  return kinds.map((kind) => ({
    kind,
    label: AGENTS[kind].label,
    found:
      present(AGENTS[kind].command) &&
      (kind !== 'private' || process.platform === 'darwin' || (process.platform === 'linux' && present('bwrap') && present('python3'))),
    host: null
  }))
}

/** Whether the reader may add this agent: a known kind, and a host only for a kind that can be reached over ssh. */
export function addable(kind: unknown, host: unknown): host is string | null {
  if (typeof kind !== 'string' || !Object.hasOwn(AGENTS, kind)) return false
  if (host === null) return true
  return typeof host === 'string' && isHost(host) && !!AGENTS[kind as AgentKind].remoteArgs
}

/** An agent on another machine the reader added. The host is not asked: ssh finds out when the agent starts. */
export function describeAgent(kind: AgentKind, host: string): AgentInfo {
  return { kind, label: `${AGENTS[kind].label} on ${host}`, found: true, host }
}
