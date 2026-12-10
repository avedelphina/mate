import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { AGENTS, commandStep, serverRules, type Turn } from '../src/main/agents.ts'
import { AGENT_TOOLS, grantAgent, grantOf } from '../src/main/grants.ts'
import { callTool, type Binding } from '../src/main/mcp.ts'
import { allowsCommands, setCommanding, setTrusted } from '../src/main/trust.ts'
import { loadSession, sendMessage, startSession, stopAllTurns } from '../src/main/sessions.ts'

test('a grant of an agent reaches only the tools that move files of its own session, and ends when revoked', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-door-'))
  try {
    const draft = path.join(root, 'projects/review/draft')
    await mkdir(draft, { recursive: true })
    await writeFile(path.join(draft, 'a.md'), '# A\n')
    await writeFile(path.join(draft, 'b.md'), '# B\n')
    await mkdir(path.join(root, 'projects/sibling/draft'), { recursive: true })
    await writeFile(path.join(root, 'projects/sibling/draft/c.md'), '# C\n')

    const session = await startSession(root, 'review', 'mcp')
    const binding: Binding = { contextDir: root, project: 'review', id: session.id }
    const granted = grantAgent(binding)
    assert.deepEqual(grantOf(granted.token), binding)
    const asAgent = (name: string, input: Record<string, string>) => callTool(binding, name, input, 'agent', () => {}, false, AGENT_TOOLS)

    await callTool(binding, 'mate_plan', { plan: 'Tidy the drafts.' }, 'tester', () => {})
    await assert.rejects(asAgent('mate_rename', { path: 'projects/review/draft/a.md', name: 'x.md' }), /plan is not approved/)
    await (await sendMessage(root, 'review', session.id, 'Go.', true, () => {})).finished

    await assert.rejects(asAgent('mate_write', { path: 'projects/review/draft/a.md', text: '# X\n' }), /only moves and deletes/)
    await assert.rejects(asAgent('mate_rename', { path: 'projects/review/draft/a.md', name: 'sub/x.md' }), /no folder in it/)
    assert.match(await asAgent('mate_rename', { path: 'projects/review/draft/a.md', name: 'renamed.md' }), /^Moved projects\/review\/draft\/a\.md to projects\/review\/draft\/renamed\.md/)
    assert.equal(existsSync(path.join(draft, 'a.md')), false)
    assert.equal(await readFile(path.join(draft, 'renamed.md'), 'utf8'), '# A\n')
    await assert.rejects(asAgent('mate_delete', { path: 'projects/sibling/draft/c.md' }), /only files of your project/)
    assert.match(await asAgent('mate_delete', { path: 'projects/review/draft/b.md' }), /^Deleted/)

    const stored = await loadSession(root, 'review', session.id)
    assert.ok(stored.changes.some((change) => change.path === 'projects/review/draft/renamed.md'))
    assert.equal(stored.messages.some((message) => message.tools.some((step) => /^mate_(rename|move|delete)/.test(step))), false, 'an agent shows its own steps')

    granted.revoke()
    assert.equal(grantOf(granted.token), null)
  } finally {
    stopAllTurns()
    await rm(root, { recursive: true, force: true })
  }
})

test('Claude is given the file-moving tools through its config file, and only those', () => {
  const turn: Turn = { cwd: '/project', contextDir: '/context', resume: null, mayWrite: true, mcpConfig: '/context/.sessions/s/mate-files.json' }
  const args = AGENTS.claude.args(turn)
  assert.equal(args[args.indexOf('--mcp-config') + 1], turn.mcpConfig)
  const allowed = args.indexOf('--allowedTools')
  assert.deepEqual(args.slice(allowed + 1, allowed + 1 + AGENT_TOOLS.length), AGENT_TOOLS.map((tool) => `mcp__mate-files__${tool}`))
  assert.equal(AGENTS.claude.args({ ...turn, mcpConfig: undefined }).includes('--mcp-config'), false)
})

test('Codex is given the file-moving tools by its command line, with the token in the environment', () => {
  const turn: Turn = { cwd: '/project', contextDir: '/context', resume: null, mayWrite: true, mcpUrl: 'http://127.0.0.1:41757/mcp' }
  const args = AGENTS.codex.args(turn)
  assert.ok(args.includes('mcp_servers.mate-files.url="http://127.0.0.1:41757/mcp"'))
  assert.ok(args.includes('mcp_servers.mate-files.bearer_token_env_var="MATE_FILES_TOKEN"'))
  assert.ok(args.includes(`mcp_servers.mate-files.enabled_tools=${JSON.stringify(AGENT_TOOLS)}`))
  assert.equal(args.some((arg) => arg.includes('Bearer')), false, 'a token on the command line')
  assert.equal(AGENTS.codex.args({ ...turn, mcpUrl: undefined }).some((arg) => arg.includes('mcp_servers')), false)
})

test('a trusted context gives Claude the reader\'s connectors, without their hooks and with them ready; any other context keeps Claude isolated', async () => {
  const base: Turn = { cwd: '/project', contextDir: '/context', resume: null, mayWrite: false, mcpConfig: '/context/.sessions/s/mate-files.json' }
  const trusted = AGENTS.claude.args({ ...base, trusted: true })
  assert.equal(trusted.includes('--strict-mcp-config'), false)
  assert.deepEqual(trusted.slice(trusted.indexOf('--setting-sources'), trusted.indexOf('--setting-sources') + 4), ['--setting-sources', 'user', '--settings', '{"disableAllHooks":true}'])
  const connected = { ...base, trusted: true, connectors: ['mcp__claude_ai_Krisp'] }
  const allowed = AGENTS.claude.args(connected)
  assert.deepEqual(allowed.slice(allowed.indexOf('--allowedTools'), allowed.indexOf('--allowedTools') + 3), ['--allowedTools', 'mcp__claude_ai_Krisp', `mcp__mate-files__${AGENT_TOOLS[0]}`])

  const env: NodeJS.ProcessEnv = {}
  await AGENTS.claude.within?.(env, { ...base, trusted: true })
  assert.equal(env.MCP_CONNECTION_NONBLOCKING, '0')

  const other = AGENTS.claude.args(base)
  assert.equal(other.includes('--strict-mcp-config'), true)
  assert.deepEqual(other.slice(other.indexOf('--setting-sources'), other.indexOf('--setting-sources') + 2), ['--setting-sources', ''])
  assert.deepEqual(other.slice(other.indexOf('--allowedTools'), other.indexOf('--allowedTools') + 2), ['--allowedTools', `mcp__mate-files__${AGENT_TOOLS[0]}`])
  const plain: NodeJS.ProcessEnv = {}
  await AGENTS.claude.within?.(plain, base)
  assert.equal(plain.MCP_CONNECTION_NONBLOCKING, undefined)
})

test('the reader\'s servers are named as Claude names their tools', () => {
  const listed = 'Checking MCP server health…\n\nclaude.ai Krisp: https://mcp.krisp.ai/mcp - ✔ Connected\nplugin:design:google calendar:  (HTTP) - - Not configured\nbeacon: http://127.0.0.1:8643/mcp (HTTP) - ✘ Failed to connect\n'
  assert.deepEqual(serverRules(listed), ['mcp__claude_ai_Krisp', 'mcp__plugin_design_google_calendar', 'mcp__beacon'])
})

test('commands are off until the reader lets them run, and then Claude gets Bash, Codex gets its shell, and a command step is answered yes', async () => {
  const base: Turn = { cwd: '/project', contextDir: '/context', resume: null, mayWrite: true }
  const claudeTools = (turn: Turn) => AGENTS.claude.args(turn)[AGENTS.claude.args(turn).indexOf('--tools') + 1]
  assert.equal(claudeTools(base), 'Read,Glob,Grep,Edit,Write')
  assert.equal(claudeTools({ ...base, commands: true }), 'Read,Glob,Grep,Edit,Write,Bash')

  assert.ok(AGENTS.codex.args(base).includes('features.shell_tool=false'))
  assert.equal(AGENTS.codex.args({ ...base, commands: true }).includes('features.shell_tool=false'), false)

  assert.equal(commandStep({ kind: 'execute' }, true), true)
  assert.equal(commandStep({ kind: 'execute' }, false), false)
  assert.equal(commandStep({ kind: 'edit' }, true), false)
  assert.equal(commandStep({ kind: 'execute', choices: [{ id: 'a', name: 'a' }] }, true), false)
  assert.equal(commandStep({ title: 'Bash' }, true), true, 'Kimi sends no kind for its shell')
  assert.equal(commandStep({ title: 'Edit' }, true), false)
  assert.equal(commandStep({ title: 'Bash' }, false), false)

  // Commands count only in a context the reader trusts, and trust taken back turns them off.
  const folder = await mkdtemp(path.join(tmpdir(), 'mate-commands-'))
  try {
    assert.equal(allowsCommands(folder), false)
    setCommanding(folder, true)
    assert.equal(allowsCommands(folder), false, 'commands without trust')
    setTrusted(folder, true)
    assert.equal(allowsCommands(folder), true)
    setTrusted(folder, false)
    assert.equal(allowsCommands(folder), false, 'commands after trust is taken back')
    setCommanding(folder, false)
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
