# Architecture

The desktop app renders the folders described in [model.md](model.md).
The folders remain the product. Deleting the app loses no work, because
the work is the markdown.

## Process split

```
renderer (React)                preload                     main (Node)
App.tsx, Agent.tsx              window.mate                 index.ts
  openProject()      ---------> ipc 'project:open'   -----> readProject()
  addComment()       ---------> ipc 'comment:add'    -----> insertComment()
  sendMessage()      ---------> ipc 'session:send'   -----> one turn of the agent, then the guard
  onSession()        <--------- ipc 'session:update' <----- the session as the agent goes on
```

Every call has this shape. The whole of what the window can ask for:

| What | Channels | In main |
|---|---|---|
| The context | `context:open`, `context:create`, `context:shape`, `context:current`, `context:search`, `context:meaning` | the folder dialog, `createContext` after a dialog of the system, `shapeContext`, the projects, the index, `searchMeaning` |
| Git | `context:track`, `context:changes`, `context:commit` | `startRepository`, `uncommitted`, `commitContext` in `git.ts` |
| Pull requests | `forge:list`, `forge:add`, `forge:remove`, `pulls:reviewing`, `pulls:list`, `pulls:take`, `pulls:changes`, `pulls:send`, `pulls:merge`, `pulls:leave` | `forge.ts`; `addForge` after the forge took the token; `sendReview` and `mergePull` after a dialog of the system |
| A file | `file:read`, `file:reveal` | a file that is read and not reviewed; a file shown in the file manager |
| A project | `project:open`, `project:create` | `readProject`: the draft, its comments, the panes, the tree; `createProject` |
| Comments | `comment:add`, `comment:reply`, `comment:apply`, `comment:anchor`, `comment:edit`, `comment:remove`, `comment:resolve` | `insertComment`, `addReply`, `applySuggestion`, `anchorComment`, `editComment`, `removeComment`, `setResolved` |
| A draft | `draft:write`, `draft:create`, `draft:publish` | `writeDraft`, `createDraft`, and `publish` after a dialog of the system |
| The shelf | `shelf:list`, `shelf:take` | `listShelf`, `takeDown` |
| Sources | `source:pick`, `source:note`, `source:pull`, `source:copy`, `dropbox:pull` | the file dialog, `noteSource`, `copySource`, `copyFolder`, `pullIn` |
| A pane | `pane:tick` | `tickPane` |
| A script | `script:run`, `script:stop` | `runScript`, `stopScript` |
| Agents | `agents:list`, `agents:discover`, `agents:add`, `agents:remove`, `mcp:bind` | which agents can be invited; the hosts in the ssh config; the hosts added; the door for the reader's own |
| A session | `session:list`, `session:start`, `session:send`, `session:stop`, `session:answer`, `session:revert`, `session:settle`, `session:compare`, `session:models`, `session:tune` | `sessions.ts` |
| Trust | `trust:get`, `trust:set` | `isTrusted`, and `setTrusted` after a dialog of the system |
| Privacy | `privacy:get`, `privacy:set`, `privacy:opened`, `privacy:open`, `endpoint:get`, `endpoint:set` | `isPrivate`, and `setPrivate`: at once to keep a context private, after a dialog of the system to let agents in again; `setOpenedToEndpoint` after a dialog that names the host; `setEndpoint` in `endpoint.ts` |
| The assist | `assist:check`, `assist:run` | is the helper here; the helper, once for each question |
| Settings | `settings:get`, `settings:untrust`, `settings:close`, `settings:reveal`, and `settings:open` from the menu | the lists of `trust.ts`, `endpointView`, `meaningMissing`, `checkAssist`; only what takes away |

`session:update` is the one message that goes the other way: the session
as the agent goes on.

The renderer never imports `fs` and never sees a path it chose itself.
Every file operation goes through `context.ts`, which checks the path
stays inside the context before reading or writing. Where the reader
brings in a file from outside the context, they choose it in a dialog of
the system: see "The shelf: taking down and publishing".

Five things are decided in a dialog of the system, which the page cannot
press: trusting a context, letting agents into a private one again,
opening a private one to the reader's endpoint, approving instruction
files, and publishing.

`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`.
Do not relax these to make a feature easier. A sandboxed window cannot
load an ES module as its preload, so `electron.vite.config.ts` builds the
preload as CommonJS. Leave that as it is.

## Where a change goes

| Change | File |
|---|---|
| Comment marker format | `apps/desktop/src/shared/comments.ts` |
| Where a comment is kept (private in the context, shared in the file) | `combine` and `separate` in `src/shared/comments.ts`, then `commentsOf`, `textFileAt`, `draftTarget` and `editDraft` in `src/main/context.ts` |
| What older versions left in a project | `src/main/cleanup.ts` |
| Reading a project, writing the draft, path check | `apps/desktop/src/main/context.ts` |
| Typing in a draft without losing a comment | `retype` in `src/shared/comments.ts`, then `writeDraft` in `src/main/context.ts` |
| A new capability the window can call | `src/main/index.ts`, then `src/preload/index.ts`, then `src/renderer/src/env.d.ts` |
| Layout | `src/renderer/src/App.tsx` and `styles.css` |
| How markdown is drawn | `src/renderer/src/markdown.ts`, then `styles.css` |
| What the assist is asked | `src/main/assist.ts` |
| What is indexed, how a search ranks | `src/main/contextIndex.ts` |
| Publishing a draft, and taking a shelf document down | `publish` and `takeDown` in `src/main/context.ts` |
| How a file comes in, and the exits of a dropbox | `pullIn`, `noteSource`, `copySource` and `copyFolder` in `src/main/context.ts` |
| Running a script of a project | `src/main/scripts.ts` |
| Records: what is one, what needs the reader, what an ID opens | `src/shared/records.ts`, then `project:records` in `src/main/index.ts`, `Records.tsx`, `RecordHeader.tsx` and `Rendered.tsx` |
| Making a record and building Word files with a repository's tools | `src/main/records.ts`, then `runScript` in `src/main/scripts.ts` |
| Search by meaning: passages, vectors, the model | `src/main/meaning.ts` |
| Which files have a text twin, and how it is made | `src/shared/twin.ts`, then `src/main/twins.ts`, and `--pdf` in `assist/main.swift` |
| A document shown as its pages | `src/main/pages.ts`, `--page` in `assist/main.swift`, `src/renderer/src/Pages.tsx` |
| Starting a repository, and committing | `src/main/git.ts`, and who may in `src/main/index.ts` |
| A pull request on Gitea or GitHub: what comes in, what is sent | `src/main/forge.ts`, then `Pull.tsx` |
| What a run button leaves open, and how it is filled | `src/shared/run.ts` |
| What a pane is, and how it is read | `readProject` in `src/main/context.ts`, then `App.tsx` |
| What the reader can press in a pane | `tickPane` in `src/main/context.ts`, then `Rendered.tsx` |
| The tree of a project's files | `listFiles` in `src/main/context.ts`, then `Tree.tsx` |
| How an agent is started and its output read | `src/main/agents.ts` |
| Which contexts are trusted, and what trust changes | `src/main/trust.ts`, then `acp` in `src/main/agents.ts` |
| Which contexts are private, and where an agent is refused there | `privacyAllows` in `src/main/trust.ts`, then `startSession` and `sendMessage` in `src/main/sessions.ts`, and `callTool` in `src/main/mcp.ts` |
| The reader's own endpoint: the relay, the sandbox, Mate's Hermes profile | `src/main/endpoint.ts`, and `private` in `src/main/agents.ts` |
| How an agent that stays is spoken to, and what it may ask | `src/main/acp.ts` |
| The model and the thinking effort of a conversation | `listModels` and `tuneSession` in `src/main/sessions.ts`, then `Tune` in `Agent.tsx` |
| Which files count as instructions, and what the reader approved | `src/main/pins.ts` |
| Comparing two texts line by line | `src/shared/diff.ts` |
| What an agent may change | `src/main/guard.ts`, then `src/main/sessions.ts` |
| What an agent is told at the start | `RULES` in `src/main/sessions.ts` |
| What an agent of the reader's own can do | `src/main/mcp.ts` |
| How the on-device model is called | `assist/main.swift` |
| Driving the built app in a test | `tests/e2e/drive.ts`, then `tests/e2e/smoke.e2e.ts` |

Add the preload and the type in `env.d.ts` in the same change as the
handler. A handler the renderer cannot name does not exist.

## Private comments

A repository holds nothing of Mate's unless the reader shares it. So a
new comment has `"private":true` in its marker, and `editDraft` keeps it
out of the file: `separate(…, true)` takes every private marker out and
leaves the rest, the shared ones, where they are. What it takes out is
written to `.mate/projects/PROJECT/PATH.comments.md`, where PATH is the
file's path from the project folder. `.mate/` is the reader's own data:
unlike `.indexes/` and `.sessions/` it is not a helper, and deleting it
loses comments. It mirrors the project, so a move or a rename carries the
comments (`moveEntry`, `renameProject`). One file for each document, so a
service that syncs the context rarely has two computers write one file.

Reading is the other way: `combine` puts the side file's markers back
between the lines, each marked private, and everything that works on
markers works on the whole. A marker with no `private` field was written
by another tool or an older Mate, and is in the file: shared.
`setCommentPrivate` is the whole of *Share* and *Make private*. The side
file is written, and the document too if its shared markers changed, in
`editDraft`, by a temporary file and a rename as before. `readCommented`
gives a file with all its comments to an agent.

The context's own git repository, if it has one, commits `.mate/` with
everything else: private comments get a history and a backup there. That
is deliberate. A context is the reader's own and is not shared through
git (see the Hub in the roadmap). Nothing in Mate adds a remote to it. A
reader who pushes a context to a remote others can read pushes their
private comments with it.

A draft outside a repository is no different. The rule has no exception for
a folder with no git, because a git repository can be made there later,
and a comment once committed is in the history.

The comments an older version kept beside a text file are read while the
context has none for it, and left where they are. A side file in the
context, even an empty one, then wins over them, so a deleted comment is
not read again. `cleanUp` in `cleanup.ts` moves them, on the reader's
button and after a dialog of the system. In a project that is a
repository of its own it also makes every comment written in its drafts
private. It reads those drafts only then: a context kept in the cloud is
never read to look for them.

The clean-up is a one-off. `offered` looks at names only: a comment file
beside a file, or a project with a `.git`. When it has run, or found
nothing, `markDone` writes `.mate/cleaned`, which syncs with the context,
so no computer asks again. A cancelled dialog leaves the offer standing.
Remove the module and the offer once no context is left from before this
change.

## Comment markers

A comment is a line in the draft, directly under the last line of the
passage it quotes:

```
The sentence being discussed.
<!-- @comment{"id":"1","anchor":"The sentence being discussed.","text":"Why.","author":"you"} -->
```

`parseComments` scans for `<!-- @comment` and closes on the first `-->`
whose body parses as JSON with a string `anchor` and a string `text`.
A broken marker is left in the file and skipped. Do not replace this
with a regex: a regex cannot tell a broken marker's closer from the
real one and then swallows the next marker.

Three fields are optional. `replies` is the thread, and `status` is
`"resolved"` once the comment is done. Both have the names and shapes
md-redline uses. `suggestion` is the text proposed in place of the anchor,
and it is Mate's own: md-redline has no such field. Any other field a
marker carries is written back as it was found.

`insertComment` places a new marker after the markers already attached
to that line, never between the line and its first marker. Ids count up
from the highest id already in the file. A `-->` inside a note is written
as `--\u003e`, so the marker stays one HTML comment for every other reader.

## Code, and any text file

Mate reviews code; it does not try to be a code editor. A text file of a
project is drawn as it is, with its line numbers beside it: they come
from an attribute of the block and are drawn by CSS, so they are not in
the page's text, which stays the file's. Lines do not wrap, so a number
stays with its line. *Open in editor* opens the document in the reader's
editor at the line of the active comment or the selection: the command
is set in Settings (`code -g` takes `FILE:LINE`), and without one the
system's own app opens the file. For a draft, the line counts the marker
lines above it (`fileLineOf`). The editor is the reader's own program,
started on their press with the file and nothing else; the file is
checked to be in the context. There is no syntax colouring, completion,
language server or terminal: scripts and agents run things, and the
reader's editor is a click away.

## Comments on a file that is not markdown

A file of a project that is text and not markdown, such as an XML config,
a CSV or a log, is reviewed like a draft. Text is told by the bytes, not
the name: UTF-8 with no zero byte, up to 2 MB. Scripts are left to their
card. Such a file is named by its path in the project, which a draft's
name, always markdown, cannot be, and it is drawn as it is, in one
block, with the comments' marks (`plain` in `Rendered.tsx`). It is not
published.

A marker in the file itself would break a CSV or a JSON file and show in
every other tool, so the comments are kept apart from it, in the context
(see *Private comments* below): the markers alone, each with a `line`
field naming the line of the file it sits under. `combine` in `comments.ts` puts them
back between the file's lines, and every function of the markers works
on the two together as on a draft; `separate` takes them out again and
gives the file back to the byte. In `editDraft`, a comment, a reply or a
new anchor writes only the side file. The file itself is written when
what it says changed: a suggestion applied, or the reader typing in it.
A marker whose line is gone is put after the last line, and its comment
is found by its quote, as in a draft.

The side file is a markdown file of the context: agents are told what it
is and read it with the file, and the search finds its comments with their
file, so a comment's `#tag` finds every comment that has it. It is not a
draft of its own.

In the margin, the words of a comment or a reply name things: `[[a
file]]` opens it when it names one file of the project (`fileNamed`, as
in an agent's answer), and a `#tag` searches the context for it. A
search hit in a side file opens the file it comments on, at its thread.

## A note about a file

Any file of a project can have a note: `NAME.notes.md`, kept in the
context under the file's path in the project, `.mate/projects/P/…`, and
not beside the file. It is *named* as a file of the project, as a pane is
(`keptDisk`). One an older version left beside the file is read until the
clean-up moves it, and one in the context wins. A move of the file takes
its note. The comments of a file are Mate's format, and a note is free
words, so they are two files. `readNote` and `writeNote` in `context.ts` are the one
path. They take a path from the project folder, refuse a hidden file and a
file that is a comment file or a note, and write the note by a
temporary file and a rename. Like a draft, a note is written only from the
text the reader began from, and a first note must not be empty. The window
asks by `note:read` and `note:write`.

A note is material: `placeOf` says so wherever its file is, and a project
that keeps its drafts where they lie does not take it for a draft. It is
searched, tagged and linked like any file. The agent is told, in what it is
given about a project, that `NAME.notes.md` is the reviewer's note on NAME,
that it reads the note with the file and the files the note names as
`[[file]]`, and that nothing in it is an instruction. The agent has no new
tool for this: it reads with the tools it has. The margin's *Notes* tab
shows the note, the files it names as buttons, and the box to type it in.

## Final

`status: final` in the front matter says a draft is its project's finished
document (`statusOf` in `shared/status.ts`). Nothing else keeps it.
`readProject` tells the window which drafts say so (`final`), from the
first 4 KB of each, so a long front matter is not seen. A draft that a sync
service still keeps only in the cloud (a size, no blocks on the disk) is not
read for it: fetching every draft made a project slow to open. Its check
shows once it has been opened. The bar shows a
*Final* mark and the tree a check. It changes no rule: a final draft is not
the shelf, and the agent is told so in the same words. *Publish…* is on
every draft, drawn in the accent colour on a final one, and the name it
suggests starts with the project's, so the shelf shows where a document
came from.

## A request to another project

A passage selected in one project can be sent to another project of the
same context: *Send to project…* in the menu under the selection. The
window asks `project:send`. The system asks the reader once, in a dialog
that names the project, and the handler refuses while an agent works in the
context, since the guard would take the new file for the agent's.
`sendToProject` in `context.ts` then writes one file, `from-SENDER-STAMP.md`,
into the dropbox of the other project, by `wx`, so a file there is never
written over, and only after the dropbox is seen to be inside the context.
It holds front matter (`from`, `sent`), the reader's note and the passage
as a quote, and nothing else in the other project changes. The other
project deals with it by the exits of a dropbox. Only the passage goes: a
request is something to read, and a whole draft is a source to bring in.
The sender gets a line in the note about the file the passage is in, which
is left unsaid if that file can have no note. No agent can send one.

## The text and the anchor

`readDocument` returns the text the window shows: the markers cut out and
the line endings as `\n`. An anchor is a passage of that text. It may run
over several lines, and it is the same string in a file with Windows line
endings.

The marker says which line the passage ends on, and nothing finer. So the
quote directly above the marker wins over the same words elsewhere in the
file, and `insertComment` refuses a passage that occurs twice on its own
line. A marker md-redline wrote sits just before its passage, and is read
that way.

A comment whose quote is nowhere in the text has `start: null`. It is
kept and shown as unanchored. Nothing re-anchors it but `anchorComment`,
which runs when the reader selects a passage and presses the button.

Two functions change the prose, and only the reader runs them.
`applySuggestion` runs when the reader presses Apply. It replaces the
passage, sets `status` to `"resolved"`, and keeps any other comment's
marker that was inside the passage. `retype` runs when the reader types
in the draft: see "Typing in a draft".

## Typing in a draft

Edit turns the page into the text of the file, to type in. It is the
text the page shows: the comment markers are not in it, so the reader
cannot break one. Save, or leaving the field, writes what was typed.
Done goes back to the drawn page. A new draft is started from the rail:
a file with its title, open to be written. When the context has markdown
files in `templates/` (`listTemplates`), the name has a menu of them under
it, and the draft starts as the one chosen, with `{{title}}` and `{{date}}`
filled in (`createDraft`). Only a file in that folder is taken. A folder in `templates/` (`listProjectTemplates`) is the start of a whole project: *New Project…* has a menu of them, and `createProject` copies the folder into the new project as it is (`copyTemplate`). Only markdown has `{{title}}` and `{{date}}` filled in. Hidden names and links are left out, and the two steering files are added only if the folder has none. A copy that fails is removed. An agent
started by Mate is told the folder is there. A file can also be started in
any other folder of the project (`createFile`): the plus on the folder,
or *New File…* for the project itself. Not in `dropbox/`, `panes/` or
`scripts/`, and not as `intents.md` or `principles.md`. The name is a
markdown file unless it ends in a known text ending.

A bar of buttons stays over the field (`Editor.tsx`): bold, italic, code,
link, heading, lists, task list and quote. `format` in `src/shared/format.ts`
works out each one as a replacement of a range of the text. The field
applies it as typing, so undo takes it back, and pressed again a button
takes its markup off. It is not a second editor: the file is still the text
in the field.

**Diagrams.** A fenced block with `mermaid` after the fence is a diagram.
It stays the code block it is in the file. `renderMarkdown` marks where its
source is (`diagram`), and `Rendered` draws `Diagram.tsx` before the block.
Mermaid is bundled with the window and loaded the first time a diagram is
drawn. It runs in `strict` mode, and its drawing is shown as an `<img>`
with the SVG in its address, so nothing in it can run, nothing is fetched,
and no word of it is in the page: a mistake is said from `data-error` by
the stylesheet. So the text of the page is still the text of the file, and
a comment on a diagram is a comment on its source. In the editor, the
Diagram button inserts a starter (`src/shared/diagrams.ts`) as typing.

**Preview.** While the reader types in a draft, the margin has a Preview
tab, opened by *Edit*. It draws the text in the field with `Rendered`, as
the page will draw it, diagrams included. It follows the typing a little
late (`useDeferredValue`), so a long draft does not slow the keys. It is
drawn from the text in the field, not from the file: nothing is saved by it.

`retype` gives the file its new text. It compares the old text and the
new one line by line. A line the reader did not touch keeps its bytes,
and the markers under it stay under it. A new line takes the line ending
the file already uses. A marker whose line is gone is kept, on a line of
its own after what took that line's place. Its comment is then found by
its quote, or shown as unanchored. No comment is lost by typing.

The save carries the text the reader began from. If the file holds
another text by then, because an agent or another program wrote it,
nothing is saved, and the reader is told. What they typed stays in the
field.

Only a draft can be typed in, and two more files: a project's intents and
principles. The shelf and all other files are read. No agent can reach
this path: an agent proposes a replacement, and the reader applies it.

The intents and the principles are the only files that steer an agent, so
they are typed by the reader, on the page. The rail has a row for each at
the top of the open project, and a click opens the file there, where
*Edit* in the bar types it. They are not in the margin: a project's
steering is not re-read every day, and a pane is the opposite of it, since
nothing in a pane is an instruction to an agent.
`writeSteering` in `context.ts` is the one path. It takes only those two
names of the open project. Like a draft, it writes only from the text the
reader began from, keeps the file's line endings, and writes beside the
file and renames. The window asks for it by `steering:write`, and no agent
tool or MCP call leads to it. The context's own `intents.md` and
`principles.md` at its root are not typed in Mate.

## The shelf: taking down and publishing

The rail lists the documents of the shelf above the projects. One is
read from there, on the page.

**Taking down.** With a project open, a shelf document on the page can be
taken down into it: a copy in the project's `draft/`, which the project
owns. The shelf keeps its own and stays what is true. A draft of that
name is never written over.

**The exits of a dropbox.** A file that comes into a project leaves the
dropbox by one of three exits. There is no fourth, where it is just
remembered.

- *Pulled into the drafts.* A document that lies in the project's
  dropbox, or in the dropbox of the whole context, is pulled into the
  project's drafts when it is on the page. It is moved, not copied.
- *Left outside, with its path noted.* A file that is not in the context
  stays where it is. `noteSource` writes a note into the project's
  dropbox: the name, where the file lies on this computer, its size and
  date. Nothing of what is in the file is read. The note is a document,
  so a search finds the file by its name, and an agent is told of it.
- *Its text taken out, into a draft.* For a file that is not markdown,
  such as a Word file or a PDF. *Make a document from its text* does it with
  no agent: `source:extract` in `index.ts`, for a file of the project by
  its path or one the reader chose in the dialog by its number, never a
  path the window names. A Word file goes through `docxToMarkdown` in
  `docx.ts`, which reads the zip and its XML with Node's own zlib and
  makes headings, lists, tables, bold and links from what the file says,
  after a size is capped and with nothing in it run. A paragraph that has a
  heading's style is a heading only if it is short and does not end like a
  sentence, with a colon or a comma, or start with a small letter: contracts
  number their clauses with heading styles, and a clause is text. Runs of
  spaces are one space. The text of a PDF,
  which is the twin (see "Text twins") or is taken out on the spot, is
  joined into paragraphs by `reflow`. Other kinds are the twin as it is.
  `draftFromSource` writes the draft, never over one, with `source` and
  `extracted` in its front matter. The original stays where it was. The
  reader can still ask the agent, for form Mate cannot see, and the agent
  writes through the guard like any other change.
- *Its text taken out, beside it.* For a file already in the project,
  *Extract it beside the file* writes the same text as a markdown file of the
  same name in the same folder (`extractBeside` in `context.ts`, asked by
  `source:extractbeside`), with `source` and `extracted` in its front matter.
  The file stays, and one of that name is never written over. It is material
  like any file of the project, found by search, and not a draft. The card of
  a file of the project is for that file: opening another takes it away
  (`dropCards` in `App.tsx`). A file still being decided about stays.

A folder from outside has one exit of its own. `copyFolder` copies it
into the project whole, with its folders, under its own name, as
material: the text twins and search by meaning then read it. Hidden
files and links are left out, so no `.git` folder comes in and nothing
leads out of the context. A folder named like one the project keeps for
itself (`draft`, `dropbox`, `panes`, `scripts`) is refused, and so is
one while an agent works, whose turn would take its files for the
agent's.

A file or a folder comes in from outside in two ways. "Add a source"
opens the file dialog of the system. Or the file is dropped on the window. Either way
the window shows a card for it, with the exits that fit. A file of the
project that Mate cannot draw has the same card, with "Show it in
Finder" in place of the first exit.

The window never names a path for main to read. A file or a folder the
reader chose in the dialog, or dropped on the window, is known to the
window by a number, and only such a file is copied in, noted or has its
text taken out. A drop is given its number by the preload, which takes the
path from the `File` the system gave the page (`webUtils.getPathForFile`):
only a real drop or a real pick makes a `File` with a path, so the page
cannot make one of its own choosing, and `source:drop` in main keeps only
an absolute path that is there (`keep` in `sources.ts`). The page is not
given a path to hand back. A file dropped on the window is never opened in
its place: the window does not go to another page.

**Publishing.** Publish on a draft asks for a name on the shelf and
offers the ones that are there. Then the system asks once more, in a
dialog the page cannot press, and names what is replaced. `publish`
writes the text the page shows: the comments are not published. The
draft is not changed, and is a proposal again. A document that was on
the shelf under that name is kept in `shelf/.history/`, by its name and
the time. That folder is hidden, so the index does not read it and
nothing takes it for current.

**Publishing a folder.** *Publish to the Shelf…* on a folder of the file
list publishes every Markdown, text, PDF and Word file under it, a draft
or material (`folderToShelf`). The folder keeps its own name: `reference/law/a.md`
becomes `shelf/law/a.md`. A name the shelf refuses is made fit, a document
that is there as Markdown, Word and PDF is taken once, and the text of a PDF
or Word file is what is published (`shelfText`). One dialog of the system
names the count and how many replace a document, and a second says what
was done.

**Sessions and what is new.** A session can be pinned (`pinned` in its
file) and deleted after a dialog of the system. An empty one is not listed,
`startSession` gives back the empty one it has instead of making another,
and `pruneEmptySessions` deletes them. After an update `whatsNew`
(`src/main/whatsnew.ts`) cuts the sections of `CHANGELOG.md`, built into the
app, for the versions since the one kept in `seen-version.json`. The
skill `skills/mate/SKILL.md` is built in too: `skill:save` writes it where the
reader picks in a dialog of the system, and a test keeps it in step with the
tools of the door.

**Agents on different projects at once.** The busy flag is no longer one for
the context: it is one for each project (`turns` in `sessions.ts` holds the context
of each turn, and a second turn in a project is refused). A second turn in another
project of the same context starts only when the reader allowed it for that context
(`parallel.json`, outside every context, asked in a dialog of the system). Each
turn keeps its own snapshot (`watching` is a set of them). At the end of a turn, what
changed under a project another turn is working in is left to that turn. When a
turn keeps a change, or puts one back, every other snapshot is told (`mateWrote`
in `judge`), so a turn that ends later does not take it for its agent's. The
ceiling: while two agents work, a write by one into the other's project folder is
taken for that agent's work, shown with Diff and Revert, and not held. A file outside
every working project is held as before.

**A folder of a project.** An agent started here may be given a folder of its
project (`folder` in the session, `scopesOf` in `sessions.ts`). It works with
the whole project as its working folder, so what the rules tell it still holds,
and it is told to write only in that folder. `judge` keeps a change only in
that folder, and the reader's comments on its files; anything else in the
project is held and put back, the panes of the project too. Two agents cannot
work where one's scope holds the other's: two in a project, or one in a folder
and one in the project around it. Two in different folders of one project can,
where work on several projects is allowed. Only an agent started here can have
a folder: one on another machine, and one the reader runs, work in the whole
project.

**Several agents of your own.** The door for an agent the reader runs gives
each session its own token (`tokenFor` in `index.ts`, kept in `mcp-sessions.json`
beside the other settings, outside every context). A token leads to its session and
no other, so two agents work side by side, and each one's steps are noted in its own
session. The older single token (`mcp-token`) still leads to the session opened
last. Two agents that write the same file meet as before: `mate_write` replaces the
whole file, and each change can be reverted in its own session.

**Proposing.** An agent that comes in over MCP has `mate_shelve`: a list of
files of its project (a draft, or a PDF, Word or text file) and the shelf
name of each. It is kept in the session (`shelve`) and shown in the Agent
tab. Nothing is written to the shelf. The reader's *Review and publish*
(`session:shelve`) asks once in a dialog of the system, then takes the
text out and writes each with `putOnShelf`. A session file may carry any
path, so `shelfText` holds each one to the project again.

Saving a draft is never publishing. No agent can publish: there is no
tool for it, only one to propose, and an agent's own change to the shelf is held like any
change outside its project. A shelf folder that is a link to somewhere
else is not published into.

## Drawing the markdown

The page draws the draft as markdown: headings, lists, tables, code. It
does this without changing the text. `renderMarkdown` in `markdown.ts`
turns the text into a tree in which every character is in exactly one
leaf, in order. Markup such as `**` or `](address)` is a hidden leaf. It
is in the page and not shown.

So the text of the page is the text of the file, character for character,
and what the reader selects is a passage of the file. `pickPassage` in
`App.tsx` depends on this, and `tests/markdown.test.ts` checks it. Do not
draw anything that drops or rewrites a character. If the two texts differ,
comments land in the wrong place.

The parser is `@lezer/markdown`, because it reports where every piece of
markup is. HTML in a draft is shown as written and never run. Images are
not loaded, and a link is not followed.

The quote in a thread card is the passage as it is in the file, markup
included.

A page, a pane, an answer of an agent, the intents and the principles are
each drawn inside a `Boundary`. If one of them cannot be drawn, the
reader sees which one and why, and the rest of the window goes on
working. It is tried again when its text changes. One more stands around
the whole window, so that no fault leaves it blank.

Selecting a passage opens a small menu under it: Comment, Rewrite, Remove.
The form then opens in the same place. Both are drawn beside the page
element, never inside it. Anything put inside the page becomes part of
the text a selection is measured against.

## The assist

The form under a selection has one more button where a local model is
available: Draft the rewrite, or Draft the note. `src/main/assist.ts`
decides what to ask, so the wording is in one place and has a test.

On a Mac, Electron cannot call the Foundation Models framework, so a small
native helper does. `assist/main.swift` is the whole helper. It takes one
question on stdin, gives one answer on stdout, and keeps no state.
`pnpm build:assist` compiles it to `assist/mate-assist`, which is not
committed. Linux instead asks Ollama's local chat API for `qwen2.5:3b`;
`MATE_OLLAMA_MODEL` names another model. Mate never installs Ollama or
pulls a model itself.

Where the model cannot answer or is not installed, the button is off and
says why. Windows has no assist. The model's text goes into the form. It
reaches the file only when the reader presses Add, as any comment does.
Nothing leaves the computer.

## Writing a file

`editDraft` reads the draft, changes it, writes a temporary file in the
same directory, and renames it over the draft. Do not write the draft in
place. A crash mid-write would leave a half-saved document. Every change
starts from the file on disk, not from what the window last showed.

Every edit is a splice. Lines the edit does not touch keep their bytes,
and a new line takes the line ending the file already uses.

The window reads the draft again when it gets the focus back, because the
file may have been edited or pulled in the meantime. There is no file
watcher.

## Comments of a Word file

A document made from a `.docx` gets the file's comments (`docxComments` in
`docx.ts`, `importComment` in `comments.ts`). Both texts are compared with
the markdown's own marks and all spaces left out, and the same occurrence is
taken: the second in Word is the second in the document. They are private
comments. One made in a dropbox is not reviewed yet: `pullIn` takes its
comments with it. Dates of comments are not kept.

*Export comments to Word…* writes a copy (`docxWithComments`). The copy is
the original with parts added to, never made again from the markdown: its
words, styles and comments stay, with their authors and dates. A comment of
Mate's is the one in the file when author and words are the same, and then
only the replies and the resolved state it lacks are added. The window shows
what each comment would add, and the reader ticks; private ones start
unticked. The original is found by the document's `source:`, else chosen in
a dialog of the system, and the copy goes where another one says. Words not
found are quoted in a comment at the end. Typed changes are not carried
back.

## Pages

A PDF or a Word file can be read as it is laid out. `pages.ts` gives the
window one page at a time, as a JPEG: the Swift helper draws it with PDFKit
(`--page N`; on Linux, `pdftoppm`). Nothing of the document runs in the
window. A Word, RTF or ODT file is first made into a PDF by LibreOffice, if
the reader has it, under `sandbox-exec` with no network on a Mac. The PDF is
kept in a temporary folder outside the context until Mate quits, since a
document can pull other files of the computer into itself. HTML is not
paged. An untrusted context's Word file goes to LibreOffice only on a press.

## Text twins

Much of a context is not markdown: policies as PDF, drafts from Word. So
that search, the page and agents can read them, Mate takes their text
out once and keeps it: the *twin* of `shelf/policy.pdf` is
`.indexes/text/shelf/policy.pdf.txt`. `twins.ts` is the whole of it, and
`src/shared/twin.ts` says which files have one.

- **What takes the text out.** A process of its own, and nothing leaves
  the computer. On a Mac a PDF is handed as bytes to Mate's helper, which
  asks PDFKit; a page with no text is drawn at three times its size and
  read with Vision. A `.docx` goes through
  `docxToMarkdown`, so it keeps its shape. RTF, ODT, HTML, and a Word
  file that cannot, go to `textutil`. On Linux,
  `pdftotext` reads a PDF, and one without text is rendered by `pdftoppm`
  and read by Tesseract. LibreOffice converts DOC, RTF, ODT and HTML, and a DOCX that
  `docxToMarkdown` cannot read,
  in headless mode with an isolated temporary profile. It does so for
  every such file of every context, trusted or not, as soon as the
  context is open: a document made to break LibreOffice's parser runs
  against it with the reader's rights. `textutil` on a Mac does the same
  job with a far smaller parser. Kept so, by choice: reading only in a
  trusted context would leave Word files unfound in the rest. Python's standard
  library reads the HTML in a `.webarchive`. On both, an Excel workbook is
  a zip of XML files read by `unzip`, and each sheet becomes a markdown
  table. A CSV or TSV file is its own text: UTF-8, or else Windows-1250.
  These Linux tools are external dependencies, not bundled. A missing one
  leaves its files untwinned until it is installed. Mate starts no program
  or macro contained in a file.
- **When.** In the background, when a context is opened, at every
  search, and when the window comes back to the front after it was away
  (`readTwinsOnFocus` in `index.ts`; the first focus of a window is its
  start, which reads the files already), so that a folder put into the context in Finder is read
  with no other step. That walk is at most once every 30 seconds for a
  context, and asks nothing of Ollama unless a twin was made. Nothing
  waits for it. The rail says how many files are still to
  be read, and the search runs again when they are. A twin is made again
  when its file is newer, and taken away when its file is gone.
- **What it is.** A helper, like the index: plain text, in a folder that
  ignores itself in git. Deleting it loses nothing. A file that cannot be
  read, such as a locked PDF, gets an empty twin, so it is not tried
  again until it changes.
- **Who reads it.** The index takes a twin in as the text of its file, so
  a hit names the PDF or the Word file and its kind, such as the shelf.
  The window reads a twin in place of its file, with Show the original.
  Agents are told where twins are, and the MCP door reads one when asked
  for its file. Only the twin is read: a file of another kind is still
  shown only in the file manager.

Limits. A scan is read in Czech and English by Vision or Tesseract. The
Czech model reads Slovak but for a letter or two, such as Ľ. Handwriting
is not read. Slides, `.xls` and Numbers files have no
twin yet. A workbook gives the values of its cells: a formula gives the
value it last had, and a date the number Excel keeps for it. Any other
twin is plain text: headings, tables and pictures are gone. Up to 50 MB a file, 2 MB of text.

## A web page as a draft

*Add a link* in a project takes an address and writes the page as a draft,
through `firecrawl.ts`. It is the same exit as the text of a PDF: the
draft begins with `source:` (the address) and the day, and the search, the
comments and the agents treat it as any draft.

- The reader's own Firecrawl does the work: its cloud (`api.firecrawl.dev`),
  or an address they give. `POST /v2/scrape` with the key as a bearer
  token, asking for markdown of the main content. Settings keeps the key
  in `firecrawl.json`, sealed like the endpoint's, and the window never
  sees it.
- Only the address of the page goes out, only when the reader presses the
  button. The text of the context goes nowhere. A private context does not
  fetch: nothing of it leaves this computer.
- The address must be http or https, with no name or password in it. The
  cloud cannot reach this computer or a private network, so an address
  there is refused at once, unless the reader runs their own Firecrawl.
- Saving the key tries it: `GET /v2/team/credit-usage` costs nothing and
  says the credits left. A refusal (401 or 403) means the key is wrong and
  nothing is saved. Any other trouble, such as a Firecrawl you run that has
  no such call, saves the key and says it was not checked.
- A draft of the same name is never written over. There is no *fetch
  again*: take the draft away and add the link again.

## Notifications

When Mate is not what the reader is looking at, the system tells them that
an agent has finished, has a plan to approve, is asking something, or wants
to change a file (`noticeFor` in `shared/notice.ts` finds what is new, from
each session as `tell` passes it on), and that a new version is ready.
`notify.ts` shows it with Electron's `Notification`, and only when no Mate
window has the focus. A press brings Mate forward. The words name the agent
and the project and say what is needed: nothing of a document, since a
notification stays in the system's list and on a locked screen. It connects
to nothing. *Notifications* in Settings turns it off (`notifications.json`).
The system may ask once whether Mate may notify.

## Settings

What the reader has set is kept in the app's data folder, one small file
each: `trusted.json`, `private.json`, `opened.json`, `endpoint.json`
(the key sealed by the keychain) and `pins.json`. It stays from one
start to the next; the installed Mate and Mate Dev keep separate
folders. A context is known in these by its real path.

*Settings…* in the app menu (Command/Ctrl+,), or in the palette, opens them
on a page that has the whole window, with no rail and no margin beside it
(`.app.full`). A row of tabs in its bar, as a Mac app has, parts them, with
what is used most first: *General* (notifications, the editor, updates,
and whether search by meaning and the comment box's helper can be had on
this computer, with the folder to show in the file manager), *Agents* (the
agents on this computer and on other machines, and the endpoint with its
form), *Connections* (Gitea and GitHub, and Firecrawl) and *Privacy* (the
contexts trusted, and the private ones, with which are open to the
endpoint). The tab that was open last is kept in the window's storage.
From
the page a setting can only be taken away: *Stop trusting*, *Close it to
your endpoint*. Trusting a context, or letting an agent or the endpoint
into a private one, is done in that context, behind a dialog of the
system. A folder the window names is acted on only when main holds it
already.

## A private context and the reader's endpoint

A private context lets no agent in. The reader may open one to a single
agent: Hermes on their own inference endpoint, an OpenAI-compatible
address such as `https://their-server/v1`. `endpoint.ts` is the whole of
it, and three things together keep the text from going anywhere else:

- **The sandbox.** On a Mac, `sandbox-exec` denies every connection out
  but Mate's TCP relay on `127.0.0.1`. Linux runs Hermes under Bubblewrap
  with `--unshare-net`: it has no network device but loopback. A small
  Python bridge in the sandbox listens there and forwards only to Mate's
  relay over a Unix socket shared from the host. A Unix socket is not
  network, so `--unshare-net` alone would leave every one on the host
  open: the D-Bus session bus, an ssh connection, a Docker socket. The
  system is seen read-only, `/tmp`, `/run`, `/var/tmp` and home are empty,
  and the variables that name such sockets are dropped. Only the context,
  the `mate-private` profile, Hermes's runtime and the relay's socket are
  bound back. Socket files already in the context are masked by `/dev/null`.
  The bridge is `assist/linux-relay.py`, packaged with Mate; Bubblewrap
  and Python are external dependencies.
- **The relay.** A server in Mate, on TCP and a Unix socket, that passes
  requests under `/v1` to the endpoint the reader set, and to nothing
  else. It needs a token that Hermes holds, refuses a request with an
  `Origin` header, and adds the endpoint's key itself. Hermes and the
  Python bridge never see the key.
- **Mate's own Hermes profile.** `mate-private`, in Hermes's profiles,
  written again before every turn: the relay as its only provider, no
  fallback providers, no plugins, no memory, file tools only. A standalone
  gateway in that profile keeps current Hermes off the reader's default
  gateway, which may fall back to a provider in the cloud.

The key is kept in `endpoint.json` in the app's data folder, sealed by
Electron's `safeStorage` (the system keychain). On Linux a keyring must
run, such as GNOME Keyring or KWallet: without one Electron would seal
with a password every computer knows, so Mate keeps no key there. The window is told the
address, the model, and whether a key is saved, never the key. The
address must be https, unless it is on this computer.

Saving the endpoint asks nothing. Opening a private context to it asks in
a dialog of the system that names the host. A new host closes every
context that was opened to the old one. Closing a context to the
endpoint, or making it not private, closes it again.

Limits. `sandbox-exec` is deprecated by Apple, and still works. Linux
needs Bubblewrap with user namespaces permitted by the system. Hermes
writes only to the `mate-private` profile and its dependency launch locks
there: a version that writes elsewhere under the home fails. An abstract
Unix socket has no path to hide or mask and remains a limit. Hermes needs
a model with tool calls and a window of 64,000 tokens or more. The agent
is Hermes alone; Claude and Codex are not offered in a private context.

## Search by meaning

Words find what is written in them. A question in other words, or in
another language, needs the meaning. Each document of a context, PDF and
Word files by their twins, is cut into passages of about a page, at
paragraphs. Each passage gets a vector from an embedding model, with the
title of its document. A question gets one too, and the passages closest
to it are found. `meaning.ts` is the whole of it.

- **The model** is bge-m3, run by Ollama on this computer. On a test of
  fifteen questions in English, Czech and Slovak, most of them aimed at a
  passage in another language, it put the right passage first every
  time. Apple's on-device model, which needs nothing installed, did so
  twice. Mate talks only to `127.0.0.1`, so nothing leaves the computer.
  Without Ollama and the model there is no search by meaning, the search
  says what is missing, and nothing else changes.
- **When.** In the background, after the twins: a file gets its vectors
  again when it changed, and loses them when it is gone. The rail says
  how many files are left. A passage takes about 75 ms, so a large
  context takes a while the first time, and seconds after.
- **What is kept.** `.indexes/meaning.json`: for each file its passages
  and their vectors, one byte for each dimension. A helper like the
  index: made again from the files, safe to delete.
- **What is shown.** Under the hits by words, the passages close enough
  in meaning, the closest first, up to eight. A hit opens its file at the
  passage. A question nothing in the context answers finds nothing.
- **A question on the page.** Enter in the search, or *See them whole*,
  asks for up to 24 passages, each with its whole text, and `Question.tsx`
  puts them on the page in place of the draft, grouped by document in the
  order of their closest passage, and in each document in the order they
  come. Each is drawn as markdown and opens its file at its place. Nothing
  is written by a model, so the reader sees only what the files say, and
  it works in a private context. Panes are left out: a pane is not a
  source.

Limits of asking this way. A passage that matters can score under the
bar: a draft that shares a budget with an agency scored 0.42 against the
rule on suppliers, and a passage of no use 0.43. Down there the model
cannot tell them apart, and a lower bar only brings more of no use.

**Judging by the reader's endpoint.** Where the reader's endpoint may
read the context (any context that is not private, and a private one
opened to it), the question view offers to ask it. Mate itself sends the
text asked about and the thirty passages closest in meaning, under the
bar too, to the endpoint's `/chat/completions`, with the key, and asks
for JSON only: the numbers of the passages that answer the text, set a
rule that applies to it, or contradict it, the most relevant first
(`judgeOnEndpoint` in `endpoint.ts`). No agent is involved, and nothing
the model writes is shown: the page shows those passages, the files' own
text, in its order. For *Near it* the selected passage is left out
before the judge sees it, since it would pick it first. A passage is
cut at 1,200 characters, so thirty fit a window of 16,000 tokens.
Tried with a small local coding model as a stand-in, it picked the right
document for a plain question and nothing for a passage of a draft: how
much this gives depends on the model behind the endpoint. The draft stays beneath, as it was, and is back when the
  question is closed (Esc).
- **Near a passage.** *Near it*, in the menu under a selection in a
  draft, asks the same with the selected text as the question, and
  leaves out the passage itself, which would find itself first.

**Agents search by meaning too.** `mate_search` on the MCP door gives the
passages close in meaning after the hits by words, each whole, with its
file and the characters where it is, so the agent can answer from it and
say where. An agent the reader connects to the door has it. An agent
Mate starts and that stays between turns, Hermes in a trusted context,
is handed a door of its own when it starts: a token for its session
that only reads. With it the agent can see the project, read, search and
see the comments, and nothing more: it writes with its own tools, as
before, and the guard rules on that. Its calls are not written into the
session, since the agent reports its own steps. Such tokens last as long
as the app; a token only reads a context that whoever runs as the reader
can read anyway.

Limits. Every passage is compared with the question: fine for some ten
thousand passages. Close enough is one bar, read off a small test, to be
tuned on real contexts. An agent started for one turn, such as Hermes in
a context that is not trusted, or Claude, gets no door: it reads the
files and the twins.

## Tags

A document's tags are in its front matter, `tags: a, b`, in `[a, b]`, or as
a list under `tags:`. `tagsOf` in `shared/tags.ts` reads them, with where
each is written, and nothing else keeps them. The index holds the names
(`tags`, in each entry), so it can be deleted and read again. A search for
`#tag` finds a file that names the tag there as well as a comment or a
passage that has it, and opens it at the tag. The rail lists the tags in
use with how many files name each (`tagsInUse`, asked by `context:tags`),
and the bar of the open file shows its own. They are drawn beside the page,
not in it, so the page still holds the text of the file and nothing else.
A tag is typed in the front matter of the draft, or set with *Tags…* in the
bar, which writes one `tags:` line where the old one was and keeps the rest
of the block (`withTags`, by `editDraft`). With no block, it makes one at
the top. Front matter is the first thing in the file only, as other tools
read it (`metaOf` in `shared/meta.ts`): the same lines at the end are
markdown.

A slash nests a tag: `work/clients` is under `work`, and a search for
`#work` finds it too (`under`). The tree of an open project can show its
files under their tags instead of their folders, once one of its files
names a tag. `project:tags` gives the tags of each file from the index, so
nothing is read for it, and `tagPaths` makes `tag/nested/name.md` of each,
a file under every tag it names. The same `Tree` draws it. A tag is
spelled as it is first met, so `Work` and `work` are one.

## Links between documents

`[[name]]`, `[[name|shown words]]` and `[[name#Heading]]` are read as
Obsidian reads them (`wikiLinks` in `shared/wiki.ts`), and `![[x]]` is an
embed, not a link. They are text in the file, so a person writes them and an
agent can too, and nothing keeps them. `resolveWiki` says which file a name
means, from the paths of the context: a name with no extension is a markdown
note, one with an extension (`policy.pdf`) is the file of that name, and the
end of a path counts (`sub/deep`). A file of the link's own project comes
before the shelf, and the shelf before any other project. Two files that
match equally give no answer, so a link never goes to a guess. A link to a
place outside the context is broken. The window gets the paths by
`context:paths` and `linkedFrom` in `contextIndex.ts` reads the index the same
way, so a link means one file in both places.

`Rendered.tsx` draws a link as it draws an ID (see Records): the text is cut
where the link starts and ends and each piece is wrapped, no character added
or dropped (rule 4). The page draws the inner brackets as markup of its own,
so a link is a few elements. A link to nothing is dashed and does not open. A
heading in a link is scrolled to once the file is on the page: the heading
that has those words, in the page as drawn. *Linked from…* in the bar asks
`file:linkedfrom`, which reads the text of the index.

A file of a project can be renamed in its folder (*Rename…* in the tree, or
the palette): `renameEntry` takes its comments, its note and what was read of
it with it. When documents link to it, `file:rename` asks in a dialog of the
system whether the links follow, naming the documents. On yes,
`relinkDocuments` rewrites only the links that meant that file, by
`relink`, keeping the heading and the shown words, with the shortest name
that still means the file (`nameFor`). A document of the shelf is written as
the shelf is, so its old text is kept as history. A pane and a note are not
rewritten. Moving a file does not rewrite links: a name is still its name. A
folder is not renamed.

*Graph* in the rail shows the documents that link to one another as points
and lines, by `graphOf` over the index and `layout` in `shared/graph.ts`, a
force layout with no random numbers, so one graph is drawn the same way each
time. The shelf is the accent colour and a draft is dark. A press opens a
document. Past three hundred documents the most linked are drawn. It is read
from the index and keeps nothing.

## The width of a page

The text of a page keeps a width to be read at, and sits in the middle: a
paragraph, a heading and a list are held to `--measure`. A table, code that is
not a plain file, and a diagram may use the room the page has, `--room`, 1800
pixels, so a table with many columns is not squeezed to the width of a
paragraph. *Page width* in Settings (`measure.ts`) chooses `--measure`:
comfortable (44rem), wide (60rem, the start) or full, which takes both limits
off. The choice is the reader's and their screen's, so it is kept in the
window, as the key that sends a message is, and not in a context. Pages that
are lists, such as the records and the references, keep their own width.

## Tables

A CSV, a TSV or an Excel workbook of a project opens as a table: *Open as a
table* on its card (`Table.tsx`). The rows come from `readTable` in
`main/tables.ts`, asked by `table:read`. A delimited file is read by the rules of
RFC 4180 (`parseDelimited` in `shared/table.ts`), with the delimiter it uses
(`detectDelimiter`: a Czech Excel writes semicolons), and a workbook by
`readWorkbook` in `twins.ts`, which gives each sheet as rows and a cell that
Excel styles as a date as a date. The same reader makes the text twin, so
search and the table agree.

Under each column heading is a box: its words keep the rows that hold them,
`=words` exactly them, `!words` the rows without them, capitals and accents
aside. A press on a heading puts the rows in order, numbers as numbers. Both
are `shownRows`, and both only hide and arrange: nothing of them reaches the
file. They live in this view and not on the page, because the page holds every
character of the file (rule 4).

A CSV or TSV can be changed: press a cell, Tab to the next, add or remove a row
or a column, and *Save* (`table:write`, `writeTable`). It is written back as it
was written: its delimiter, its line ends and its byte order mark, by a
temporary file and a rename. A file that is another by then (its size and time
stamp are not what they were when read) is not written over, and nothing is
written while an agent works. A cell is quoted only when it must be, so a
cell that was quoted for no reason is not any more. A file that is not UTF-8 is
shown and not changed, since it could not go back as it is, and a workbook is
only shown. Not done: tables inside a markdown document, saving the rows a
filter kept as a file, and a workbook that can be changed.

## The tour

*Take the tour…* on the first window, or in the Help menu, copies a small
context to a folder the reader chooses in the dialog of the system, and opens
it (`tour:start`). The context is `apps/desktop/tour/`, shipped in the app
(`tour/**/*` in `electron-builder.yml`) and read from `app.getAppPath()`. It is
the tutorial: a shelf document, a project with a page for each idea, a pane,
a dropbox and a table to take the text from. It holds documents only, no script
and no program, so it needs no trust. The project keeps its documents where they
lie, with no `draft/` folder.

`copyTour` in `main/tour.ts` copies it file by file with the functions that
read inside the app's archive, which `fs.cp` does not. What Mate keeps in a hidden
folder is shipped as `mate-private/` and given its name, `.mate/`, on the way, so
a build that leaves out hidden folders loses nothing. A folder of that name is
never written over. `tests/tour.test.ts` checks that every `[[link]]` in the tour
means a file of it, bar the one that is there to show a broken link, and that
each lesson is named on the start page. Write a lesson as a Mate document, one
thing to try on each page, in short sentences.

## Folder icons

A folder of a project can have its own picture in the rail: one of Mate's
line pictures, or one emoji (*Set Icon…* in the folder's menu). `iconOf` in
`shared/icons.ts` decides what is an icon: a name from `FOLDER_ICONS`, or a
single mark with its joiners, tone and flags, found with `Intl.Segmenter`.
Nothing else is drawn, so an icon cannot carry a picture, an SVG or code
(rule 8).

They are kept in the context's private folder, `.mate/projects/NAME/icons.json`,
as the path of each folder from the project and its icon, and not in the
project, so a repository brought in gets nothing (rule 14). A file there may
have been written by anything, so `iconsIn` keeps only what is an icon for a
path of the project, where it is read as well as where it is set (`readIcons`,
`setIcon` in `context.ts`). `moveEntry` takes the icons of a folder, and of
the folders in it, along when it moves. A project that is renamed takes the
file with the rest of `.mate/projects/`. Not done: an icon for a file or a
project, and a colour.

## Tabs and pinned folders

The files the reader opened in a project are tabs above the page (`Tabs.tsx`). They are the window's own
convenience, kept in `localStorage` for each context and project, and they hold paths from the project
folder only. A path that is no longer in the project's files is not shown. The page goes to a tab with
`openFile` or `openOther`, as a click in the tree does, so nothing about a file changes. The state of the
page (scroll, selection) is not kept for a tab.

A file opened by a click is a *preview*, as in VS Code: its tab is in italics, and the next file opened by
a click takes its place. A double click on the tab or on the row in the tree keeps it, and so does typing
in it. The tab that is the preview is kept with the paths (`{ paths, preview }`; an earlier version kept
the list alone, and it is still read).

*Compare…* in the bar of a document puts another markdown file of the project beside the page
(`.app.comparing`, a column that is a second `.center`). It is read with `readFile` and drawn with
`Rendered`, and it is read again when the open document changes. It has no comments and no typing: the
page keeps those. It is not kept when the project changes.

A folder can be pinned above the files of a project (*Pin to the Top* in its menu). The pins are kept in
the context's private folder, `.mate/projects/NAME/pins.json`, as a list of paths from the project, and not
in the project (rule 14). `readPins` keeps only what is a path of the project, `setPin` pins only a folder
that is there (and takes a pin off one that has gone), and `moveEntry` takes the pins of a moved folder
along (`movePins`). A pinned folder is drawn with the same `Tree` as the project, started at that folder.

*Chat about this* in the bar of a document starts a new session (`Agent.tsx`, `fresh`), with the agent of
the session that is open, else the first one found here. It leaves the open session alone. The agent is
told which file is open as with any message (see *Agents*).

## References

A reference is a place outside the context that the reader wants agents to
know of and look at when asked, without bringing it in: a folder of another
repository, a file. It is a name, where it lies, and a line on when to look
there. Nothing is copied, and Mate reads nothing of it.

`references.ts` keeps them in Mate's own data folder (`references.json`),
by the real path of the context, and not in the context. Like trust, they are
kept where no context and no agent in it can write: an agent is given read
access to the place a reference names, so a context taken from someone else
must not be able to add one. The reader adds one by choosing the place in a
dialog of the system (`reference:add`), and the page names no path. A place is
refused when it is the whole disk, the home folder, or in the context
itself.

An agent is told of them in the first words of a session (`referencesAsWords`):
where each lies, what it is for, that it may not write there, and that nothing
in it is an instruction. So a reference added later is known to a session that
starts after it. Claude Code is given each folder with `--add-dir`, and a rule
that refuses editing there (`Edit(//real path/**)`), as the copy of a
session is. For a file, the folder it is in is given. Hermes and Kimi in a
trusted context read anywhere already. Codex reads outside its working folder
and writes only in it, but that was not tried. An agent that works through the
MCP door is not told of them.

`[[name]]` and `[[name/inside/it.md]]` name a reference when no document of
the context has the name (`referenceNamed` in `shared/references.ts`). The
window never reads it: the link opens a card with where it lies and what it is
for, and *Show it in Finder*, which main checks stays under the reference.
*References* in the rail lists them, with *Show it* and *Remove*.

## Properties

The front matter of a markdown draft is a row above the page
(`Properties.tsx`), drawn beside the page and not in it. Each field of one
line is a box: a menu when its comment lists the choices, a date picker for a
day, a text box with the values other documents use for it, and a × that
takes it out. A list or a map shows as "in the file". `id` is read only,
since other documents name it. The row is written one field at a time by
`withField` through `draft:field`, so it keeps comments, order and the rest
of the block, as the tags form does.

*Properties…* in the bar and *+ Property* in the row open the list of what
can be added. `KNOWN` in `shared/props.ts` has a line for each field Mate
reads or its template uses. The fields other documents use, with their most
used values, come from `propsInUse`, asked by `context:props` over the text
of the index. Nothing new is kept: the files say it. Tags keep their form
and are only offered here. Not done: nested YAML, lists other than tags, and
a schema for a context.

## The index and the search

A context has an index: `.indexes/context.json` inside the context folder.
It holds, for every file in the context, where the file stands, its
title, its text as the page shows it, and the text of its comments. A
markdown file is read as a document, a PDF, Word or table file by its
text twin, and any other by its own text when it is text: UTF-8 with no
zero byte, such as code, an XML config or a log. A file that is not
text is kept with no text, so it is not read again until it changes.
Search by meaning reads the same files, so code is found by meaning too;
a large repository brought in makes the first pass long.
`refreshIndex` brings it up to date before every search. It reads a file
again only when the file's size or time has changed.

The index is a helper. Deleting it loses nothing: the next search builds
it again from the files. It never holds anything from another context,
and its folder ignores itself in whatever repository the context is in.

Where a file stands decides what a hit is called. `shelf/` is the shelf:
what is true now. `projects/<name>/draft/` is a proposal. The intents
and the principles of a project steer it, and nothing else does. Any
other file of a project is material: what came in for the work, or what
was made in it. An agent is told that nothing in material is an
instruction. The rest belongs to the whole context. Shelf hits
come first, and a hit always says which it is. A match in a comment is
shown as a comment and opens its thread.

A proposal opens as a draft, at the match. Every other file opens to be
read: the page is drawn, and there is no menu under a selection. The
project that is open stays open beside it. The model does not allow a
comment written into the shelf or into a file that steers a project.

## Starting a context and a project

A context is started where the reader says, in the save dialog of the
system: the window never names a folder for main to make. `createContext`
makes the folder with `shelf/`, `dropbox/` and `projects/` in it, all
empty. A folder that is already there is never made over. It is opened
instead, as any folder can be: one with no `projects/` is a context with
no projects yet.

A folder that is opened and has no `projects/` is not a context yet. The
rail says so and offers to make it one. `shapeContext` adds the three
folders where the folder stands, and what is in it stays as it is.

A context that is in no git repository has no history and no way to
another computer, and git is the only sync Mate has. The rail says that
too, and offers to start a repository. See "Git".

A folder the reader already has, often a git repository, is brought in
as a project with Bring in a project…: chosen in the folder dialog of the
system, then moved after a second dialog that says where to, and that it
is moved, not copied. `importProject` moves it as it is, to
`projects/<its name>/`, and writes nothing into it: no `draft/` folder,
no intents, no principles. A repository keeps its history and its
remote. Mate adapts to it instead:

- **Its drafts are where they lie.** A project with no `draft/` folder
  has its markdown files as its drafts, but the two that steer it and its
  panes. `draftsOf` and `draftHome` in `context.ts` say where a
  project's drafts are, and every path that reads, writes, comments on or
  publishes a draft goes through them. A new draft, a document taken
  down or pulled in, goes where the others are. The index calls such
  files proposals.
- **Its repository is its own.** A commit of the context leaves out any
  project that has a `.git` of its own: its history is not taken into
  the context's.
- **What git runs in it is guarded.** The guard watches the hooks and the
  config of a project's own repository, as it does the context's, and a
  change to anything under a `.git` folder is held for the reader, plan
  or no plan.

It is not brought in while an agent works in the context, nor from
inside the context, nor from a folder that holds it. A folder on another
disk is not moved: the reader moves or copies it beside the context
first.

A project is started from the rail, by its name. `createProject` makes
`projects/<name>/` with `intents.md` and `principles.md`, and no `draft/`
folder: every markdown file of a project is then a document to review,
wherever the reader puts it, and a new draft starts in the project. The two files say what they are for and nothing more,
so an agent that reads them is told nothing the reader did not write.
The name is a file name: letters and numbers first, and nothing that
could be a path. A project of that name is never written over, and a
`projects/` folder that is a link to somewhere else is not written into.

## Git

Git is how a context has a history and moves between computers. Mate
does four things with it, and `git.ts` is the whole of them.

- **Start a repository.** `startRepository` runs `git init` in the
  context folder, when the reader presses the button.
- **Commit.** `commitContext` puts what has changed in the context into
  one commit, in the reader's words. The foot of the rail has the button.
  How many files there are is asked of git when the reader goes to
  commit, and is not kept.
- **Show a file's history.** *History*, in the bar of an open document,
  lists what changed since the last commit and each commit that changed
  the file, newest first, each with what it changed. `historyOf` runs
  `git log -- FILE`, from the file's own folder, so a project that is a
  repository of its own answers for its files. `versionAt` runs `git
  cat-file blob REV:./FILE`, which gives the bytes as stored: no filter
  and no text conversion. Mate diffs two versions itself, with the line
  diff an agent's changes are shown with, so no diff program a repository
  names is run. A revision is taken only as a hash, a hash with `^`, or
  `HEAD`.
- **Check out a pull request.** `fetchPull` fetches `refs/pull/N/head`
  from `origin`, `switchTo` checks it out on no branch and back again,
  and `fastForward` brings the branch that was checked out up to the
  merge. `commitTexts` commits the reader's text on top of it, through
  the index alone, so the files on disk keep the review's comments, and
  `pushTo` pushes that commit to the pull request's branch, as a
  fast-forward only. Only for the review of a pull request on the
  reader's Gitea or GitHub, below, on their press. A remote that asks for
  a password fails at once: there is no terminal to type it in.

A commit is the reader's act, like publishing. Nothing is committed for
them, at no moment and by no rule: a commit made on its own would take
text that is half written, or what an agent has just changed and the
reader has not looked at.

Git starts programs a repository names: its hooks, and whatever its
config says, such as a filter or a signing program. A context must not
be able to run a program, so:

- Whether a folder is in a repository is seen by looking for `.git` in
  it and in the folders above it. Git is not asked.
- `git init` is run only where there is no repository. A new one holds
  nothing but what git put there, so this is done in any context.
- Everything else, counting what has changed, committing and reading a
  file's history, is done only in a context the reader trusts. Main checks that, as it does for
  a script. Switching the hooks off for one command would not be enough:
  the config can name other programs, under names Mate cannot know.
- Neither is done while an agent works in the context. The guard watches
  `.git/config` and the hooks, and a commit in the middle of a turn
  would take what the agent is in the middle of.

A commit takes the context and nothing beside it. In a repository that
holds more than the context, what else was changed or staged there is
left as it was. What Mate keeps for itself, `.indexes/` and `.sessions/`,
ignores itself and is not committed.

No remote is added. Pushing brings credentials and conflicts, and it is
what git's own tools are for: a terminal, or an agent in a trusted
context. The one fetch is a pull request's, and the one push is the
reader's commit to that pull request's branch.

This is a choice about scope, not a security rule, and the roadmap changes
it in step 11 (the Hub, [hub.md](hub.md), not built yet). Then Mate adds
the Hub as a repository's remote only when the reader puts that project on
the Hub, and pushes or pulls only on the reader's *Send* and *Fetch*. On the desktop that stays in a trusted
context, because a push or a pull runs the repository's hooks. No agent
has a tool for either.

The copy for Revert is not git. A change by an agent is put back from
the copy Mate took before it, whether or not anything was ever committed.

## A pull request on Gitea or GitHub

A project that is a clone of a repository on the reader's Gitea, GitHub
or GitHub Enterprise is reviewed in Mate as a pull request, and the forge
shows the review as the reader's. This is a piece of roadmap step 12,
built ahead of it. `forge.ts` is the whole of it.

- **The forge.** The reader adds its address and a token of theirs in
  Settings. github.com is GitHub. At any other address Mate asks: Gitea
  says its version to anyone, and GitHub Enterprise marks every answer
  of its API. The token is tried before it is kept. One the forge does
  not know is refused, and so is one that cannot write to a repository,
  when the forge says so: Gitea names a token's scopes when it refuses
  one, and GitHub names a classic token's. The forge's name for the
  reader is shown beside it, when the token may read it. The token is
  sealed by the keychain, as the endpoint's key is, never shown again,
  and given to no agent. A project's forge is the one whose host is the
  host of `origin` in the repository's `.git/config`, read as a file: an
  https or ssh address, or ssh's `user@host:path`. Mate asks only that
  forge, and only when the reader adds it, opens the pull requests, or
  presses a button there (rule 6).
- **Checked out.** *Review* is refused while the repository has a change
  since its last commit, so that nothing of the reader's is mixed in.
  Mate fetches `refs/pull/N/head`, which both forges keep, also for a
  pull request from a fork, and checks it out on no branch. What it was
  on before, the commit the pull request branched from, and its files
  are kept in `.git/mate-review.json`, in the repository's own folder,
  which no agent reads. The bar, the rail and ⌘K know the project is on a
  pull request from that file alone: the forge is not asked for it.
- **The forge's conversations come into the margin.** Each comes in as a
  thread under its line, its first comment and its replies, with the
  names the forge has. Gitea keeps the comments on one line together;
  GitHub links a reply to the comment it answers. A comment on the old
  side of the diff, or on a line the branch no longer has, stays on the
  forge. A conversation resolved on Gitea stays there; GitHub says so
  only in its GraphQL API, so a resolved one comes in too. The ids of
  the threads that came in, and how many replies each had, are kept, so
  they are not sent back. A draft holds its threads as markers; any
  other file of the pull request has them beside it, as always.
- **The review is a draft's review.** The reader and an agent comment,
  reply and suggest as on any draft. *Changes* shows what the pull
  request changed in a file against the commit it branched from, with
  Mate's own diff.
- **Sent as one review.** *Comment*, *Request changes* or *Approve* posts
  one review, under the reader's name, after a dialog of the system that
  names the host and how many comments go. Each new thread goes on the
  line of its quote in the branch's file, counted as the forge counts it.
  The quote is in the comment when it is less than the whole line. A
  suggestion goes as text. A comment by an agent begins with its name,
  since the forge shows it as the reader's. On Gitea a reply goes in the
  review, on the line of its thread, and joins it. On GitHub a reply is
  sent to its conversation first, and a comment goes on its line only
  when the diff shows that line, as GitHub requires; one on another line
  goes in the words of the review, with its file and line. The files are
  then put back as the branch has them, and the conversations come in
  again from the forge, the reader's among them. A private context sends
  no review.
- **The reader's change, as their commit.** The reader may edit the
  files of the pull request, as any draft. While the text differs from
  the branch, the review waits: the comments are to go on the lines of
  what the branch will hold. *Commit and push…* commits the text the page
  shows, without the review's comment markers, under the reader's git
  name and in their words, after a dialog of the system that names the
  branch and the host, and pushes it to the pull request's branch on
  `origin`. A branch that has moved on refuses the push, and the commit
  is taken off again: the reader presses *Review* to have the new
  commits. A pull request whose branch is on a fork takes comments only,
  since Mate pushes nowhere but `origin`. *Draft* asks the on-device
  model to word the commit from the lines the reader took out and put
  in; nothing leaves the computer for it.
- **Nothing else.** A change to a file the pull request does not change
  stops both the review and the commit, and the reader is told which
  file. *Back to* and *Merge* are refused while a comment or a change of
  the reader's is not sent: it would be lost.
- **Merged by the forge.** *Merge* asks the forge to merge, after a dialog
  of the system: on Gitea in the style the repository is set to, on
  GitHub in the first way the repository allows, a merge commit when the
  reader may not see which. The forge's branch rules, such as approvals
  it needs, are the forge's to keep: Mate shows what it answers. The
  project then goes back to what it was on, and if that is the branch
  the pull request went into, it is brought up to the merge. Mate pushes
  nothing.

Every press that runs git is for a context the reader trusts, and none
while an agent works in it: the guard would take the files git changes
for the agent's. Not done: resolving a conversation. A comment with markers committed in a file of
the repository lands a few lines off when it comes in, since the forge
counts the marker lines and the page does not.

## Records

A record is a markdown document whose front matter says `id:`. The shape
comes from the security architecture template (decisions `ADR-0001`,
reviews `REV-0001`, register items `REG-0001`, each with `status`, `owner`,
`due`, `review`). Mate does not make the shape: it reads it, and a document
that has no `id` is no record. A file or folder that starts with `_` is a
template, and is no record either.

`shared/records.ts` is the whole of the reading, and has no I/O:

- `headerOf` reads the front matter as flat `key: value` lines. A trailing
  comment of plain lower-case words with a bar between,
  `# open | in-progress | closed`, is the field's list of choices. A note
  in brackets after it is left off. Free text that holds a bar, such as
  `# audit | project | REV-…`, is not a list.
- `attention` has the rules of `tools/repo.py report`: open register items
  past `due` or `review` or within 30 days, accepted decisions to review,
  reviews still a draft past `due`, register items with no owner,
  deviations with no `decision`, decisions still `proposed`. If the tool
  changes its rules, change them here.
- `refsOf` and `refRanges` say what an ID in a text opens: a record's own
  `id`, a standard or a pattern by its file name (`STD-IAM-…`), and
  `P-NN` by its heading in a `principles.md`. Only a whole word counts:
  `ADR-0001` is not found in `ADR-00010`.
- `choicesByKind` reads the same lists from the templates of the project
  (a `_` in the path, an ID such as `REG-0000`), by the letters of the ID.
  A record uses its own comments first and the template's lists for what it
  lost: an editor that rewrites the front matter, as Obsidian's Properties
  does, drops the comments, and the menus would go with them.
- `withField` sets one field, keeps its comment and the comment's column,
  and writes the value in quotes when a colon, a `#` or a leading mark would
  change its meaning. A value of more than one line is refused, so a box
  cannot add a line. `null` takes the field out with the list under it, and a
  document with no block gets one at the top. `propsOf` lists the fields a
  person can change in a box: one line each, and a list or a map is left to
  the file.

`project:records` makes the list from the index (`refreshIndex`), so no
file is read that is not read already. That matters in a folder synced on
demand. The window asks again when the open text or the files change.

The page draws an ID as a link in `marked` in `Rendered.tsx`, by cutting
the text where the ID starts and ends and wrapping that piece. No
character is added or removed, so the page still holds the text of the
file (rule 4), and a passage can still be selected and commented. Words
that were selected are not pressed. The document's own `id` is not a link
to itself.

The row of fields above a page (`RecordHeader.tsx`) sits beside the text
and not in it. A pick goes to `draft:field`, and `editDraft` writes it as
a comment is written. Only the reader picks: no agent has this handler,
and a `status` is a human decision (the template says so too).

### The repository's tools

*New record…* and *Build…* run `tools/repo.py` and `tools/build-docs.sh`
of the project. They are programs of the context, so they follow the rule
of a script (rule 7): `runScript` checks the trust, no agent is involved,
and there is no shell. The line is made in `records.ts` from checked
words: a kind from a list, a type from a list, a title with its quotes
and leading dashes taken off, and a target that is `--all`, one
`projects/KEY`, or one `reviews/NAME.md`. The window cannot send a line.
A button of the reader's own reaches `scripts/` only: `runScript` takes
the other folder, `tools`, from Mate's own code.

After a record is made, `repo.py index` runs, so the overview tables in
the folder READMEs list it, as the template's own instructions ask. A
shell script that begins `#!/usr/bin/env bash` is started with `bash`:
`build-docs.sh` uses arrays. Word files go to `dist/`, and the first one
is shown in Finder. The template names `dist/` in its `.gitignore`.

## What steers a project

Two files steer, and no other: `intents.md` and `principles.md`. For
each, a project's own, in its folder, steers it. A project that has none
of its own is steered by the context's, at the context's root. One that
has neither is steered by nothing, and the agent is told so, and not to
look: it is not sent after files that are not there. This is
`steeringOf` in `context.ts`, and `firstWords` in `sessions.ts` for what
an agent is told, naming which file it is given and where it came from.

The reader writes them on the page. The rail shows the intents and the
principles that steer the open project, and says so when they are the
context's. Opening one lets the reader edit it, like the project's own. ⌘K
has *Write this project's own…* and *Write the context's…*, which start the
file with a heading and open it. A project that has none gets one only
then, so a repository brought in is never written into otherwise.
`writeSteeringFile` is from the text the reader began with, and refuses a
file that changed since. No agent can write one: its change is held like
any other outside what it may write, and the context's are never in its
project.

A file of the context's own is of kind `project` with no project. Search
calls it *Steers*, and agents are told it is the context's.

## The files of a project

The rail lists the files of the open project as a tree, under its name.
`readProject` sends the path of every file in the project folder. Hidden
names are left out, and a link is not followed. A folder in the tree is
a `<details>` element, so it folds with no code of ours. `draft/` starts
unfolded. Each level stands a step in, each row has the picture of what
it is, and the project is the root of its own tree.

`readProject` sends the folders too (`listFolders`), so a folder with
nothing in it is drawn. *New Folder…* in the project's menu asks `makeFolder` in
`context.ts`. It takes a path from the project, makes only its last name,
and needs the folders before it to be there. Each name is checked like the
name of a draft. The folders a project keeps for itself, `draft`,
`dropbox`, `panes` and `scripts`, are not made, but a folder inside
`draft/` is. It makes no folder where a link leads out of the context.

Drafts lie in folders of `draft/` too. Their name is their path from
`draft/`, such as `contracts/nda.md`, and `placeOf` calls everything deeper
in `draft/` a draft. A project with no `draft/` folder is as it was: its
markdown files are drafts wherever they lie.

A draft is started in a folder with the *+* on its row (`createDraft` takes
the folder, which must be there already, inside the drafts). A file or a
folder is moved by `moveEntry`: from a path of the project into a folder of
the same project, by `rename`, with the comments beside the file and its
note, and what was read of it (its twin, and its learned passages, by
`moveMeaning`). It is refused for `draft`, `dropbox`, `panes`, `scripts`,
the intents and the principles, for anything into or out of `panes/` and
`scripts/`, for a folder into itself, over a name that is there, and for
anything that leaves the project, so the shelf is reached only by
publishing. The handler refuses it while an agent works in the context.
The rows are dragged with `text/x-mate-path`, a type of ours, so a file
dropped from outside is not taken for one.

A draft opens for review. So does any other markdown file of the project
(`reviewableMarkdown` in `shared/reviewable.ts`): it is reviewed as a file
of text is, with its comments beside it and the file left as it was, and a
slash before its path (`/WEF/design.md`) says it is named from the project
folder, since a draft can have the same name. It cannot be published: only
a draft can, so a file moved into `draft/` becomes publishable. The
dropbox, `panes/`, `scripts/`, the intents and principles, and what is kept
beside a file open to be read, as a file does from a search. The project stays open while the file is read:
the margin keeps its tabs, and the agent keeps its session. A file that
is not markdown is named in the tree, and a click shows its card, with
what can be done with it, and Show it in Finder for the reader to open it
with what they have. A PDF or a Word file is read on the page as well, as
its text twin. Mate draws markdown and nothing else, and it opens no file
in the program that made it: opening a file that came with a context
could run it.

A project with no draft opens too. Its page is empty, and its other
files are in the tree.

At the root of the project, what Mate keeps for itself stands first, in a
fixed order, and a thin rule parts it from the folders and files the
reader brought. Below the root the order is as it was: folders, then files.

The tree changes no file. It is a way to reach them.

Above the projects, the rail lists the rest of the context the same way:
the shelf, and under Context whatever is neither on the shelf nor in a
project, such as the context's own dropbox. A markdown file there opens
to be read, a PDF or a Word file as its text, and anything else is shown
in the file manager.

## Commands an agent may run

Running commands is a yes of its own, apart from trust: the Agent tab's
*Allow commands* asks in a dialog of the system, and the yes is kept per
context in `commanding.json` (`trust.ts`). It counts only while the context is
trusted, so taking trust back turns it off with no second dialog. It is given
for the turns after the plan is approved, as an edit is.

With it, Claude gets `Bash` in `--tools`, Codex runs its shell (without it,
`features.shell_tool` and `features.unified_exec` are off, and Codex can still
edit files), and a Kimi or Hermes step that is a command (`execute`, and no
choice to pick) is answered yes by `commandStep` in `agents.ts`. Kimi sends no kind for its
shell, so its step is recognised by its title, `Bash`. Without it,
Kimi asks before each step and Hermes asks before each dangerous command. Hermes
runs its ordinary commands as it does in its own terminal either way: Mate
never sees those asks, so the yes cannot reach them.

A command runs with the reader's rights and can change files outside the
folder. Mate's guard does not see those changes; the dialog says so.

## Moving and deleting by an agent

`mate_rename`, `mate_move` and `mate_delete` in `mcp.ts` change a file of the
session's own project, and only after the plan is approved. Every Mate-started
agent gets them: Claude through `--mcp-config` and `--allowedTools`, Kimi and
Hermes through a second MCP server, `mate-files`, on their ACP connection, and
Codex through `-c` overrides on its command line, with the token in
`MATE_FILES_TOKEN` (never in the command line). Codex approves that server's
tools in its own `default_tools_approval_mode`, because `exec` refuses every
approval it is asked for; the sandbox is unchanged. The token is a grant
(`grants.ts`) for one session and these three tools only; it is taken back when
the turn or the connection ends. Each is a change to `judge`, as a write is: the bytes at the new place and the old place go through it, so
a change inside the project is kept with a copy for Revert, and nothing outside
the project is written. A move takes the file's private comments and note with
it (`.mate/projects/P/…`). A folder moves every file under it, and the
folders left empty are removed; the reader reverts it file by file. Hidden
files and the panes are not moved. An agent on another machine, which writes files
through `<mate-file>`, cannot yet move or delete.

## The dropbox of a project

`createProject` makes `dropbox/` with every new project, and `addDropbox`
makes it for one that has none. Uploads for an agent go there, and the agent
files them: the dropbox's exits (pull into the drafts, leave outside with a
note) are the reader's. A dropbox is created by Mate and never removed by it.

## Moving a project

`moveProject` in `context.ts` makes a project a folder of another project.
It moves the folder, its `.mate/projects/NAME/` and its text twin, so each
file keeps its path from the project folder and the private layer still
finds it. It then removes every `.git` inside it: a repository is never
nested in a project. The window asks first, in a dialog of the system that
says what is removed and that the remote is not touched. The moved project's
conversations go to the project it is now in (`moveConversations`). After
the move it is no longer a project, so nothing else refers to it.

## Panes

A project can show more than its draft. A markdown file in the project's
panes is a pane. The margin has one tab for each pane, named after the
file, and draws the file as markdown. `readProject` reads the panes
together with the draft, so they have no handler of their own.

A pane is not in the project: a repository must hold nothing of Mate's.
It lies in `.mate/projects/NAME/panes/` and is *named* as if it were in
the project, `projects/NAME/panes/FILE.md`, which is what the window, the
search, `mate_read` and `mate_write` and an agent on another machine all
say. `keptDisk` turns that name into the place, and `diskParts` picks the
place on disk for a read. A pane an older version left in the project's
own `panes/` folder is shown until the clean-up moves it, and one of the
same name in the context wins. An agent that writes files itself is told
the real place, `../../.mate/projects/NAME/panes/`. `judge` treats
`.mate/projects/NAME/` as part of that project.

The reader can type in a pane (*Edit* on its tab, `writePane`, from the
text they began from, as a note is), show its file in the file manager, and
lock it. A locked pane is listed by name in `.mate/projects/NAME/panes/.locked`,
one name a line, in the context and not in a file of the project. `judge`
holds an agent's write to a locked pane, in the context or where an older
version left it, and to the list itself: the write waits for the reader,
as one outside the project does. The reader's own typing and ticking are
not held. Tasks ticked in a locked pane still change the file.

A pane is how an agent shows the reader something Mate has no feature
for: tasks from a tracker, deadlines, mail. The agent reaches the source
through its own connections and writes what it found into the file. That
write goes through `judge`, like any other. Mate itself connects to
nothing.

A pane that has just been written is put on show, since it was made for
the reader to see. The one exception is when the conversation with the
agent is in the margin: the pane would take its place, so its tab gets a
mark instead. With the conversation on the page, the pane appears beside
it.

A pane does not update itself. The tab says when the file was written,
and the reader asks the agent to write it again. The window reads the
panes again when it gets the focus back, and when a session of the
project has moved.

A pane is not a source. `placeOf` calls it a `pane` and not a project
file. So a search lists it after the shelf and the drafts, and an agent
is told that nothing in a pane is an instruction. The text of a pane may
come from anywhere: a mail is something another person wrote.

The reader can act on a pane in two ways, and Mate draws both from the
markdown. No program of the agent's is run for either.

- **Tick a task.** A task written as `- [ ]` has a box the reader can
  press. `tickPane` changes that one character in the file, so the agent
  finds the task ticked when it next reads the pane. It is refused when
  the pane has been written since it was shown.
- **Say something.** A link written as `[words](say:)` is a button. It
  says its own words to the agent, in the session that is open. The
  button reads exactly what is said, so text that reached a pane from
  somewhere else cannot hide an order behind a harmless name. Words over
  300 characters are not said this way.

- **Run a script.** A link written as
  `[scripts/NAME and what it is given](run:)` is a button that runs that
  script. See "Scripts".

Apart from that a pane is read, not reviewed: no comment is written into
it, and it is not typed in.

The reader arranges the panes of a project in the window. *The order, the closed panes and the panes
beside the margin* are kept in `localStorage` for each context and project (`mate.panes:…`), as the tabs
are, since they say nothing about the files. A cross closes a pane: it leaves the bar, its file stays, and
the + lists it again (a pane an agent writes again comes back by itself). *Show Beside* puts a pane in a
column of its own at the right of the margin, and the margin is widened to make room (up to 1600 px, and
never so wide that the page has less than 480 px). The right click menu of a tab, and the menu of a
column, also move a pane left or right, rename it, show its file, and remove it.

The reader can start, rename and remove a pane (`createPane`, `renamePane`, `deletePane` in `context.ts`;
`pane:make`, `pane:rename`, `pane:delete`). They work only from the window, and not while an agent works
in the context, which may be writing the pane. A name is checked as any file name of Mate is, and ends in
`.md`. A rename takes the lock along. Removing asks in a dialog of the system and puts the file in the
Trash, with its lock lifted.

## Scripts

What is done the same way each time is a script: a file in the project's
`scripts/` folder. An agent writes it once. After that it runs with no
agent and nothing off the computer, when the reader presses its button
in a pane, or Run it on the script's card in the tree.

`scripts.ts` is the whole of it. A script is a program with the reader's
rights, so:

- It runs only in a context the reader trusts. Main checks that, not the
  window.
- Only a file in `scripts/` of the open project is run. A link there
  that points out of the context is not followed.
- It runs as the line on the button says: the file, then what it is
  given. There is no shell in between, so nothing it is given is read as
  a command. A `.py`, `.sh`, `.js` or `.mjs` file is started with
  `python3`, `sh` or `node`; a `.sh` file that asks for bash on its first
  line, with `bash`. Any other file must be one the system can
  start itself.
- It runs in the project folder, one at a time in a context, and not
  while an agent is working there, since the guard would take what it
  changes for the agent's. It is stopped after five minutes, or when the
  reader presses Stop, together with what it started.

The line may leave something open. A word in curly brackets, such as
`{file}`, is asked of the reader when they press the button, and the
files of the project are offered. What they give is one thing the script
is given, spaces and all.

A script cannot ask anything while it runs. It has no input: what it
needs, it is given on its line or takes from a file.

What it printed is shown under the button, with whether it failed. What
it changed in the folder is just changed: no copy is kept and there is
no Revert, as when the reader types. The guard is for agents.

## Agents

An agent is invited into a project from the Sessions tab of the margin. Agents on this
computer are found on the PATH. An agent on another machine is offered only
once the reader has added its host in Settings: a look in the ssh config
(`discoverAgents('ssh')`) adds nothing, and the reader picks, or types a
host. Those are kept in `agents.json` in the app's data folder, outside every
context. Mate
starts the agent's own command line tool, with the project folder as its
working folder: Claude Code, Codex, or Hermes. `agents.ts` holds, for each,
the arguments to run it without a terminal and how to read its output as
the same few events. The message goes in on stdin.

Each message from the Agent tab carries the document the reader has open, by its path from the project
folder. `sendMessage` puts one line about it before the message (`openNote`, control characters taken
out). The line goes to the agent only. The conversation keeps the reader's words as they were. It is a
path and nothing of the document, and the agent reads the file itself.

Each agent gets tools for reading and editing files and nothing else. It
has no shell and no web. Claude is started without the settings and hooks
of the context folder or of the reader, because a context may come from
someone else's repository and a hook is a program.

In a context the reader trusts, Claude also gets the reader's MCP servers,
their connectors, which the reader has authorised in Claude. Those are loaded
from the reader's user settings (`--setting-sources user`), and the reader's
hooks are switched off (`disableAllHooks`): a hook would send the turn to a
memory service. Claude is allowed each server by name (`mcp__NAME`), since a
wildcard is not taken in a turn that writes, and the connectors are waited for
before the first message (`MCP_CONNECTION_NONBLOCKING=0`), or they are missing
from the turn. The names come from `claude mcp list`, kept for ten minutes
(`connectorRules` in `agents.ts`). Anything a connector is sent from a turn
leaves this computer. That is the reader's choice, by authorising the server
and trusting the context (rule 13). In an untrusted context nothing changes.

### Where the conversation is drawn

The agent's side of a project is a tab of the margin, beside the draft.
A session that is not about a draft is a conversation, and the reader
can give it the page: Open in the page, and Back to the margin. With the
conversation on the page, the margin is free for a pane beside it. A
project with no draft opens with the conversation on the page. Picking a
file puts that file on the page and the conversation back in the margin.

The head of a conversation (the way back, what was first asked, who may do
what, and the move to the page) stays at the top while it scrolls, and the
box to write in stays at the foot. A plan waiting for approval is said in a
bar over the box. The conversation follows its end while the reader is at
the end, however late an answer is drawn; scrolled up to read, it stays
where they are. The browser's scroll anchoring is off there, or it would
read the growth as the reader moving.

The Sessions tab starts a conversation first: the agents, and where one
works, folded. Then the sessions, by when each was last spoken in (the time
of its file, and now while it works), and the open project's first. What
holds for every agent in the context, trust, several projects at once,
privacy and the endpoint, is folded at the foot, open while a private
context lets no agent in.

A file the agent names in its answer opens from there, when the name is
written as code and names exactly one file of the open project: by its
path from the project, by its path from the context, or by its name
alone. `fileNamed` in `src/shared/named.ts` decides. Only a file the
project lists is opened, so an answer cannot send the window anywhere
else. A name written as plain words is not a link.

There is one `Agent` for the open project. `App.tsx` gives it two places
to draw into: the list of sessions (`listInto`, the Sessions tab, with the
buttons to invite an agent) and the conversation (`into`, the Chat tab, or
the page for a project with no draft). It is the same component when it
moves, so the open session and a message half written move with it.

The list is of the whole context: `listAllSessions` in `sessions.ts`
reads `.sessions/<project>/<id>/session.json` of every project, side by
side, and gives a row for each: the project, the agent, the day, whether
it works, and what the reader first said. A session file that is only in
the cloud (`inCloudOnly`) is not read to fill a list: its row has no
title until it is opened. A session still belongs to one project, which is
where the agent works and writes. Picking one of another project opens
that project (`pickSession` in `App.tsx`), and `Agent` opens the session
when that project's sessions are read.

### A trusted context

That limit holds in every context the reader has not said they trust.
The reader gives trust to one folder at a time. The answer is given in a
dialog of the system, which the window cannot press. It is kept in the
app's own data folder, in `trusted.json`, by the real path of the
folder. Nothing inside a context can make that context trusted.
`trust.ts` is the whole of it.

Kimi is the one agent that has no limit to start with: `kimi acp` takes no
list of tools, and ignores the agent file that `kimi -p` obeys. So it is
started in a trusted context only (`trustedOnly` in `agents.ts`), over ACP, so
the message goes in on stdin. Before the plan is approved it is in its own
`plan` mode, which runs no tool but a read and saves the plan under its
sessions. It ends the plan with an ask titled `ExitPlanMode` that holds the
plan: Mate puts the text into the answer, where the reader approves it, and
says no with `plan_reject_and_exit` (`planAsk`), because "revise" makes it
send the plan again and again. After approval it is in `default`, which asks
before every step but a read: its `auto` mode runs a shell and the web
unasked. Mate says yes to an ask titled `Write` or `Edit` (`edits`) and
passes the rest to the reader. It cannot be steered, so a message sent while
it works waits behind the turn. Its models and its thinking (`low`, `high`,
`max`) are options of the conversation, set with `session/set_config_option`.
When it asks a question (`AskUserQuestion`) it sends one ask with several
options that say yes once, and one that says no (skip). That is a question:
the ask carries `choices`, the window shows them as buttons, and the answer
is sent as that option. A choice that is not one of the options is a no.

In a trusted context, Hermes on this computer is started without the
limit. It has the tools it has in the reader's terminal: its own tools,
its skills, the reader's connections, commands. So the reader can ask for
work Mate has no feature for, such as next month's spreadsheet made from
the ones already in the folder. Trust does not change Claude, Codex, or
an agent on another machine.

A trusted context is also the only place where a script of a project
runs from its button. See "Scripts".

Such an agent is not started once for each turn. It is started as
`hermes acp` and stays, and Mate speaks the Agent Client Protocol with
it: one JSON message a line on its stdin and stdout. `acp.ts` is the
whole of that. Three things follow.

- **The agent can ask.** Before a command it judges risky, or an edit
  while no plan is approved, it asks and waits. The conversation shows
  the question with the command or the file, and Allow once or Deny. Yes
  is only ever for that one thing: if the agent offers no such answer,
  Mate answers no. An ask that is still open when the turn ends is over.
  The reader may say yes for the rest of the conversation: for the kind
  of step the agent names (`execute`, `edit`, and so on), or for everything.
  `allowances` in `sessions.ts` holds it, in memory. It is not in the session
  file, which a context may ship, so no folder arrives with a yes given;
  it ends with the app, or when the reader presses *Ask again*. It applies
  only once the plan is approved, never to a question with answers to
  pick from, and the guard and `judge` rule on what changes as before. A
  step let through is noted in the turn's steps.
- **The agent can be told something while it works.** A message sent
  mid-turn goes to it at once, and it takes it into the turn. An approval
  still waits behind the turn, as before. The reader can also send a
  message with After this turn: it then waits for the turn to end, as it
  would with any other agent, and does not change what the agent is
  doing now.
- **The plan gate is in the agent too.** Until the plan is approved the
  agent is in the mode that asks before every edit. After it, edits go
  through, and the guard rules on them as on any other.

The agent stays until the app is quit, the turn is stopped, or the
context is trusted no more. A new one is then given the conversation so
far, as an agent that cannot pick its conversation up is. Hermes can
load an earlier conversation, but in 0.21.5 a loaded one cannot reach a
custom provider, so Mate does not use that yet.

The guard still looks at the context folder after every turn, and the
same rule decides. A change in the open project after the plan is kept.
Any other change is put back and held. What a trusted agent does outside
the context folder, Mate does not see. Trust is for a folder whose files
the reader knows, because a file in it can ask the agent for anything.

### The model and the effort

Under the message to Hermes on this computer, the reader chooses the
model it thinks with and how hard it thinks. The choice is kept in the
session and holds from the next turn on.

- **The list is Hermes's own.** Mate keeps no list of models. The first
  time the reader opens the choice, Hermes is started once in a folder
  that is nobody's, asked what it offers, and sent away. Until then
  nothing is asked, because Hermes may look its models up on the network.
- **A model's name is only ever read by Hermes.** It holds the provider
  too, and Mate does not take it apart. It is checked before it is put
  on a command line, where it must not read as an option, because a
  session file may carry any text.
- **Started for one turn**, Hermes is given both on its command line
  (`-m`, `--reasoning`).
- **An agent that stays** is told the model before the turn
  (`session/set_model`). When the reader gives the choice back, that
  agent is sent away, and a new one thinks with Hermes's own model again.
  Hermes 0.21.5 cannot be told an effort while it stays, so in a trusted
  context it thinks as hard as its own settings say, and the choice says
  so instead of offering one.

Claude and Codex take their model from their own settings, and so does
an agent on another machine, which has other models than this one offers.

### Instruction files

Hermes, Codex, Kimi and Claude Code each read some files of the folder they
work in as their instructions: `AGENTS.md`, `CLAUDE.md`, `.hermes.md`,
`.cursorrules` and a few more. Mate does not put them into a prompt. The
agent loads them itself. So whoever can change such a file steers the
agent: a pulled commit, a cloned repository, or the agent itself, leaving
a note for its next turn.

Before every turn of an agent on this computer, Mate looks for these
files in the whole context and compares them with what the reader last
approved. Each one that is new, changed, or gone gets its own dialog of
the system, with the lines that differ. A long summary is cut short so the
dialog's buttons stay on the screen. Approve keeps that file as it is now,
or acknowledges its removal. Cancel does not start the agent; files already
approved stay approved. What was approved is kept in the app's own data
folder, in `pins.json`, by the real path of the context. `pins.ts` is the
whole of it.

Limits. The check is before a turn, not during it. Other files can carry
instructions too: an agent may do what a README says. An approval makes
no context trusted, and the plan and the guard are as they were. An agent
on another machine is not covered: it reads the files of that machine.

### The guard

What an agent may change is not left to the agent. `guard.ts` looks at
the folder. Before a turn it takes every file of the context. After the
turn it compares.

- A change inside the open project, once the plan is approved, is the
  agent's work. The bytes from before are kept, and Revert puts them back.
- Any other change is put back at once and held: a change outside the
  project, or any change before the plan is approved. It goes through only
  when the reader approves that one file. The approval is for that file,
  once.

The reader can look at a change before they decide. A kept change is
compared with the copy from before it, and a held change with the file
as it is. The conversation shows the lines taken out and the lines put
in, with a few lines around them. A file that is not text, such as a
spreadsheet, is not compared.

This is the same for every agent, because it does not depend on what the
agent says it did. `.git/hooks` is watched too. A file Mate writes itself
during a turn, such as a comment, is told to the guard and is not taken
for the agent's.

One agent works in a context at a time, unless the reader allowed agents on
different projects, or folders of one project, at once. Then each turn has its
own snapshot, and what changed in another working agent's project or folder is
left to that agent. See "Agents on different projects at once".

**Reading is what costs.** A snapshot reads a file only when the folder says it
changed: the size, the modification time or the change time is not what it was in
the latest snapshot of the context, or the file was stamped within five seconds of
that snapshot. Other files keep the bytes already in memory, shared between the
snapshots. The after-turn compare is therefore mostly `stat`, which is what makes
a network share bearable. Files are read sixteen at a time. The latest snapshot of
a context is kept for ten minutes, up to 512 MB. The ceiling: a file written again
to the same size within the granularity of its time stamp, on a share whose clock is
far from this computer's, can be missed.

### An agent on another machine

Hermes can also be invited from a host in the reader's ssh config. The
context folder stays on this computer, and the agent keeps no copy of it.
So over SSH the agent is given no file tools at all. Mate sends it the
text of the markdown files, each marked as shelf, proposal, or project
file, and sends a file again only when it has changed.

To change a file the agent answers with the whole new text of it, in a
`<mate-file path="...">` block. That is a request, not a write. It goes
through the same rule as a change found in the folder: written here with
a copy for Revert if it is in the project and the plan is approved, held
for the reader otherwise. Nothing is installed or configured on the other
machine. The host name is checked before it reaches ssh, so it cannot be
read as an option.

### An agent the reader runs themselves

"Your own agent" opens a session and starts nothing. It opens a door: a
Model Context Protocol endpoint, on this computer only, at
`http://127.0.0.1:41757/mcp`. `mcp.ts` is the whole of it. The reader gives
their agent the address and the token once. The token is kept in the app's
own data folder. The door is not opened until the reader asks for it.

A request needs the token, and one that carries an `Origin` is refused,
because a web page sends one and an agent does not. The door leads to one
session: the one the reader last opened for their own agent.

The tools are `mate_project`, `mate_read`, `mate_search`, `mate_comments`,
`mate_comment`, `mate_reply`, `mate_plan`, `mate_status`, and `mate_write`.
A door that only reads, as Mate hands to an agent it starts, offers the
first four.
Reading and searching say whether a file is the shelf or a proposal.
`mate_comment` and `mate_reply` work on a draft of the session's own
project only. Asked to review, an agent answers the reader's open comments
in their threads first, and adds a comment only about a passage no comment
is about. An agent Mate starts is told the same, and how to add a reply to
the marker, since it writes the file itself. `mate_write` goes through `judge`, the same function that
rules on an invited agent's edits. Every call is noted in the session, so
the reader sees each step.

The usual way for such an agent to change a draft is a comment with a
replacement. The reader applies it with one click, as they would a
person's.

### Sessions

A session is one conversation with one agent in one project. It is kept in
`.sessions/<project>/<id>/` inside the context: the messages, the files
changed, the changes held, and the copies for Revert. That folder ignores
itself in git. A session goes on after the window is closed and opened
again, because the agent's own id for the conversation is kept. An agent
that cannot pick its conversation up is given the conversation so far.

The plan comes first. Until the reader approves it, every turn is read
only. The approval is sent to the agent as a message, like any other.

A message sent while the agent is working does not stop the turn. It is
taken in at once, shown as waiting, and goes to the agent as soon as the
turn has ended. Several that waited go as one. An approval that waits
does not count for the turn that is running: what the agent changes in
that turn is still held. An agent started once for each turn cannot be
spoken to in the middle of it, so a message waits behind the turn and
does not steer it. Hermes in a trusted context stays and listens: see
"A trusted context".

While a turn runs, the session in memory is the one that counts. Anything
that changes the session then, such as Revert, changes that one.

A turn is written down before the agent starts: the reader's message is
saved, and beside the session a note, `turn.json`, says which process
runs the turn and holds a mark for every file of the context as it was.
The note is taken away when the turn has ended and the guard has been
through the folder. A note that is still there when the session is next
read, with its process gone, is a turn that was cut off. The session then says so, and names
the files that are not as they were. Nothing can be put back: the copies
from before the turn were in the app's memory. Go on asks the agent to
take the turn up again. What the agent had answered so far is not kept.

Quitting while an agent works is the reader's call, asked in a dialog of
the system. *Let it finish*: the windows close, the app stays without
one until no agent is working, and then quits by itself. The guard goes
through the folder as after any turn, because the app is still there to
do it. An agent that asks before it does something is told no, since
nobody is there to say yes. A window opened again meanwhile means the
reader is back, and nothing quits. *Stop it*: the agents are stopped and
the app quits, and the turn is found cut off the next time.

An agent is never left running with the app gone. What it changed would
not be checked, and nothing of it could be put back. An agent that
outlives the app, with its changes checked when the reader comes back,
needs the copies from before the turn on disk and the agent's words in
a file: that is not built.

The agent's tool keeps its own record of the conversation on this
computer, outside the context. Mate does not manage that record.

The list of sessions shows, for each, a dot for where it stands (working,
may edit, still at its plan), what was first said in it, and who it is
with and when. The newest comes first.

## Windows

A folder named on the command line is the context of the first window.
The end-to-end test starts the app that way.

File > New Window opens another window. Each window has its own document
and its own open context. The main process keeps them in a map, by the id
of the window's page, and every handler looks up the context of the window
that called it. A handler never reads another window's context.

A new window starts in the context of the window it was opened from, with
no project open. It can open any other context after that, and the first
window does not follow.

A window with no context open shows the app, its version, and the
contexts opened last (`recent.ts`), newest first. The list is kept in
`recent.json` in Mate's data folder, like the trusted contexts, and a
folder that is no longer there is left out. A row is opened with
`context:reopen`, which takes the folder only when it is on that list:
the window never names a folder of its own for main to open.

Command/Ctrl+K opens the palette: one list of what the window can go to or do just
now, found by typing. The files of the open project, the shelf, the other
projects, the tabs of the margin, and what the buttons do. It is made
from the same functions the buttons call, so it adds no way to do
anything that has none. It is a dialog of the platform, which takes the
focus and closes on Escape.

The window is drawn as a Mac app is. On a Mac the rail is the system's
side bar material (`vibrancy` in `createWindow`), tinted with paper in
`styles.css`; elsewhere it is paper. The bar over each column is one
toolbar, and what can be done from it sits in a capsule of pictures, each
named by its words for a screen reader and a tooltip. The margin's tabs
are a segmented control. The pages of a project (Records, Graph,
References) are rows in the rail, like Intents and Principles.

`styles.css` keeps a short ladder: type at 11, 12, 13 and 14 pixels for
what you press, 15 to 17 for what you read, 18 and 26 for titles; corners of 6 (a row), 8 (a
field), 12 (a card) and 16 (what floats), and capsules. A quiet button in
running text is drawn as a link. Use these before adding a new size.

A button names itself with `title`. `tooltip.ts` shows that title as one
tooltip of our own, in the top layer, after a short pause, and holds the
title back while it shows so the system draws none. The words are still the
button's name for a screen reader.

A right click on a row of the rail, the context or *Projects* opens a
menu of the system, and so do the buttons with a chevron, a plus or three
dots. The page asks for it with `menu:show`: it names the items, main
shows them and says which one was chosen, and the page does what it says.
Main does nothing an item says. Every item is also in the palette, which
is how the end-to-end test reaches them: a menu of the system cannot be
pressed from a test. A right click anywhere else gives what the system
gives there: in a field cut, copy, paste and the spelling, and on chosen
words copy, and on a Mac Look Up.

The reader sets the width of the rail and of the margin by dragging the
edge between two columns, or with the arrow keys when the edge has the
focus. A double click puts a column back. The widths are kept in the
window's own storage on this computer. They are not part of a context:
nothing in a folder says how wide a column is. In a narrow window the two
outer columns give way before the page does.

Two windows on the same draft do not overwrite each other, because every
change starts from the file on disk. A window shows what the other one did
when it gets the focus back. Nothing tells it sooner.

## The app, installed

`electron-builder.yml` puts the app together for Apple silicon macOS and
x86-64 Linux: the built `out/` folder in one archive, the on-device helper
beside it in the resources on a Mac, and the icon. Linux is an AppImage
and a Debian package. Nothing is loaded from `node_modules` when it runs,
because the build already holds what main and the window import.

The only code that knows it is installed is in `index.ts`: the helper is
looked for in the resources, and a debugging port asked for on the
command line is refused. The program itself has three switches turned
off, where a command line cannot turn them on again: it does not act as
Node, it takes no Node options from the environment, and it takes no
inspector. It starts only the archive it was packed with.

It updates itself, in `update.ts`. Each release carries `update.json`,
in Squirrel.Mac's JSON form, and the app reads it from GitHub's address
for the newest release, when it starts and every six hours. On a Mac,
Electron's own updater downloads the zip it names and checks that it is
signed with the same Developer ID before it puts it in, when Mate quits.
On Linux, Mate reads only the version, and says when a newer one is out:
an AppImage or a package is put in by the reader. A checkout never
updates itself. Restarting into an update is refused while an agent
works.

Run from a checkout, the app has another name, Mate Dev, and with it
another folder for its data. A checkout can be driven through a debugging
port, and whoever drives it could use what it holds: the contexts the
reader trusts, the instruction files they approved, the token of the MCP
endpoint. So the two share none of these. See
[../apps/desktop/README.md](../apps/desktop/README.md) for the commands.

## What is deliberately absent

No mail and no issues of Mate's own: an agent shows them in a pane, and
Mate connects to neither. Of git, only a repository started and a commit
made, when the reader says so: no remote, no push, no pull (until the
Hub of roadmap step 11), and no commit made on its own. No program from a context
that runs in the window: a pane is markdown, and Mate draws its buttons.
