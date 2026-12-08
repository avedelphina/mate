import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { outcome } from '../src/main/acp.ts'
import { AGENTS } from '../src/main/agents.ts'
import { allowNoMore, answerAsk, attend, doors, listModels, sendMessage, startSession, stopAllTurns, tuneSession, whenIdle, working, type Session } from '../src/main/sessions.ts'
import { keepTrustIn, setTrusted } from '../src/main/trust.ts'

test('a yes to an agent is for this once, and a yes it cannot take that way is a no', () => {
  const offered = [
    { kind: 'allow_always', optionId: 'always' },
    { kind: 'allow_once', optionId: 'once' },
    { kind: 'reject_once', optionId: 'no' }
  ]
  assert.deepEqual(outcome(offered, true), { outcome: { outcome: 'selected', optionId: 'once' } })
  assert.deepEqual(outcome(offered, false), { outcome: { outcome: 'selected', optionId: 'no' } })
  // Only "always" is offered: Mate does not allow for good on the reader's behalf.
  assert.deepEqual(outcome([offered[0], offered[2]], true), { outcome: { outcome: 'selected', optionId: 'no' } })
  assert.deepEqual(outcome([offered[0]], true), { outcome: { outcome: 'cancelled' } })
  // An answer to a question is one of the options that say yes once, and nothing else.
  const question = [{ kind: 'allow_once', optionId: 'q0_opt_0' }, { kind: 'allow_once', optionId: 'q0_opt_1' }, { kind: 'reject_once', optionId: 'q0_skip' }]
  assert.deepEqual(outcome(question, true, undefined, 'q0_opt_1'), { outcome: { outcome: 'selected', optionId: 'q0_opt_1' } })
  assert.deepEqual(outcome(question, true, undefined, 'q0_skip'), { outcome: { outcome: 'selected', optionId: 'q0_skip' } })
  assert.deepEqual(outcome(question, true, undefined, 'elsewhere'), { outcome: { outcome: 'selected', optionId: 'q0_skip' } })
  assert.deepEqual(outcome(question, false, undefined, 'q0_opt_1'), { outcome: { outcome: 'selected', optionId: 'q0_skip' } })
  // A no that names its option gets it, when it is a no.
  const two = [offered[1], { kind: 'reject_once', optionId: 'revise' }, offered[2]]
  assert.deepEqual(outcome(two, false, 'no'), { outcome: { outcome: 'selected', optionId: 'no' } })
  assert.deepEqual(outcome(two, true, 'no'), { outcome: { outcome: 'selected', optionId: 'once' } })
  assert.deepEqual(outcome(two, false, 'once'), { outcome: { outcome: 'selected', optionId: 'revise' } })
})

/**
 * A stand-in for an agent that speaks the Agent Client Protocol. Every turn it edits the draft
 * and asks before a command, unless the message says "quick". A turn whose message says "wait"
 * goes on until it is steered.
 */
const AGENT = (log: string, kimi = false) => `#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
import readline from 'node:readline'
const note = (what) => appendFileSync(${JSON.stringify(log)}, JSON.stringify(what) + '\\n')
const send = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }))
const say = (sessionId, update) => send({ method: 'session/update', params: { sessionId, update } })
const text = (words) => say('s1', { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: words } })
note({ started: process.argv.slice(2) })
const answers = new Map()
let steered = () => {}
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const message = JSON.parse(line)
  if (message.method === undefined) return answers.get(message.id)?.(message.result)
  const reply = (result) => send({ id: message.id, result })
  if (message.method === 'initialize') return reply({ protocolVersion: 1 })
  if (message.method === 'session/new') note({ servers: message.params.mcpServers })
  if (message.method === 'session/set_config_option') return note({ option: [message.params.configId, message.params.value] }), reply({})
  if (message.method === 'session/new' && ${kimi}) return reply({ sessionId: 's1', configOptions: [
    { id: 'model', currentValue: 'kimi/own', options: [{ value: 'kimi/own', name: 'Own' }, { value: 'kimi/big', name: 'Big' }] },
    { id: 'thinking', currentValue: 'high', options: [{ value: 'low' }, { value: 'high' }, { value: 'max' }] }] })
  if (message.method === 'session/new') return reply({ sessionId: 's1', models: { currentModelId: 'custom:own', availableModels: [
    { modelId: 'custom:own', name: 'custom · own', description: 'Provider: custom • current' },
    { modelId: 'shop:big/model-1', name: 'big/model-1', description: 'Provider: Shop' }] } })
  if (message.method === 'session/set_model') return note({ model: message.params.modelId }), reply({})
  if (message.method === 'session/set_mode') return note({ mode: message.params.modeId }), reply({})
  if (message.method !== 'session/prompt') return send({ id: message.id, error: { code: -32601, message: 'no' } })
  const said = message.params.prompt[0].text
  note({ prompt: said })
  if (said.startsWith('/steer ')) {
    text('⏩ Steer queued for the active turn: ' + said.slice(7))
    steered(said.slice(7))
    return reply({ stopReason: 'end_turn' })
  }
  // Another conversation of the same agent. It is not Mate's, and must not reach the reader.
  say('other', { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'NOT YOURS' } })
  text('Working. ')
  say('s1', { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'a thought' } })
  say('s1', { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'write_file: draft/document.md', kind: 'edit' })
  appendFileSync('draft/document.md', 'Agent line.\\n')
  const answer = said.includes('quick') ? { outcome: { optionId: 'not asked' } } : await new Promise((resolve) => {
    answers.set(99, resolve)
    send({ id: 99, method: 'session/request_permission', params: { sessionId: 's1',
      toolCall: { toolCallId: 't2', title: said.includes('EDITASK') ? 'Write' : said.includes('PLANASK') ? 'ExitPlanMode' : said.includes('QUESTION') ? 'AskUserQuestion' : 'terminal: rm old.txt',
      content: [{ type: 'content', content: { type: 'text', text: said.includes('QUESTION') ? 'Which color?' : 'Plan saved to: /x/plan.md\\n\\n# Plan\\nChange the line.' } }], rawInput: said.includes('PLANASK') || said.includes('QUESTION') ? undefined : { tool: 'terminal', arguments: { command: 'rm old.txt' } } },
      options: said.includes('QUESTION')
        ? [{ kind: 'allow_once', optionId: 'q0_opt_0', name: 'red' }, { kind: 'allow_once', optionId: 'q0_opt_1', name: 'blue' }, { kind: 'reject_once', optionId: 'q0_skip', name: 'Skip' }]
        : said.includes('PLANASK')
        ? [{ kind: 'allow_once', optionId: 'plan_approve' }, { kind: 'reject_once', optionId: 'plan_revise' }, { kind: 'reject_once', optionId: 'plan_reject_and_exit' }]
        : [{ kind: 'allow_once', optionId: 'yes' }, { kind: 'reject_once', optionId: 'no' }] } })
  })
  text('The answer was ' + answer.outcome.optionId + '.')
  if (said.includes('wait')) text(' Then: ' + (await new Promise((resolve) => (steered = resolve))) + '.')
  reply({ stopReason: 'end_turn' })
})
`

test('in a trusted context the agent stays, asks before it acts, and can be told something while it works', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-acp-'))
  const out = `${root}-out`
  const command = AGENTS.hermes.command
  const until = async (found: () => boolean) => {
    for (let waited = 0; !found(); waited += 20) {
      if (waited > 5000) throw new Error('It did not happen.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log')))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.hermes.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)
    doors.forAgent = async (_context, _project, id) => ({ url: 'http://127.0.0.1:1/mcp', token: `door-for-${id}` })
    const logged = async () => (await readFile(path.join(out, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
    const draft = () => readFile(path.join(root, 'projects/review/draft/document.md'), 'utf8')

    const session = await startSession(root, 'review', 'hermes')
    let now: Session = session
    const first = await sendMessage(root, 'review', session.id, 'Tidy the draft.', false, (next) => (now = next))

    // The agent waits for the reader. The command it asks about is shown, and nothing else is.
    await until(() => (now.asks ?? []).length === 1)
    assert.deepEqual(now.asks, [{ id: 't2', title: 'terminal: rm old.txt', detail: 'rm old.txt' }])
    answerAsk(session.id, 't2', false)
    const planned = await first.finished
    assert.deepEqual(planned.asks, [])
    const said = planned.messages.at(-2)!
    assert.deepEqual([said.text, said.tools], ['The answer was no.', ['write_file: draft/document.md']])
    assert.deepEqual(said.aside, ['Working.'])
    // The plan is not approved, so the edit was put back and waits, whatever the agent was allowed.
    assert.equal(await draft(), 'Draft text.\n')
    assert.deepEqual(planned.held.map((held) => held.path), ['projects/review/draft/document.md'])

    // The approval goes to the same agent, still there. It is told only what is new, and it may edit now.
    const second = await sendMessage(root, 'review', session.id, 'And wait for me.', true, (next) => (now = next))
    await until(() => (now.asks ?? []).length === 1)
    answerAsk(session.id, 't2', true)
    await until(() => now.messages.at(-1)!.text.includes('The answer was yes.'))
    // Said mid-turn, it is taken into the turn. What the agent says after it is its answer to it.
    await sendMessage(root, 'review', session.id, 'Shorter.', false, (next) => (now = next))
    const done = await second.finished
    assert.deepEqual(
      done.messages.slice(-3).map((each) => [each.role, each.text]),
      [['agent', 'The answer was yes.'], ['you', 'Shorter.'], ['agent', 'Then: Shorter..']]
    )
    assert.equal(done.messages.some((each) => each.waiting), false)
    assert.equal(await draft(), 'Draft text.\nAgent line.\n')
    assert.deepEqual(done.changes.map((change) => change.path), ['projects/review/draft/document.md'])

    const log = await logged()
    assert.deepEqual(log.filter((each) => each.started), [{ started: ['acp'] }])
    // Mate's door for it, which only reads, and a second door for the tools that move its files, each over HTTP with its own token.
    const servers = log.find((each) => each.servers)!.servers as { name: string; url: string; headers: { value: string }[] }[]
    assert.deepEqual(servers.map((each) => [each.name, each.url]), [
      ['mate', 'http://127.0.0.1:1/mcp'],
      ['mate-files', 'http://127.0.0.1:0/mcp']
    ])
    assert.equal(servers[0].headers[0].value, `Bearer door-for-${session.id}`)
    assert.match(servers[1].headers[0].value, /^Bearer [0-9a-f]{48}$/)
    assert.deepEqual(log.filter((each) => each.mode).map((each) => each.mode), ['default', 'accept_edits'])
    const prompts = log.filter((each) => each.prompt).map((each) => each.prompt as string)
    assert.match(prompts[0], /You have been invited[\s\S]*Tidy the draft\.$/)
    assert.doesNotMatch(prompts[1], /You have been invited/)
    assert.equal(prompts[2], '/steer Shorter.')

    // Trust taken away: the agent that stayed is sent away, and the next one gets file tools only.
    setTrusted(root, false)
    await (await sendMessage(root, 'review', session.id, 'Once more.', false, (next) => (now = next))).finished
    assert.deepEqual((await logged()).filter((each) => each.started).at(-1)!.started.slice(-2), ['-t', 'file'])
  } finally {
    AGENTS.hermes.command = command
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('the reader chooses the model and the effort of a conversation with Hermes', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-tune-'))
  const out = `${root}-out`
  const command = AGENTS.hermes.command
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log')))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.hermes.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)
    const logged = async () => (await readFile(path.join(out, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
    const turn = async (id: string) => (await sendMessage(root, 'review', id, 'A quick one.', false, () => {})).finished

    // What Hermes offers, as the reader sees it: the name, and who serves it.
    assert.deepEqual(await listModels(), {
      current: 'custom:own',
      all: [
        { id: 'custom:own', name: 'own', from: 'custom' },
        { id: 'shop:big/model-1', name: 'big/model-1', from: 'Shop' }
      ]
    })

    const session = await startSession(root, 'review', 'hermes')
    await assert.rejects(tuneSession(root, 'review', session.id, '--yolo', null), /not a model/)
    await assert.rejects(tuneSession(root, 'review', session.id, null, 'hardest'), /not a thinking effort/)
    const codex = await startSession(root, 'review', 'codex')
    await assert.rejects(tuneSession(root, 'review', codex.id, 'shop:big/model-1', null), /Only Claude, Hermes/)

    // The agent that stays is told the model once, before its first turn with it.
    await tuneSession(root, 'review', session.id, 'shop:big/model-1', 'low')
    await turn(session.id)
    await turn(session.id)
    assert.deepEqual((await logged()).filter((each) => each.model), [{ model: 'shop:big/model-1' }])

    // The choice given back: the agent that was told a model is sent away, and a new one thinks with its own.
    const before = (await logged()).filter((each) => each.started).length
    const own = await tuneSession(root, 'review', session.id, null, null)
    assert.deepEqual([own.model, own.effort], [undefined, undefined])
    await turn(session.id)
    const after = await logged()
    assert.equal(after.filter((each) => each.started).length, before + 1)
    assert.equal(after.filter((each) => each.model).length, 1)

    // Started for one turn, as in a context that is not trusted, it is given both on its command line.
    setTrusted(root, false)
    await tuneSession(root, 'review', session.id, 'shop:big/model-1', 'low')
    await turn(session.id)
    assert.deepEqual((await logged()).filter((each) => each.started).at(-1)!.started.slice(-4), ['-m', 'shop:big/model-1', '--reasoning', 'low'])
  } finally {
    AGENTS.hermes.command = command
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('said while an agent that listens is working, a message waits for the turn to end when the reader says so', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-wait-'))
  const out = `${root}-out`
  const command = AGENTS.hermes.command
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log')))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.hermes.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)
    const logged = async () => (await readFile(path.join(out, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line))

    const session = await startSession(root, 'review', 'hermes')
    let now: Session = session
    // A quick turn that goes on until it is told something.
    const first = await sendMessage(root, 'review', session.id, 'A quick one, and wait for me.', false, (next) => (now = next))
    for (let waited = 0; !now.messages.at(-1)?.text.includes('The answer was'); waited += 20) {
      if (waited > 5000) throw new Error('The agent did not get to work.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    // To wait: it is not put into the turn. It is shown as waiting, and the agent has not heard it.
    const later = await sendMessage(root, 'review', session.id, 'A quick one for afterwards.', false, (next) => (now = next), true)
    assert.deepEqual([later.started.messages.at(-1)!.text, later.started.messages.at(-1)!.waiting], ['A quick one for afterwards.', true])
    assert.equal((await logged()).filter((each) => each.prompt).length, 1)

    // Not to wait: the agent takes it into the turn, which then ends. What waited goes as a turn of its own.
    await sendMessage(root, 'review', session.id, 'Now.', false, (next) => (now = next))
    const done = await first.finished
    const prompts = (await logged()).filter((each) => each.prompt).map((each) => each.prompt as string)
    assert.equal(prompts[1], '/steer Now.')
    assert.match(prompts[2], /A quick one for afterwards\.$/)
    assert.equal(prompts.length, 3)
    assert.equal(done.messages.some((each) => each.waiting), false)
  } finally {
    // The agent that stayed is sent away, as when the app closes. The test would not end with it there.
    stopAllTurns()
    AGENTS.hermes.command = command
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('a yes for the rest of the conversation is kept in memory, applies once the plan is approved, and can be taken back', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-allow-'))
  const out = `${root}-out`
  const command = AGENTS.hermes.command
  const until = async (found: () => boolean) => {
    for (let waited = 0; !found(); waited += 20) {
      if (waited > 5000) throw new Error('It did not happen.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log')))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.hermes.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)
    doors.forAgent = async (_context, _project, id) => ({ url: 'http://127.0.0.1:1/mcp', token: `door-for-${id}` })

    const session = await startSession(root, 'review', 'hermes')
    let now: Session = session
    // Before the plan is approved the agent is asked, and a yes for the conversation is kept but does not apply yet.
    const first = await sendMessage(root, 'review', session.id, 'Tidy the draft.', false, (next) => (now = next))
    await until(() => (now.asks ?? []).length === 1)
    answerAsk(session.id, 't2', true, undefined, 'kind')
    assert.deepEqual(now.auto, { all: false, kinds: ['terminal: rm old.txt'] })
    await first.finished

    // The plan is approved: the same step is let through without asking, and the turn says so.
    const second = await sendMessage(root, 'review', session.id, 'Go on.', true, (next) => (now = next))
    const done = await second.finished
    assert.deepEqual(done.asks, [])
    assert.equal(done.messages.find((each) => each.role === 'agent' && each.text.includes('The answer was yes.')) !== undefined, true)
    assert.ok(done.messages.some((each) => each.tools?.includes('Allowed without asking: terminal: rm old.txt')))

    // Taken back, it asks again. The yes is in memory only: the session file does not carry it.
    assert.equal((await allowNoMore(root, 'review', session.id)).auto, undefined)
    assert.doesNotMatch(await readFile(path.join(root, '.sessions/review', session.id, 'session.json'), 'utf8'), /"kinds"/)
    const third = await sendMessage(root, 'review', session.id, 'Again.', true, (next) => (now = next))
    await until(() => (now.asks ?? []).length === 1)
    answerAsk(session.id, 't2', false)
    await third.finished

    // Everything, once, for a step of any kind; a question with answers to pick from is still asked.
    const fourth = await sendMessage(root, 'review', session.id, 'Once more.', true, (next) => (now = next))
    await until(() => (now.asks ?? []).length === 1)
    answerAsk(session.id, 't2', true, undefined, 'all')
    assert.deepEqual(now.auto, { all: true, kinds: [] })
    await fourth.finished
    await allowNoMore(root, 'review', session.id)
  } finally {
    stopAllTurns()
    AGENTS.hermes.command = command
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('left to finish by itself, an agent that asks is told no, and the work is known to be done when it is', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-leave-'))
  const out = `${root}-out`
  const command = AGENTS.hermes.command
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log')))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.hermes.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)

    const session = await startSession(root, 'review', 'hermes')
    assert.equal(working(), 0)
    // The reader quits and lets the agent finish. This agent asks before a command, and nobody is there.
    attend(false)
    const turn = await sendMessage(root, 'review', session.id, 'Tidy the draft.', false, () => {})
    assert.equal(working(), 1)
    await whenIdle()
    assert.equal(working(), 0)
    const done = await turn.finished
    assert.equal(done.messages.find((each) => each.role === 'agent')!.text, 'The answer was no.')
    assert.deepEqual(done.asks, [])
    // The guard was through the folder as after any turn: the edit before the plan is put back and held.
    assert.equal(await readFile(path.join(root, 'projects/review/draft/document.md'), 'utf8'), 'Draft text.\n')
    assert.deepEqual(done.held.map((held) => held.path), ['projects/review/draft/document.md'])
  } finally {
    attend(true)
    stopAllTurns()
    AGENTS.hermes.command = command
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('Kimi works in a trusted context only, plans in its own mode, and edits once the plan is approved', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-kimi-'))
  const out = `${root}-out`
  const command = AGENTS.kimi.command
  const until = async (found: () => boolean) => {
    for (let waited = 0; !found(); waited += 20) {
      if (waited > 5000) throw new Error('It did not happen.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log'), true))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.kimi.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    doors.forAgent = async () => ({ url: 'http://127.0.0.1:1/mcp', token: 'door' })
    const logged = async () => (await readFile(path.join(out, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
    const session = await startSession(root, 'review', 'kimi')

    // Kimi cannot be held to files, so it is not started where the reader has not trusted the context.
    await assert.rejects(sendMessage(root, 'review', session.id, 'Hello.', false, () => {}), /works only in a context you trust/)

    setTrusted(root, true)
    // It offers its models and how hard it thinks, among the options of the conversation.
    assert.deepEqual(await listModels('kimi'), {
      current: 'kimi/own',
      all: [
        { id: 'kimi/own', name: 'Own', from: '' },
        { id: 'kimi/big', name: 'Big', from: '' }
      ],
      efforts: ['low', 'high', 'max']
    })
    await tuneSession(root, 'review', session.id, 'kimi/big', 'low')

    // Before the plan is approved Kimi is in its plan mode. The plan it ends with is read here, where it is
    // approved, and the agent is told to revise: the reader is not asked twice.
    let now: Session = session
    const planned = await (await sendMessage(root, 'review', session.id, 'PLANASK Make the plan.', false, (next) => (now = next))).finished
    assert.deepEqual(planned.asks, [])
    const plan = planned.messages.filter((each) => each.role === 'agent').at(-1)!.text
    assert.match(plan, /# Plan\nChange the line\./)
    assert.doesNotMatch(plan, /Plan saved to/)
    // Not "revise", which makes the agent send the plan again and again.
    assert.match(plan, /The answer was plan_reject_and_exit\./)

    // Before the plan is approved even an edit goes to the reader. After it, Mate says yes to the edit.
    const first = await sendMessage(root, 'review', session.id, 'EDITASK change.', false, (next) => (now = next))
    await until(() => (now.asks ?? []).length === 1)
    assert.equal(now.asks![0].title, 'Write')
    answerAsk(session.id, 't2', false)
    await first.finished
    const done = await (await sendMessage(root, 'review', session.id, 'EDITASK change.', true, (next) => (now = next))).finished
    assert.deepEqual(done.asks, [])
    assert.match(done.messages.filter((each) => each.role === 'agent').at(-1)!.text, /The answer was yes\./)

    // Its plan mode before, its mode that asks after: Kimi's `auto` runs a shell and the web unasked.
    // The model and the effort are told once, to the agent that stays.
    const log = await logged()
    assert.deepEqual(log.filter((each) => each.mode).map((each) => each.mode), ['plan', 'plan', 'default'])
    assert.deepEqual(log.filter((each) => each.option).map((each) => each.option), [['model', 'kimi/big'], ['thinking', 'low']])
  } finally {
    AGENTS.kimi.command = command
    stopAllTurns()
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('a question from Kimi is shown with its answers, and the one the reader picks is what it hears', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-ask-'))
  const out = `${root}-out`
  const command = AGENTS.kimi.command
  const until = async (found: () => boolean) => {
    for (let waited = 0; !found(); waited += 20) {
      if (waited > 5000) throw new Error('It did not happen.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log'), true))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.kimi.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)
    doors.forAgent = async () => ({ url: 'http://127.0.0.1:1/mcp', token: 'door' })
    const session = await startSession(root, 'review', 'kimi')
    let now: Session = session
    const ask = async (answer: (id: string) => void) => {
      const turn = await sendMessage(root, 'review', session.id, 'QUESTION please.', false, (next) => (now = next))
      await until(() => (now.asks ?? []).length === 1)
      assert.deepEqual(now.asks![0].choices, [{ id: 'q0_opt_0', name: 'red' }, { id: 'q0_opt_1', name: 'blue' }])
      assert.equal(now.asks![0].detail, 'Which color?')
      answer(now.asks![0].id)
      return (await turn.finished).messages.filter((each) => each.role === 'agent').at(-1)!.text
    }
    assert.match(await ask((id) => answerAsk(session.id, id, true, 'q0_opt_1')), /The answer was q0_opt_1\./)
    // Skipped, or an answer that was not on offer: the agent hears no.
    assert.match(await ask((id) => answerAsk(session.id, id, false)), /The answer was q0_skip\./)
    assert.match(await ask((id) => answerAsk(session.id, id, true, 'made-up')), /The answer was q0_skip\./)
  } finally {
    AGENTS.kimi.command = command
    stopAllTurns()
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})

test('said while Kimi works, a message waits for the turn to end, since Kimi cannot be steered', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mate-kimiwait-'))
  const out = `${root}-out`
  const command = AGENTS.kimi.command
  try {
    await mkdir(path.join(root, 'projects/review/draft'), { recursive: true })
    await mkdir(out)
    await writeFile(path.join(root, 'projects/review/draft/document.md'), 'Draft text.\n')
    await writeFile(path.join(out, 'agent.mjs'), AGENT(path.join(out, 'log'), true))
    await chmod(path.join(out, 'agent.mjs'), 0o755)
    AGENTS.kimi.command = path.join(out, 'agent.mjs')
    keepTrustIn(path.join(out, 'trusted.json'))
    setTrusted(root, true)
    const session = await startSession(root, 'review', 'kimi')
    let now: Session = session
    await sendMessage(root, 'review', session.id, 'quick wait', false, (next) => (now = next))
    for (let waited = 0; !now.running || !now.messages.at(-1)?.text; waited += 20) {
      if (waited > 5000) throw new Error('It did not happen.')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    const next = await sendMessage(root, 'review', session.id, 'quick, then this.', false, (changed) => (now = changed))
    assert.deepEqual(next.started.queue.map((each) => each.text), ['quick, then this.'])
    const prompts = (await readFile(path.join(out, 'log'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line)).filter((each) => each.prompt)
    assert.equal(prompts.some((each) => each.prompt.startsWith('/steer')), false)
  } finally {
    AGENTS.kimi.command = command
    // The turn that waited starts when this one is stopped, and the conversation so far makes it wait too.
    for (let again = 0; again < 2; again++) {
      stopAllTurns()
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
    await rm(root, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  }
})
