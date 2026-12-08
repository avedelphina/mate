import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { AGENTS, type Turn } from '../src/main/agents.ts'
import { AGENT_TOOLS, grantAgent, grantOf } from '../src/main/grants.ts'
import { callTool, type Binding } from '../src/main/mcp.ts'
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
