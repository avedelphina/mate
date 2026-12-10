import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('mate', {
  openContext: () => ipcRenderer.invoke('context:open'),
  shapeContext: () => ipcRenderer.invoke('context:shape'),
  trackContext: () => ipcRenderer.invoke('context:track'),
  countChanges: (): Promise<number> => ipcRenderer.invoke('context:changes'),
  cleanupHint: (): Promise<boolean> => ipcRenderer.invoke('cleanup:hint'),
  cleanUp: (): Promise<string | null> => ipcRenderer.invoke('cleanup:run'),
  commit: (message: string): Promise<number> => ipcRenderer.invoke('context:commit', message),
  newContext: () => ipcRenderer.invoke('context:create'),
  startTour: () => ipcRenderer.invoke('tour:start'),
  onTour: (listener: () => void) => {
    const heard = () => listener()
    ipcRenderer.on('tour:open', heard)
    return () => ipcRenderer.removeListener('tour:open', heard)
  },
  recentContexts: () => ipcRenderer.invoke('context:recent'),
  reopenContext: (dir: string) => ipcRenderer.invoke('context:reopen', dir),
  currentContext: () => ipcRenderer.invoke('context:current'),
  searchContext: (query: string) => ipcRenderer.invoke('context:search', query),
  contextTags: () => ipcRenderer.invoke('context:tags'),
  projectTags: (project: string) => ipcRenderer.invoke('project:tags', project),
  searchMeaning: (query: string, limit?: number) => ipcRenderer.invoke('context:meaning', query, limit),
  judgingHost: (): Promise<string | null> => ipcRenderer.invoke('endpoint:judges'),
  judge: (question: string, leave?: { path: string; start: number; end: number }) => ipcRenderer.invoke('context:judge', question, leave),
  readFile: (path: string) => ipcRenderer.invoke('file:read', path),
  readPage: (path: string, number: number) => ipcRenderer.invoke('page:read', path, number),
  readPicture: (path: string) => ipcRenderer.invoke('picture:read', path),
  revealFile: (path: string) => ipcRenderer.invoke('file:reveal', path),
  menu: (items: unknown, at?: { x: number; y: number }): Promise<string | null> => ipcRenderer.invoke('menu:show', items, at),
  openProject: (project: string, file?: string) => ipcRenderer.invoke('project:open', project, file),
  createProject: (name: string, template?: string) => ipcRenderer.invoke('project:create', name, template),
  readSteeringFile: (scope: 'project' | 'context', project: string | null, name: string): Promise<string> =>
    ipcRenderer.invoke('steeringfile:read', scope, project, name),
  writeSteeringFile: (scope: 'project' | 'context', project: string | null, name: string, base: string, text: string): Promise<boolean> =>
    ipcRenderer.invoke('steeringfile:write', scope, project, name, base, text),
  renameContext: (name: string) => ipcRenderer.invoke('context:rename', name),
  importProject: () => ipcRenderer.invoke('project:import'),
  renameProject: (from: string, name: string) => ipcRenderer.invoke('project:rename', from, name),
  addDropbox: (project: string) => ipcRenderer.invoke('project:dropbox', project),
  moveProject: (from: string, into: string) => ipcRenderer.invoke('project:move', from, into),
  /** The open context was renamed, from this window or another. Returns the function that stops listening. */
  onMoved: (listener: (opened: unknown) => void) => {
    const heard = (_event: unknown, opened: unknown) => listener(opened)
    ipcRenderer.on('context:moved', heard)
    return () => ipcRenderer.removeListener('context:moved', heard)
  },
  readNote: (project: string, file: string) => ipcRenderer.invoke('note:read', project, file),
  writeNote: (project: string, file: string, base: string, text: string) => ipcRenderer.invoke('note:write', project, file, base, text),
  makeFolder: (project: string, where: string) => ipcRenderer.invoke('folder:make', project, where),
  writePane: (project: string, name: string, base: string, text: string, draft?: string) =>
    ipcRenderer.invoke('pane:write', project, name, base, text, draft),
  makePane: (project: string, name: string, draft?: string) => ipcRenderer.invoke('pane:make', project, name, draft),
  renamePane: (project: string, from: string, name: string, draft?: string) => ipcRenderer.invoke('pane:rename', project, from, name, draft),
  deletePane: (project: string, name: string, draft?: string) => ipcRenderer.invoke('pane:delete', project, name, draft),
  lockPane: (project: string, name: string, locked: boolean, draft?: string) => ipcRenderer.invoke('pane:lock', project, name, locked, draft),
  tickPane: (project: string, name: string, base: string, at: number, draft?: string) =>
    ipcRenderer.invoke('pane:tick', project, name, base, at, draft),
  writeSteering: (project: string, name: string, base: string, text: string, draft?: string) =>
    ipcRenderer.invoke('steering:write', project, name, base, text, draft),
  listShelf: () => ipcRenderer.invoke('shelf:list'),
  listContextFiles: (): Promise<string[]> => ipcRenderer.invoke('context:files'),
  takeDown: (project: string, path: string) => ipcRenderer.invoke('shelf:take', project, path),
  pickSources: (near?: string) => ipcRenderer.invoke('source:pick', near),
  // Only a File that the system gave the page has a path, so the page cannot ask for one of its own choosing.
  takeDropped: (files: File[]) => ipcRenderer.invoke('source:drop', files.map((each) => webUtils.getPathForFile(each)).filter(Boolean)),
  noteSource: (project: string, source: string) => ipcRenderer.invoke('source:note', project, source),
  pullSource: (project: string, id: string) => ipcRenderer.invoke('source:pull', project, id),
  copyFolder: (project: string, id: string) => ipcRenderer.invoke('source:copy', project, id),
  /** Where a file dropped on the window lies. The window cannot read it: it can only have it noted. */
  pullIn: (project: string, path: string) => ipcRenderer.invoke('dropbox:pull', project, path),
  publishFolder: (project: string, folder: string) => ipcRenderer.invoke('folder:publish', project, folder),
  publishDraft: (project: string, file: string, name: string) => ipcRenderer.invoke('draft:publish', project, file, name),
  writeDraft: (project: string, file: string, base: string, text: string) => ipcRenderer.invoke('draft:write', project, file, base, text),
  createDraft: (project: string, name: string, folder?: string, template?: string) => ipcRenderer.invoke('draft:create', project, name, folder, template),
  listTemplates: () => ipcRenderer.invoke('context:templates'),
  listProjectTemplates: () => ipcRenderer.invoke('context:projectTemplates'),
  createFile: (project: string, name: string, folder?: string) => ipcRenderer.invoke('file:create', project, name, folder),
  sendToProject: (project: string, file: string, target: string, passage: string, note: string) => ipcRenderer.invoke('project:send', project, file, target, passage, note),
  extractBeside: (project: string, path: string) => ipcRenderer.invoke('source:extractbeside', project, path),
  wordNews: (project: string, file: string) => ipcRenderer.invoke('word:news', project, file),
  wordExport: (project: string, file: string, ids: string[], name: string) => ipcRenderer.invoke('word:export', project, file, ids, name),
  extractSource: (project: string, how: 'path' | 'id', value: string) => ipcRenderer.invoke('source:extract', project, how, value),
  moveFile: (project: string, from: string, to: string) => ipcRenderer.invoke('file:move', project, from, to),
  addComment: (
    project: string,
    file: string,
    anchor: string,
    text: string,
    author: string,
    from?: number,
    suggestion?: string
  ) => ipcRenderer.invoke('comment:add', project, file, anchor, text, author, from, suggestion),
  addReply: (project: string, file: string, id: string, text: string, author: string) =>
    ipcRenderer.invoke('comment:reply', project, file, id, text, author),
  setTags: (project: string, file: string, tags: string[]) => ipcRenderer.invoke('draft:tags', project, file, tags),
  renameFile: (project: string, from: string, name: string) => ipcRenderer.invoke('file:rename', project, from, name),
  referenceList: () => ipcRenderer.invoke('reference:list'),
  addReference: (name: string, about: string) => ipcRenderer.invoke('reference:add', name, about),
  removeReference: (name: string) => ipcRenderer.invoke('reference:remove', name),
  revealReference: (target: string) => ipcRenderer.invoke('reference:reveal', target),
  readTable: (project: string, path: string) => ipcRenderer.invoke('table:read', project, path),
  writeTable: (project: string, path: string, rows: string[][], stamp: string) => ipcRenderer.invoke('table:write', project, path, rows, stamp),
  folderIcons: (project: string) => ipcRenderer.invoke('icons:get', project),
  pinnedFolders: (project: string) => ipcRenderer.invoke('pins:get', project),
  pinFolder: (project: string, folder: string, pinned: boolean) => ipcRenderer.invoke('pins:set', project, folder, pinned),
  setFolderIcon: (project: string, folder: string, icon: string | null) => ipcRenderer.invoke('icons:set', project, folder, icon),
  contextGraph: () => ipcRenderer.invoke('context:graph'),
  contextPaths: () => ipcRenderer.invoke('context:paths'),
  linkedFrom: (path: string) => ipcRenderer.invoke('file:linkedfrom', path),
  contextProps: () => ipcRenderer.invoke('context:props'),
  setField: (project: string, file: string, key: string, value: string | null) => ipcRenderer.invoke('draft:field', project, file, key, value),
  projectRecords: (project: string) => ipcRenderer.invoke('project:records', project),
  newRecord: (project: string, kind: string, title: string, type?: string) => ipcRenderer.invoke('records:new', project, kind, title, type),
  buildDocuments: (project: string, target: string) => ipcRenderer.invoke('records:build', project, target),
  applySuggestion: (project: string, file: string, id: string) =>
    ipcRenderer.invoke('comment:apply', project, file, id),
  editComment: (project: string, file: string, id: string, text: string, reply?: number) =>
    ipcRenderer.invoke('comment:edit', project, file, id, text, reply),
  removeComment: (project: string, file: string, id: string, reply?: number) =>
    ipcRenderer.invoke('comment:remove', project, file, id, reply),
  resolveComment: (project: string, file: string, id: string, resolved: boolean) =>
    ipcRenderer.invoke('comment:resolve', project, file, id, resolved),
  setCommentPrivate: (project: string, file: string, id: string, isPrivate: boolean) =>
    ipcRenderer.invoke('comment:private', project, file, id, isPrivate),
  anchorComment: (project: string, file: string, id: string, anchor: string, from?: number) =>
    ipcRenderer.invoke('comment:anchor', project, file, id, anchor, from),
  listForges: () => ipcRenderer.invoke('forge:list'),
  addForge: (url: string, token: string) => ipcRenderer.invoke('forge:add', url, token),
  removeForge: (url: string) => ipcRenderer.invoke('forge:remove', url),
  reviewing: (project: string) => ipcRenderer.invoke('pulls:reviewing', project),
  listPulls: (project: string) => ipcRenderer.invoke('pulls:list', project),
  takePull: (project: string, number: number) => ipcRenderer.invoke('pulls:take', project, number),
  pullChanges: (project: string, path: string) => ipcRenderer.invoke('pulls:changes', project, path),
  sendReview: (project: string, verdict: string, body: string) => ipcRenderer.invoke('pulls:send', project, verdict, body),
  commitToPull: (project: string, message: string) => ipcRenderer.invoke('pulls:commit', project, message),
  draftCommit: (project: string): Promise<string> => ipcRenderer.invoke('pulls:draft-commit', project),
  mergePull: (project: string) => ipcRenderer.invoke('pulls:merge', project),
  leavePull: (project: string) => ipcRenderer.invoke('pulls:leave', project),
  listAgents: () => ipcRenderer.invoke('agents:list'),
  discoverAgents: () => ipcRenderer.invoke('agents:discover'),
  addAgent: (kind: string, host: string) => ipcRenderer.invoke('agents:add', kind, host),
  removeAgent: (kind: string, host: string) => ipcRenderer.invoke('agents:remove', kind, host),
  bindMcp: (project: string, id: string) => ipcRenderer.invoke('mcp:bind', project, id),
  listSessions: (project: string) => ipcRenderer.invoke('session:list', project),
  listAllSessions: () => ipcRenderer.invoke('session:listAll'),
  startSession: (project: string, agent: string, host?: string, folder?: string, copy?: boolean) =>
    ipcRenderer.invoke('session:start', project, agent, host, folder, copy),
  sendMessage: (project: string, id: string, text: string, approve: boolean, wait?: boolean, attachments?: string[], open?: string) =>
    ipcRenderer.invoke('session:send', project, id, text, approve, wait, attachments, open),
  addPicture: (project: string) => ipcRenderer.invoke('picture:add', project),
  pastePicture: (project: string) => ipcRenderer.invoke('picture:paste', project),
  addFile: (project: string) => ipcRenderer.invoke('file:add', project),
  stopTurn: (id: string) => ipcRenderer.invoke('session:stop', id),
  answerAsk: (id: string, ask: string, allow: boolean, choice?: string, scope?: 'kind' | 'all') => ipcRenderer.invoke('session:answer', id, ask, allow, choice, scope),
  allowNoMore: (project: string, id: string) => ipcRenderer.invoke('session:allow-off', project, id),
  listModels: (agent: 'hermes' | 'kimi' | 'claude') => ipcRenderer.invoke('session:models', agent),
  tuneSession: (project: string, id: string, model: string | null, effort: string | null) =>
    ipcRenderer.invoke('session:tune', project, id, model, effort),
  revertChange: (project: string, id: string, index: number) => ipcRenderer.invoke('session:revert', project, id, index),
  compare: (project: string, id: string, which: 'kept' | 'held', index: number) =>
    ipcRenderer.invoke('session:compare', project, id, which, index),
  pinSession: (project: string, id: string, pinned: boolean) => ipcRenderer.invoke('session:pin', project, id, pinned),
  deleteSession: (project: string, id: string) => ipcRenderer.invoke('session:delete', project, id),
  pruneSessions: () => ipcRenderer.invoke('session:prune'),
  settleShelve: (project: string, id: string, approve: boolean) => ipcRenderer.invoke('session:shelve', project, id, approve),
  settleHeld: (project: string, id: string, index: number, approve: boolean) =>
    ipcRenderer.invoke('session:settle', project, id, index, approve),
  /** Returns the function that stops listening. */
  onSession: (listener: (session: unknown) => void) => {
    const heard = (_event: unknown, session: unknown) => listener(session)
    ipcRenderer.on('session:update', heard)
    return () => ipcRenderer.removeListener('session:update', heard)
  },
  /** How many PDF and Word files of the context are still to be read. Returns the function that stops listening. */
  onReading: (listener: (left: number) => void) => {
    const heard = (_event: unknown, left: number) => listener(left)
    ipcRenderer.on('context:reading', heard)
    return () => ipcRenderer.removeListener('context:reading', heard)
  },
  /** What is new since the version last seen (null when nothing), or with `force`, in this version. */
  isParallel: (): Promise<boolean> => ipcRenderer.invoke('parallel:get'),
  setParallel: (yes: boolean): Promise<boolean> => ipcRenderer.invoke('parallel:set', yes),
  /** Whether agents may run commands in this context: trusted, and let by the reader. */
  isCommands: (): Promise<boolean> => ipcRenderer.invoke('commands:get'),
  setCommands: (yes: boolean): Promise<boolean> => ipcRenderer.invoke('commands:set', yes),
  saveSkill: () => ipcRenderer.invoke('skill:save'),
  whatsNew: (force: boolean) => ipcRenderer.invoke('news:get', force),
  newsSeen: () => ipcRenderer.invoke('news:seen'),
  onNews: (listener: () => void) => {
    const heard = () => listener()
    ipcRenderer.on('news:open', heard)
    return () => ipcRenderer.removeListener('news:open', heard)
  },
  /** How many files are still to be given their meaning. Returns the function that stops listening. */
  onSettings: (listener: () => void) => {
    const heard = () => listener()
    ipcRenderer.on('settings:open', heard)
    return () => ipcRenderer.removeListener('settings:open', heard)
  },
  settings: () => ipcRenderer.invoke('settings:get'),
  /** Where the update of the installed app is. Returns the function that stops listening. */
  onUpdate: (listener: (update: unknown) => void) => {
    const heard = (_event: unknown, update: unknown) => listener(update)
    ipcRenderer.on('update', heard)
    return () => ipcRenderer.removeListener('update', heard)
  },
  update: () => ipcRenderer.invoke('update:get'),
  checkForUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  untrust: (dir: string) => ipcRenderer.invoke('settings:untrust', dir),
  closeToEndpoint: (dir: string) => ipcRenderer.invoke('settings:close', dir),
  revealSettings: () => ipcRenderer.invoke('settings:reveal'),
  setNotifications: (on: boolean): Promise<boolean> => ipcRenderer.invoke('notify:set', on),
  setEditor: (command: string): Promise<string> => ipcRenderer.invoke('editor:set', command),
  openInEditor: (path: string, visible: number): Promise<void> => ipcRenderer.invoke('file:edit', path, visible),
  historyOf: (path: string) => ipcRenderer.invoke('file:history', path),
  compareFile: (path: string, hash: string | null) => ipcRenderer.invoke('file:compare', path, hash),
  onMinding: (listener: (left: number) => void) => {
    const heard = (_event: unknown, left: number) => listener(left)
    ipcRenderer.on('context:minding', heard)
    return () => ipcRenderer.removeListener('context:minding', heard)
  },
  isTrusted: (): Promise<boolean> => ipcRenderer.invoke('trust:get'),
  setTrusted: (yes: boolean): Promise<boolean> => ipcRenderer.invoke('trust:set', yes),
  isPrivate: (): Promise<boolean> => ipcRenderer.invoke('privacy:get'),
  setPrivate: (yes: boolean): Promise<boolean> => ipcRenderer.invoke('privacy:set', yes),
  isOpened: (): Promise<boolean> => ipcRenderer.invoke('privacy:opened'),
  setOpened: (yes: boolean): Promise<boolean> => ipcRenderer.invoke('privacy:open', yes),
  addLink: (project: string, link: string) => ipcRenderer.invoke('source:link', project, link),
  getFirecrawl: () => ipcRenderer.invoke('firecrawl:get'),
  setFirecrawl: (key: string | undefined, base: string) => ipcRenderer.invoke('firecrawl:set', key, base),
  getEndpoint: () => ipcRenderer.invoke('endpoint:get'),
  setEndpoint: (url: string, model: string, key?: string) => ipcRenderer.invoke('endpoint:set', url, model, key),
  runScript: (project: string, line: string) => ipcRenderer.invoke('script:run', project, line),
  stopScript: () => ipcRenderer.invoke('script:stop'),
  checkAssist: () => ipcRenderer.invoke('assist:check'),
  runAssist: (task: 'rewrite' | 'note', passage: string, note: string) =>
    ipcRenderer.invoke('assist:run', task, passage, note)
})
