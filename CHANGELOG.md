# Changelog

All notable changes to Mate are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
uses [semantic versioning](https://semver.org/) once it reaches 1.0. Until
then, minor versions may change behaviour.

## [0.50.0] - 2026-12-10

### Added

- Text size of a page can be set in Settings: small, medium (the default), large or largest. Headings grow with it.

### Fixed

- A table on a page is now as wide as the text, and grows only when its columns need it. The sheet of a Word or PDF file is as wide as its text. A short ID in a table no longer breaks at its hyphens.
- In a narrow window, the list on the left and the margin on the right now give way, so the page has more room. A wide window keeps the widths you set.

## [0.49.0] - 2026-12-10

### Added

- The text an agent reads for a Word file now includes its comments, with their authors, their replies and
  whether they are resolved, after the text under *Comments in this Word file*. They are plain lines, not
  your shared comments. Your own copy of the comments is unchanged.
- *Allow commands* in the Agent tab lets agents run commands in a trusted context, once the plan is
  approved. Claude gets a shell, Codex runs its shell, and Kimi and Hermes run their commands without
  asking. It is a yes of its own, in a dialog, and it is off until you give it. Without it, Claude has
  no shell, and Codex no longer has one either: its shell was on before, and is off until you allow
  commands.
- In a context you trust, Claude can use the MCP servers you have authorised in Claude, such as Krisp.
  Your hooks stay off in those turns, so nothing of a turn goes to your memory service.

## [0.48.0] - 2026-12-08

### Added

- An agent can rename, move and delete the files of its own project, with `mate_rename`, `mate_move`
  and `mate_delete`, once the plan is approved. Claude, Codex, Kimi and Hermes get these tools when Mate
  starts them; each change is kept or held the same way as a write, and you can revert it file by file.

### Fixed

- Codex answers are shown again. codex-cli 0.174 writes its output in a new format, which Mate did not read,
  so a turn showed no answer.

## [0.47.1] - 2026-12-08

### Fixed

- Writing in a chat no longer lags with the length of the conversation. An answer is drawn once, not
  again with each letter typed.
- Opening the palette straight after an action that closed it no longer closes it again.
- The packaging tools, and the DOMPurify that draws the diagrams, are at versions without the known
  security holes.

## [0.47.0] - 2026-12-08

### Added

- A PDF or a Word file can be read as its pages, as it is laid out: *Pages* and *Text* in its bar.
  A PDF needs nothing more. A Word, RTF or ODT file needs LibreOffice, which makes the pages on this
  computer, with no network on a Mac. In a context you have not trusted, it is asked only when you press
  *Pages* for that file. Search, selection and comments are in *Text*.

- A document made from a Word file takes its comments along, with their authors, replies and whether
  they are resolved, from *Save its text beside the file* and *Make a document from its text*. They are
  your private comments until you share them. Words that occur twice are told apart, and a comment
  whose words are not found is kept, unanchored. In a dropbox they wait until the file is pulled in.

- *Export comments to Word…*, in the margin of a document made from a Word file, writes a copy of
  that file with the comments you tick: new ones, your replies, and what you resolved. What the file
  already has stays as it was. Private comments start unticked. What you typed in the document is not
  carried back, and a suggestion goes as a comment that says the new words.

### Changed

- The text of a `.docx` file keeps its headings, lists, tables, bold and links, on the page, in search
  and for agents. Footnotes and endnotes are at its end; headers and footers are left out. Word files
  are read again once.
- The text of a PDF or a Word file is set as a document, on a sheet.

## [0.46.0] - 2026-12-07

### Added

- Claude takes a model and a thinking effort from the choice under the message, as Hermes and Kimi do:
  Fable, Opus, Sonnet or Haiku, and low to max. Until you choose, it uses what the `claude` command
  starts with. It takes nothing from your Claude Code settings, as before.
- Panes can be managed. A right click on a pane's tab (or the ⋯ of a pane beside the margin) moves it left
  or right, renames it, shows its file and removes it, after a question, to the Trash. The + at the end of
  the bar starts a pane of your own. *Show Beside* puts a pane in a column of its own next to the margin,
  and the margin widens to make room, up to 1600 pixels, so a wide screen can hold several panes. The order
  of the panes, the closed ones and the ones beside are kept for each project. An agent is not working
  while you do this: Mate asks you to wait.
- *Compare…* in the bar of a document reads another document of the project beside the page, in a column
  of its own. It is only read; comments and typing stay on the page.
- A file you open by a click is a preview, as in VS Code: its tab is in italics and the next file you
  open takes its place. A double click on the tab or on the file in the list keeps it, and so does typing
  in it. Files you had open before stay as they were.
- A pane has a cross. It closes the pane in the bar, and its file stays. A + at the end of the bar lists the
  closed panes, and the palette shows one again. A pane an agent writes again comes back by itself.
  Which panes are closed is kept for each project.

### Changed

- The window is drawn more evenly. Fewer sizes of type and of corners, boxes and radios in Mate's
  colour, and one left edge for the words, cards and buttons of the margin. Graph and References are
  rows in the rail, like Intents and Principles. A button among words, such as *Add a note* or *Show
  in Finder*, is a link. The open files' tabs lost a stray box, the settings keep a width to be read
  at, and a selection waiting for a comment is tinted green, not blue.
- Sessions are listed by when they were last spoken in, not when they began, with the time as Mail
  shows it. A new conversation is at the top of the Sessions tab; trust, privacy and the endpoint are
  folded at its foot, in one line that says how they stand.
- The chat reads more easily and no longer covers itself. Its head, with what was asked, stays at the
  top, and the box to write in at the foot, with nothing showing under it. It follows the answer while
  you are at the end, and stays put when you scroll up to read. Your words are on the right; code wraps
  in the margin and a wide table scrolls. A plan waiting for you is a bar over the box, and a change
  waiting for you is ringed in yellow, not red. Pictures and files are added from two small buttons.

### Fixed

- With many panes, the tabs of the margin could not be scrolled with a mouse wheel. The wheel now moves them
  sideways.

## [0.45.0] - 2026-11-24

### Added

- Files you open stay open as tabs above the page, one for each. A tab opens its file, the cross (or a
  middle click) closes it, and the page goes to the tab beside it. They are kept for each project, and
  are there again when you come back. A file that is moved or gone has no tab.
- *Chat about this* in the bar of a document starts a new conversation about it. It uses the agent of the
  conversation you have open, or the first one found on this computer. The one you have open is left alone.
- *Pin to the Top* in a folder's menu puts the folder above the files of the project, with what is in it.
  For a deep tree: pin the folders you work in. The cross takes the pin off. A pin is kept in the
  context's private folder, like a folder's picture, and follows the folder when it moves.

## [0.44.0] - 2026-11-24

### Added

- The agent is told which document you have open. Each message you send carries one line with its path, so
  "this" and "here" mean that document. The line is not shown in the conversation.

### Changed

- *Properties…* and *Linked from…* in the bar of a document have pictures of their own. Properties had the
  same picture as *Tags…*.

## [0.43.1] - 2026-11-24

### Changed

- The page uses more of a wide window. Text keeps a width it can be read at and sits in the middle, and
  a table, code or a diagram may use the room the page has, up to 1800 pixels. *Page width* in Settings
  chooses how wide the text may be: Comfortable (about 75 characters a line), Wide (about 110, what it
  starts as) or Full (the whole page).

## [0.43.0] - 2026-11-24

### Added

- Tables. *Open as a table* on the card of a CSV, a TSV or an Excel workbook shows the rows and
  columns, with a box under each column to filter by (`=exact`, `!without`) and a press on a
  heading to put the rows in order. A CSV or TSV can be changed cell by cell and saved as the file
  was written, in its own delimiter and line ends. A workbook is shown, not changed, and its dates
  are dates. A file that changed since you opened it is not written over.
- The tour. *Take the tour…* on the first window, and in the Help menu, copies a small context to a
  folder you choose and opens it. It is the tutorial: a page for each idea, with one thing to try
  on each, a pane, a dropbox and a table to take the text from. It holds documents only.
- Folder icons. *Set Icon…* in a folder's menu gives it one of Mate's pictures or one emoji in the
  rail. They are kept in the context's private folder, not in the project, so a repository gets
  nothing, and they follow a folder when it moves.

### Changed

- No drafts folder. A markdown file of a project is a document under review wherever it lies, and
  what it is, is in its front matter: no `status` is a draft, `status: final` is finished. Mate
  made no `draft/` folder for a new project already; now it says so everywhere. The window says
  "document" where it said "draft", and the publish dialog names the real path of the file. A
  project that keeps a `draft/` folder works as before.
- The card of a file of the project that Mate takes the text out of has one button for its text,
  *Save its text beside the file*. *Make a document from its text* is for a file from outside the
  project, which has no beside.
- The card of a file that Mate takes the text out of says what each button does: *Make a document
  from its text*, *Save its text beside the file*, *Ask the agent to write it out*.
- A `[[link]]` written inside code, in backticks or a fenced block, is no link. It is text about links.
- In the rail, Records, Graph and References are one control, since each takes the middle of the
  window and only one can at a time. Files and Tags stay their own. The spacing between the two is
  the same on every project.

## [0.42.0] - 2026-11-24

### Added

- Links between documents, written as Obsidian writes them: `[[name]]`, `[[name|words]]` and
  `[[name#Heading]]`. In a draft, on the shelf or in a pane, a link opens the file of that name:
  one of its own project first, then the shelf, then any project of the context. A heading in the
  link is scrolled to. A name no file has is dashed and does not open. The page still holds the
  text of the file. *Linked from…* in the bar lists the documents that link to the open one. The
  skill tells agents to link this way.
- *Rename…* for a file of a project, in the tree or the palette. Its comments, note and text go
  with it. When documents link to it, a dialog asks whether the links follow, and rewrites only
  the ones that meant that file. A document of the shelf keeps its old text as history.
- *Graph* in the rail: the documents that link to one another, drawn as points and lines. A press
  opens one.
- References. *References* in the rail adds a folder or a file outside the context with a name and
  a line on when to look there, chosen in the dialog of the system. Nothing is copied. Agents are
  told of them when a session starts, may read them, and may not write there. Claude Code is
  given the folder to read and refused writes to it. They are kept in Mate's own data, not in the
  context, so a context cannot add one. `[[name]]` names a reference when no document has the
  name, and opens a card with where it lies.
- *Extract it beside the file* on the card of a PDF, Word file, page or table of the project. It
  writes the text as a markdown file of the same name in the same folder, with where it came from
  at the top, and opens it. The original stays. A file of that name is never written over.

### Changed

- A record's menus (status, decision and the like) come from the lists in its own comments, and now
  also from the template of its kind, a `_template.md` with an ID such as `REG-0000`. Obsidian's
  Properties editor drops those comments when it rewrites the front matter. A record edited there
  keeps its menus.

### Fixed

- A context opened in Obsidian no longer has its `.obsidian/` settings taken for an agent's work
  during a turn. The guard skips that folder, and a commit of the context leaves it out, in the
  context or in a project.
- The card of a file stayed on the page after another file was opened. It now goes when you open
  something else.
- In the Properties row, Enter saves a field at once, as leaving the box does.

## [0.41.0] - 2026-11-24

### Added

- Properties. The front matter of a draft shows as a row above the page, for every markdown
  draft that has fields: each field is a box you can change, with a menu for a field that lists
  its choices and a date picker for a day. A field comes out with its × button. *Properties…* in
  the bar, or *+ Property* in the row, lists what can be added, with a line on what each field
  does, and the fields other documents of the context already use. The list is read from the
  files. Tags keep their own form.

### Changed

- The row of fields is no longer only for records. A value with a colon, a `#` or a quote is
  written in quotes, so the file stays valid.

## [0.40.1] - 2026-11-24

0.39.0 and 0.40.0 were tagged, but their releases stopped at a test that failed on Linux, so
neither was published. Everything in them is in this version.

### Fixed

- Giving an agent a folder that is not in the project showed the system's own "no such file"
  message on some systems. It now says "That folder is not in the project."

## [0.40.0] - 2026-11-24

A session can work on a copy of a repository, so several agents can work in one project at once
and none of them writes your files while it works. What an agent changed is put back at the end of
each turn.

### Added

- A session can work on a copy of the project. In the Agent tab, tick *Work on a
  copy of the project* before you invite an agent. It works for a project that is
  a repository, in a context you trust. The agent works on a copy kept outside the
  context, so it never writes your files while it works, and other sessions can
  work in the same project at the same time. At the end of each turn what it changed
  is put back into the project, and you can revert it. If you changed a file while the
  agent worked on it, the agent's version is held and yours stays. Files git ignores
  are not copied, unless the project lists them in `.worktreeinclude`. Claude Code
  and Codex cannot write outside their copy. Hermes and Kimi can still write anywhere
  on the computer, so for them a copy protects less. A project of more than 20,000
  files or 1 GB is not copied.

## [0.39.0] - 2026-11-24

Agents can work on different projects, or different folders of one project, at the same time.
Each session of your own agents has its own token, and checking what an agent changed is much
faster, which helps most on a network share.

### Added

- Agents can work on different projects of one context at the same time. In the Agent
  tab, *Allow work on several projects…* asks once, in a dialog of the system, for that
  context. Then one agent works in each project, in the background, and each is judged for
  its own project. Two agents in one project never run together. While two work, Mate
  cannot tell which of them wrote a file in a project, so a change in a project is taken
  for the agent that works there. A file outside every working project is still held.
- An agent can be given a folder of its project: *Work in the folder* in the Agent
  tab, before you invite it. It changes only files there, and anything else in the
  project is held and put back. Two agents can work in different folders of one project
  at once, where work on several projects is allowed. Two agents in one folder, or one in
  a folder and one in the project around it, never run together.

### Changed

- The check of what an agent changed reads only the files whose size or time stamp
  changed, sixteen at a time, and keeps the latest one for ten minutes. Before, it read
  every file of the context before each turn and again after it. On a folder with 6,000
  files, a check that took four seconds now takes about thirty milliseconds. It matters
  most on a network share.
- Each session of an agent you run yourself has its own address and token, so more
  than one agent can work at once, each in its own session. Before, there was one
  token and it led to the session opened last, so a second agent landed in the first
  one's session. Open a session in the Agent tab to see its token. The old token
  still works, and still leads to the session opened last.

## [0.38.1] - 2026-11-24

Publishing a folder to the shelf works on any folder, and says when it is done. Enter can
send a message, if you choose it in Settings.

### Added

- *Settings* › *Sending a message*: choose whether ⌘↵ (Ctrl+Enter) or Enter sends
  a message to an agent. With Enter, Shift+Enter breaks the line. ⌘↵ always sends.

### Changed

- *Publish to the Shelf…* on a folder now takes every Markdown, text, PDF and Word
  file under it, whether it is a draft or material. It was for drafts only, so on a
  folder beside the drafts it found nothing, and said so only at the top of the
  page. The folder keeps its own name on the shelf, a name the shelf refuses is made
  fit, and a document that is there as Markdown, Word and PDF is taken once. When
  nothing can go, a dialog says so.
- Publishing a folder, or the list an agent proposed, now ends with a dialog of the
  system that says how many documents went to the shelf, and which did not.

## [0.38.0] - 2026-11-23

A folder of drafts, or a list an agent proposes, goes to the shelf in one answer. The list
of sessions can be searched, pinned and cleared. A window shows what is new after an
update, and a skill tells agents what they can do with Mate.

### Added

- A window with what is new opens once after an update, with the notes of every
  version since the one you last saw. *Help* › *What's New in Mate…* shows it again.
- A skill for agents, `skills/mate/SKILL.md`: what an agent can do with Mate and
  what only you do. *Settings* › *Agents* › *Save the skill…* writes it into the
  skills folder you choose, for example `~/.claude/skills`.
- A conversation can be pinned to the top of the list, and deleted. Right click
  it, or press the dots beside it. Deleting asks first.
- A box in the list of sessions, *Only agents Mate started*, leaves out the
  sessions of agents you run yourself.
- The list of sessions has a search box. It looks in everything said in each
  conversation, without regard to case or accents. A session kept only in the
  cloud is not read, so it is not found until it is opened.
- *Publish Drafts to the Shelf…* on a folder of drafts, in the file list. All
  the drafts under it go to the shelf in one go, named by their paths, after
  one dialog of the system that says how many and what is replaced. An agent
  can arrange the drafts in folders, and the reader publishes the folder.
- An agent that comes in over MCP has a tool, `mate_shelve`, to propose
  documents for the shelf: files of its project and the names they take. The
  Agent tab shows the list, and the reader publishes it with one dialog of the
  system. The agent publishes nothing. Mate takes the text out of PDF and
  Word files.

### Changed

- Inviting an agent again, with nothing said yet, gives back the empty
  conversation instead of making another. Empty conversations are not listed;
  *Delete them* clears them.

## [0.37.1] - 2026-11-13

A local picture in a Markdown draft is now drawn in the window, not left as a
broken link.

### Fixed

- A picture in a Markdown draft that is in the context is drawn. It must be a
  PNG, JPEG, GIF or WebP of at most 10 MB, and the path must stay inside the
  context. Other images are still not loaded, and a picture that cannot be
  drawn shows a placeholder.

## [0.37.0] - 2026-11-13

A picture can be pasted into a message, and a Markdown, text, CSV or PDF file can be
added to one. The agent reads a file where it was copied, in the project's dropbox.

### Added

- A picture can be pasted into the agent's box: a picture on the clipboard is
  saved into the project's dropbox, and sent with the message.
- *Add a file* in the agent's box: a Markdown, text, CSV or PDF file is copied
  into the project's dropbox, and the agent reads it there. Up to five things
  may be attached to one message; at most one of them is a picture.

## [0.36.0] - 2026-11-13

Every project has a dropbox for uploads. An agent can move and delete files and
folders of its project. A scanned PDF is read again when its helper was slow.

### Fixed

- A scanned PDF read while its helper was slow is read again on the next
  refresh, instead of staying empty until the file changes.

### Added

- An agent can move and delete a file or a folder of its own project, with the
  comments and notes of each file. It needs the plan approved, and the reviewer can revert it,
  as with a write. A file in another project, and the steering files, are
  refused; the reader moves those in Mate.
- Every new project has a dropbox, the place to put uploads for an agent to
  file. A project made before has none until you choose *Add a dropbox to this
  project* in ⌘K, which adds only that folder.

## [0.35.0] - 2026-11-13

A project can be moved into another project, a picture can go to an agent,
and the agent's chat is easier to follow.

### Added

- *Move this project into…* (⌘K) makes the open project a folder of another
  project in the context. Its files, private comments, notes, panes and lock
  move with it, and so do its conversations. A dialog of the system names
  what goes: if the project is a repository, its history is removed, and
  its remote is not touched. Every repository inside it is removed too, so
  no repository is nested in a project.
- A picture can be added to the message to an agent: *Add a picture* in the
  agent's box. It is copied into the project's dropbox. Hermes is given the
  picture; the other agents read its path. One picture at a time, and not to
  another machine.

### Changed

- The agent's chat is easier to follow. Your messages sit in cards, each
  agent answer starts with its name, the steps of a turn fold into one grey
  line, and the box to type in floats at the foot.

## [0.34.0] - 2026-11-12

A pane can be edited and locked against agents, and the Hub has a new shape
on the roadmap.

### Added

- A pane can be edited: *Edit* on its tab, and *Show in Finder*. The text
  is saved only if the pane is as you began, so a pane an agent wrote in
  the meantime is not written over.
- *Agents may not change this pane* on a pane's tab. An agent's write to a
  locked pane waits for your approval, as a change outside the project
  does. You can still type in it and tick its tasks.

### Changed

- The project's tree no longer sets apart the folders and files Mate keeps
  (`draft/`, `dropbox/`, `scripts/`, the intents and principles) at the
  top. Panes, notes and comments left the project, so there is little to
  set apart. Folders come first, then files, each by name.
- The roadmap's Hub (step 11) has a new shape, in `docs/hub.md`: it holds
  your contexts and keeps every device in step, with work offline on each;
  git still syncs a repository. It runs on a Mac, or in Docker for less,
  and is reached over your tailnet or your own proxy, never the public
  internet. Step 12 keeps how an agent proposes and how anyone reviews.
  Nothing of it is built.

## [0.33.0] - 2026-11-12

Mate keeps its own files in the context, not in your projects. Your
comments, the panes and the notes stay out of a repository unless you share
a comment.

### Changed

- *Open Another Context…* in the context menu goes back to the window that
  lists the contexts opened last, as at the start, instead of to the file
  picker. *Open context…* is still there, one button away. ⌘K has *Switch
  context…* for the same.
- A new comment is private. It is kept in the context, in
  `.mate/projects/PROJECT/…`, and not in the project. A draft, and a
  repository above all, is left as it was. Syncing the context (Synology,
  iCloud, Syncthing) carries your comments to your other computers.
- *Share* writes a comment into the draft under its passage, as before,
  where it goes wherever the file goes, into a commit too. *Make private*
  takes it out again and gives the file back to the byte. A comment that
  is in a file already stays there, shared.
- The comments of a text file (an XML config, a CSV, a log) and of a
  markdown file outside `draft/` are kept in the context too, not beside
  the file. They go with the file when you move it, and with the project
  when you rename it.
- Search finds private comments with their file. An agent reads them with
  `mate_comments`, or in `.mate/projects/PROJECT/` from its folder, and
  answers there. It does not see them in the text `mate_read` gives.
- *Clean up projects…* is a one-off, offered once for a context older
  versions made: a button in the rail (and in ⌘K) while there are files
  of comments beside files, or a project that is a repository. It moves
  those files into the context. In a repository it also takes every
  comment written into its files out of them. A dialog of the system
  counts what it will change. Nothing is committed, and no comment is
  lost. When it has run, the context is marked (`.mate/cleaned`) and
  never asked again, on any computer you sync it to.

- An agent on another machine is sent a draft's private comments as a file
  of their own, and can answer in it.

- Panes are kept in the context, in `.mate/projects/PROJECT/panes/`, and no
  longer in the project. They look the same in the window and in search.
  An agent that writes files itself is told the new place. A pane an older
  version left in `panes/` is still shown, and *Clean up projects…* moves
  it.

- The note about a file (`NAME.notes.md`) is kept in the context too, in
  `.mate/projects/PROJECT/`, and not beside the file. It goes with the file
  when you move it, and an agent on another machine is sent it. One an
  older version left beside a file is still read, and *Clean up
  projects…* moves it. After that a project holds only what you brought.

## [0.32.0] - 2026-11-11

Instruction files are approved one at a time. Their approval dialogs stay on the screen.

### Changed

- New and changed instruction files are approved one at a time. Cancel
  stops the agent, and the files already approved stay approved.

### Fixed

- A long summary of new or changed instruction files is cut short, so the
  Cancel and Approve buttons of its dialog stay on the screen.

## [0.31.0] - 2026-11-11

A folder put into the context in Finder is read when you come back to Mate.

### Changed

- A folder you put into the context in Finder is read when you come back
  to Mate: its PDF, Word and other files get their text twins without a
  search or a reopen. At most once every 30 seconds.

## [0.30.0] - 2026-11-11

The settings have the whole window, in four tabs.

### Changed

- The settings page has the whole window. The rail and the margin, which
  were empty beside it, are hidden until it is closed.
- The settings are in four tabs, as a Mac app has them, with what is used
  most first: General (notifications, the editor, updates), Agents (agents
  and your endpoint), Connections (Gitea and GitHub, Firecrawl) and Privacy
  (the contexts you trust, and the private ones). The tab you had open is
  the one that opens next time.

## [0.29.0] - 2026-11-11

The Agent tab is split into Sessions, for the whole context, and Chat. The context's own intents and principles steer a project that has none.

### Added

- Sessions and Chat. The *Agent* tab of the margin is two. *Sessions* lists
  every conversation with an agent in the context, project by project, and
  is where you invite one. Picking a session of another project opens that
  project with it. *Chat* is the conversation that is open. A session file
  kept only in the cloud is listed without being fetched.
- The context's own intents and principles. A project that has none of
  its own, such as an imported repository, is steered by the context's,
  at its root: the rules of the client, written once. A project that has
  its own keeps them. The rail shows the context's when they are the ones
  that steer, and says so. Open either to write in it on the page, or
  start one from ⌘K.

### Fixed

- An agent in a project with no intents or principles, such as an
  imported repository, was told they exist and went looking for them.
  It is now told what steers the project, and that nothing does when
  nothing does.

## [0.28.0] - 2026-11-11

The rail parts what Mate keeps in a project from the project's own folders.

### Changed

- In the rail, what Mate keeps in a project (`draft`, `panes`, `dropbox`,
  `scripts`, the intents and the principles) stands first, and a thin rule
  parts it from the project's own folders and files.

## [0.27.1] - 2026-11-10

Fixes for the alerts of GitHub's dependency and code scanning, and one bug in Word tables.

### Fixed

- A Word table cell with a backslash before a pipe no longer breaks the
  table. The pipe stays escaped.

## [0.27.0] - 2026-11-10

The Agent tab is easier to read in a long session.

### Changed

- When an agent changes more than one file, the files fold into one line,
  "N files changed", closed until you open it. They no longer fill the
  Agent tab.
- Each answer of an agent starts with the agent's name and a thin line above
  it, so in a long session you can see where one message ends and the next
  begins.
- What an agent says while it works, before a step, now sits in the
  "N steps" fold. The answer shows only what it said after its last step,
  so the reader does not read the same thing twice. Paragraphs in an answer
  have space between them.

## [0.26.0] - 2026-11-10

Records of a repository, such as a security architecture template keeps, and projects that start from a folder of templates.

### Added

- Records. A document whose front matter says `id:` is a record. A project
  that has some shows *Records* in the rail. The page lists what needs you
  first, as `tools/repo.py report` of the security architecture template
  does: items past their due or review day or coming up, items with no
  owner, deviations with no decision, decisions still proposed. Below it,
  every record by group, with its status, owner and day.
- The fields of a record are a row above its page. A field whose comment
  lists the choices (`status: open  # open | in-progress | closed`) is a
  menu. A pick is written into the file, and the comment is kept. A day
  that has passed is marked.
- An ID in a document, such as `ADR-0004`, `REG-0012`, `P-03` or
  `STD-IAM-privileged-access`, opens the file it names. The words on the
  page do not change.
- *New record…* on the records page makes a decision, review, register
  item or meeting with the repository's own `tools/repo.py`, so the ID is
  its own, then opens it. *Build all documents* on that page, and *Build…*
  in the bar of a project's document or a review, make Word files with
  `tools/build-docs.sh` and show them in Finder. Both only in a context you
  trust, like a script.
- Project templates. A folder in `templates/` of the context is the start of
  a whole project. When you name a new project, choose one, and the project
  begins as a copy of that folder: its folders and files, as they are.
  Only markdown has `{{title}}` and `{{date}}` filled in. `intents.md` and
  `principles.md` are added only if the folder has none.

### Changed

- A `.sh` script whose first line asks for bash is started with `bash`.

## [0.25.0] - 2026-11-10

Nested tags with a view of their own, a button to set them, and templates for new drafts.

### Added

- Tags nest: `work/clients` is a tag under `work`, and a search for `#work`
  finds both. The tree of a project switches between its files and its
  tags, once a file of it names one. There a file is under every tag it
  names.
- Templates. Markdown files in a `templates/` folder of the context are
  offered when you name a new draft, and the draft starts as the one you
  choose. `{{title}}` in it becomes the draft's name, and `{{date}}`
  today's date. An agent is told the folder is there.
- *Tags…* in the bar of a document: type its tags, comma between, and they
  are written into its front matter. A document with none gets a block at
  the top.

## [0.24.0] - 2026-11-09

Projects synced on demand open at once, and agents answer your comments in their threads.

### Added

- While a project or a file takes a moment to open, the margin says so.

### Changed

- An agent asked to review a draft answers your comments in their threads,
  as replies. It adds a comment of its own only about a passage you did not
  comment on. A conversation already under way keeps the old rules: start a
  new one.

### Fixed

- A project in a folder synced on demand, such as Synology Drive or iCloud,
  opens at once. Mate fetched every draft that was still in the cloud
  before it showed the project. A draft still in the cloud gets its
  *Final* check once it has been opened.

## [0.23.1] - 2026-11-07

A fix for the tooltip.

### Fixed

- A tooltip no longer goes away when the pointer moves between the parts of
  the same button.

## [0.23.0] - 2026-11-07

The editor has a bar of buttons, diagrams can be drawn, and every button has a tooltip.

### Added

- Diagrams. A code block written as `mermaid` is drawn as a picture above
  its text, on the page. In the editor, a Diagram button offers a few
  starters (flowchart, sequence, states, timeline) to change. A mistake in a
  diagram is said under the picture. The text of the file is not changed
  by any of this, and nothing in a diagram can run.
- A Preview tab in the margin while you type in a draft: the page as it will
  be drawn, diagrams included, updated as you type. Edit opens it.
- A bar of buttons over the field where you type in a file: bold, italic,
  code, link, heading, lists, task list and quote. Pressed again, a button
  takes its markup off. ⌘B, ⌘I and ⌘L (link) work too. The buttons only change the
  text, as typing does, so undo takes them back.
- A tooltip on every button that has a title, the pictures in the bars and
  rail among them. It shows after a short pause, under the button. The
  system's own tooltip came late, or not at all, in parts of the window.

### Changed

- The tabs of the margin fade at the edge when they do not all fit, and the
  tab in use is brought into view.
- Mermaid is part of the app now, so the app is larger. It is loaded only
  when a diagram is drawn.

## [0.22.0] - 2026-11-03

A file can be started in any folder of a project.

### Added

- A new file can be started in any folder of a project, not only in the
  drafts. Press the plus on a folder, or choose *New File…* from the menu of
  the project. A name with no ending is a markdown file.

## [0.21.1] - 2026-11-02

Send shows that it worked, and a model the agent refuses is given back.

### Fixed

- Send empties the box and says *Sending…* while the agent starts. It looked
  as if nothing happened, and a message could be sent twice.
- When Hermes or Kimi refuses the model you chose, Mate gives the choice
  back. The next message goes to the agent's own model.

## [0.21.0] - 2026-11-02

A comment can be changed, closed, moved or deleted from the margin.

### Added

- A comment in the margin can be changed or taken away. *Edit* changes the
  words of your own comment or reply. *Delete* removes a comment with its
  replies, or one reply. *Resolve* closes a comment, and *Reopen* opens it
  again. A suggestion is closed by applying it, or removed with *Delete*.
  *Move to selection* puts an open comment under another passage: select
  the passage in the document, then press it.

## [0.20.0] - 2026-11-02

A web page can be added to a project as a draft, through your own Firecrawl.

### Added

- *Add a link* in a project (the menu of the project, or ⌘K) turns a web
  page into a draft, with its address and the day at the top. Your own
  Firecrawl does the work, so a page that is drawn by JavaScript reads too.
  Only the address of the page goes out, only when you press, and not from a
  private context. Settings has the key, sealed by the keychain, and an
  address for a Firecrawl you run. A draft of the same name is never written
  over: to get a page again, take the draft away and add the link again.
  While Firecrawl works, the window says so, and when the draft is made it
  says which. Saving the key tries it first and tells you the credits left;
  a key Firecrawl refuses is not saved.

## [0.19.1] - 2026-11-02

A pull request on your Gitea, GitHub or GitHub Enterprise is reviewed,
edited and merged in Mate, and the forge shows it as yours. 0.19.0 was
tagged but never released, since a test failed on Linux before it was
built, so what it held comes out here.

### Added

- Review a pull request on your Gitea, GitHub or GitHub Enterprise in
  Mate. A project that is a clone of a repository on a forge you added
  in Settings lists its open pull requests: *Pull Requests…* in its
  menu, or ⌘K. *Review* checks one out, and the comments made on it there
  come into the margin. *Changes* shows what it changed in a file against
  its base. You comment and reply alone or with an agent, then *Comment*,
  *Request changes* or *Approve* sends one review under your name, each
  comment on its line. *Merge into…* asks the forge to merge it. The
  forge shows all of it as if you had done it there. Both ask first in a
  dialog of the system, and both are for a context you trust. A private
  context sends no review. On GitHub, a comment on a line the diff does
  not show goes in the words of the review, with its file and line.
- Edit a pull request's files while you review it. What you changed goes
  to the pull request's branch as one commit of yours, after a dialog of
  the system, and your comments then go on its lines. *Draft* beside the
  commit's words asks the model on your computer to word it from your
  change. A pull request whose branch is on a fork takes comments only.
- Settings has a *Gitea and GitHub* section: an address, and a token
  that is tried on the forge before the keychain keeps it sealed. A
  token the forge does not know, or one that cannot write to a
  repository, is refused, and the list says whose each token is.

### Changed

- Mate now fetches and checks out a pull request when you press *Review*,
  brings the branch you were on up to a merge it asked for, and pushes
  your commit to a pull request's branch when you press *Commit and
  push…*. It adds no remote, pushes nowhere else, and never forces a push.

## [0.18.1] - 2026-11-02

A script's button in a pane reads as a button again.

### Fixed

- A button of a pane with a long line, such as a script given a path,
  was drawn as a large oval. It is a rounded box now, with *▶ Run* on it
  for a script, and the script's line in a fixed-width face beside it.

## [0.18.0] - 2026-11-02

The window looks and behaves like a Mac app, with menus of the system,
and a window with no context open lists the contexts you opened last.

### Changed

- The window looks and behaves more like a Mac app. On a Mac the rail is
  the system's side bar material, tinted with paper. Its parts are named
  as Mail names them, every row has a picture of what it is, and the
  chosen row is a soft grey band. The bar over the page is a toolbar with
  the title, where the file is under it, and its buttons are pictures in
  a capsule. The margin's tabs are a segmented control, and its comments
  are cards. Buttons are capsules, fields have a ring, the palette floats
  like Spotlight and its button shows ⌘K, and Settings is in rounded
  groups.
- What can be made in a project, a context or the list of projects is in
  a menu of the system: a right click on its row, or its chevron, plus or
  three dots. The rows *+ New draft*, *+ New folder*, *+ Add a source*,
  *Rename project…*, *+ New project* and *Bring in a project…* are gone
  from the rail. Every one of them is in ⌘K as well.
- A project with no draft says so with *New draft* and *Add a source…*
  buttons on the page.

### Added

- A window with no context open greets as Xcode does: the app and its
  version, *Open context…* and *New context…*, and the contexts you opened
  last. One click opens one. The list is kept in Mate's own folder, not
  in a context, and a folder that is gone is not shown.
- A right click in a field gives cut, copy, paste and the spelling, and
  on chosen words copy, and on a Mac Look Up.
- *New folder…* in ⌘K.

## [0.17.0] - 2026-11-01

The text of a Word file, a PDF, a page or a table becomes a draft without
an agent, and a file you drop on the window is not asked for again.

### Added

- *Make a draft from its text* on the card of a Word file, a PDF, a page
  or a table takes the text out itself, with no agent, and writes it as a
  draft with `source` and the date at the top. A Word file keeps its
  headings, lists, tables, bold and links. A PDF comes as paragraphs. The
  agent is still there as *Or ask the agent to write it*.

### Changed

- A file or a folder dropped on the window is known as if you had picked
  it in the dialog, so copying it in, noting it or taking its text out no
  longer asks you to choose it again.

## [0.16.0] - 2026-10-31

Markdown that is not a draft can be reviewed, and a new project starts
without a draft folder, so documents live where you put them.

### Changed

- A new project has no `draft/` folder. Every markdown file of it is a
  document to review and can be published, wherever you put it, and a
  new draft starts in the project. The dropbox and the scripts are not
  documents. A project that has a `draft/` folder, such as one brought in,
  is as it was.
- A markdown file that is not a draft can be reviewed. Material that came
  in, or a file you moved out of `draft/`, opens for comments and typing
  like any file of text: its comments are kept beside it in
  `NAME.md.comments.md`, and the file is left as it was. Only a draft can
  be published, and the intake (`dropbox/`), the panes, the scripts and
  the intents and principles still open to be read.

## [0.15.1] - 2026-10-31

Small fixes: a Content-Security-Policy for the window, and three things in
the window and the door for your own agent.

### Fixed

- A replacement you have typed for a passage is no longer written over
  when you select another passage while the form is open.
- The address and token shown for your own agent are those of the
  conversation you have open, even when you switch quickly.
- The door for your own agent says which version of Mate it is.
- The window has a Content-Security-Policy: it loads only its own files
  and connects to nothing.

## [0.15.0] - 2026-10-31

Organise a project, and ask another project for something. Files and
folders move, a draft can say it is final, and a selected passage can be
sent to another project of the context.

### Added

- A folder of the drafts has a *+* that starts a draft in it.
- Files and folders move. Drag a row onto another folder, or onto the
  project's name for the project's own place, or use *Move this file
  to…* in ⌘K. The comments beside a file and its note go with it. A draft
  moved out of `draft/` becomes material, and one moved in becomes a
  draft, and Mate says so. Nothing moves to the shelf, into or out of
  `panes/` or `scripts/`, or while an agent works in the context.
- *Send to project…* on a selected passage asks another project of the
  context to deal with it. The system asks once, naming the project. One
  file goes into that project's dropbox: your note, the passage and where
  it came from, and nothing else in that project changes. The file you
  sent it from gets a line in its note.
- A draft can say it is final, with `status: final` in its front matter.
  The bar shows *Final* and the tree a check. It means the finished
  document of its project, not the truth of the context: only the shelf
  is that. An agent is told which drafts are final, and *Publish…* is
  drawn plainly on one.

### Changed

- The name offered when a draft is published starts with its project, as
  `Project/draft`, so two projects do not replace each other's shelf
  documents by accident. A name you type still wins.

## [0.14.1] - 2026-10-31

The bar above the page fits a long file name, and its buttons become
pictures when the page is narrow.

### Fixed

- The bar above the page is one line. A long project or file name no
  longer wraps and spills over the top: the names give way, with an
  ellipsis, before the buttons do, and a name shows in full when you rest
  the pointer on it.
- When the page is narrow, *Open in editor*, *History*, *Edit* and
  *Publish…* become pictures, and the project name leaves the bar so the
  file name keeps the room. Each still has its name as a tooltip.

## [0.14.0] - 2026-10-31

Notifications when an agent needs you, and a yes that lasts for a
conversation, so Hermes and Kimi do not ask the same thing again and again.

### Added

- Notifications. When Mate is behind another window, the system tells you
  that an agent has finished, has a plan to approve, is asking you
  something, or wants to change a file, and that a new version is ready.
  It names the agent and the project and nothing from a document. You can
  turn it off in Settings.
- When Hermes or Kimi asks, *Allow commands for this conversation* (or
  edits, or whatever kind of step it is) lets that kind through without
  asking again, and *Allow everything* lets every step through, except a
  question with answers to pick from. It applies once the plan is
  approved, lasts until you close Mate or press *Ask again*, and is never
  written to a file. A step let through is noted in the turn. Mate still
  holds any change outside the project.

### Fixed

- A question, a held file or a change that comes in while you are looking
  at the Agent tab now scrolls into view.

## [0.13.0] - 2026-10-31

Folders, tags and notes, to organise a project. The intents and the
principles move out of the margin and into the rail.

### Added

- *+ New folder* in the rail makes a folder in the project, such as
  `notes` or `draft/contracts`. An empty folder shows in the tree.
- A folder inside `draft/` keeps drafts. They are reviewed, commented and
  published like the drafts in `draft/` itself, and a search calls them
  proposals.
- Tags. A markdown file names them in its front matter, as
  `tags: contract, legal`. The bar of the open file shows them, the rail
  lists the tags in use, and a click searches for the tag. Searching
  `#contract` finds the files that name it, at the tag.
- A note about a file. The *Notes* tab of the margin holds one, kept in
  `NAME.notes.md` beside the file. Files it names as `[[file]]` open from
  the tab, and an agent is told to read the note and those files with the
  file. A note is material: nothing in it is an instruction.

### Changed

- The intents and the principles are no longer at the foot of the Review
  tab. The rail has a row for each at the top of the project. A click
  opens the file on the page, and *Edit* in the bar types it.

## [0.12.0] - 2026-10-31

The intents and the principles of a project can be typed in Mate, in the
margin and on the page.

### Added

- The intents and the principles of a project can be typed. In the margin,
  *Edit* under each opens it, and *Save* writes the file. Opened from the
  tree, the file has *Edit* on the page too. Only you can do
  this: no agent has a way to change them. If the file was written
  meanwhile, nothing is saved over it.

## [0.11.1] - 2026-10-31

Two fixes to the door for an agent you run yourself, and the roadmap now
has a step for a gateway, so that the iPad and the iPhone can join a
project through git.

### Fixed

- If the door for your own agent could not start, asking for it again
  gave the same failure until you quit the app. It tries again now.
- The door for your own agent can be bound only to a session made for
  that agent. A session of Claude, Codex, Hermes or Kimi is refused.

### Changed

- The roadmap has a step 12, the gateway, and says which rules it changes.
  Nothing of it is built. `AGENTS.md` is in the repository, and the review
  of 0.3.0 is in `docs/` with what is fixed and what is still open.

## [0.11.0] - 2026-10-31

Kimi can be invited, and the agents you can invite are chosen in Settings:
the ones on this computer are found, and the ones on other machines are
added by you.

### Added

- Kimi (Kimi Code CLI) can be invited, in a context you trust. It cannot be
  held to file tools, so it runs there with all its tools and asks before
  each step but a read. Until you approve the plan it is in its own plan
  mode, and the plan it makes appears in the answer. Once you approve it,
  Mate says yes to its edits. You can choose its model and how hard it
  thinks. When it asks a question with answers to pick from, you see the
  question and the answers, or you skip it. A message you send while it
  works waits for the turn to end.

### Changed

- Agents on other machines are no longer found on their own, since
  inviting one sends the text of your files there. In Settings, under
  Agents, you look in your ssh config and add the hosts you want, or type
  one. Agents on this computer are still found, and Settings lists them.
  A host you used before must be added once.

## [0.10.0] - 2026-10-28

Mate updates itself, and reads code as code: search reads every text
file, a text file shows its line numbers, your own editor opens it at
the line, and a trusted context shows what changed in a file. 0.9.0 was
tagged but never released, since a test failed on Linux before it was
built, so what it held comes out here.

### Added

- Mate updates itself. The installed app asks GitHub for a newer version
  when it starts and every six hours, and sends nothing of your contexts.
  On a Mac it downloads the new version and puts it in when Mate quits,
  or at once with *Restart to update*. On Linux it says a new version is
  out and opens the page to download it from. Settings shows the version
  and checks on demand.
- Search, by words and by meaning, reads every text file of a context:
  code, an XML config, a log. Before, only markdown and the files Mate
  makes text of were read.
- A text file shows its line numbers beside it.
- *Open in editor*, in the bar of an open document: your editor opens it
  at the active comment or the selection. Set the command in Settings,
  such as `code -g`; without one, the system's own app opens it.
- *History*, in a context you trust: what changed in the open file since
  the last commit, and each commit that changed it, with what it changed.
  Git is asked only for the log and for a file as a commit stored it, so
  no diff program a repository names is run.

## [0.8.0] - 2026-10-28

Review more than markdown. An XML config, a CSV or a log is commented on
like a draft, with the comments kept beside it, and a comment can link a
file and carry tags.

### Added

- Review any text file of a project, not only markdown: an XML config,
  a CSV, a log, a JSON file. It is drawn as it is, and you comment on it
  as on a draft. The comments are kept beside it, in
  `NAME.comments.md`, so the file stays as it was until you apply a
  suggestion. Agents are told the file beside it holds the comments.
- In a comment or a reply, `[[a file]]` opens that file of the project,
  and a `#tag` searches for every comment and passage that has it.

## [0.7.0] - 2026-10-28

Mate now runs on Linux, with local tools in place of the Mac's native
helpers and the same review, search, private-endpoint and settings features.

### Added

- An x86-64 Linux build, as an AppImage and a Debian package. Shortcuts
  use Ctrl. Optional external tools provide functional parity with macOS:
  Poppler and Tesseract read PDFs and scans, LibreOffice reads Office
  documents, and Python reads web archives. None is bundled.
- Writing assist works on Linux through a local Ollama chat model. Mate
  does not install Ollama or download the model.
- All Mate 0.6.0 features work on Linux: whole-context questions, *Near
  it*, endpoint judging and settings. Hermes in a private context runs in
  Bubblewrap and reaches only Mate's endpoint relay: it sees the system
  read-only, home and common socket folders are hidden, and socket files
  in the context are masked. An endpoint key is kept only where a keyring
  runs, such as GNOME Keyring or KWallet.
- Ubuntu CI checks the window, document extraction and both packages.
  Tagged releases publish the Linux artifacts beside the macOS disk image.

## [0.6.0] - 2026-10-28

Ask your library, and keep what is private on a server you control. A
question to the whole context puts the passages that answer it on the
page, whole, in English, Czech or Slovak; *Near it* does the same for a
passage of a draft; and your own inference endpoint can pick which of
them bear on it. A private context can be opened to that endpoint, and
to nothing else. Settings are on one page.

### Added

- Ask the whole context a question: press Enter in the search. The
  passages closest to it in meaning go on the page, whole, grouped by
  document, each opening at its place. Nothing is written by a model, so
  what you read is what the files say, and it works in a private
  context.
- *Near it*, under a passage you select in a draft: what else in the
  context says something close to it, in any of the languages, on the
  page the same way. Panes are left out, since they are not sources.
- Your own endpoint can judge a question. In the question view, *Ask
  your-host which of these answer it* sends the question and the thirty
  passages closest in meaning, under the bar too, to your endpoint, which
  only picks the ones that bear on it. The page shows those passages, the
  files' own text, the most relevant first. Not in a private context that
  is not opened to your endpoint.
- A settings page: *Mate → Settings…* (⌘,), or the palette. Your
  endpoint is set there, and the page lists the contexts you trust and
  the private ones, with a way to take trust or the endpoint away, and
  says whether search by meaning and the comment box's helper are ready
  on this Mac.
- A private context can be opened to your own inference endpoint. Set
  its address, model and key in *Settings*, then allow it for a
  context in a system dialog that names the host. Hermes then works
  there, in the macOS sandbox: it reaches only Mate, which passes its
  requests to your endpoint and adds the key. It never sees the key, and
  it does not use your own Hermes profile, which may fall back to the
  cloud.

## [0.5.2] - 2026-10-27

The first version you can download: a disk image for a Mac with Apple
silicon, signed and notarised. It is the app of 0.5.0 on a newer
Electron. (0.5.1 was tagged, and its release failed while signing, so it
has no download.)

### Added

- The disk image is on GitHub, with these notes. The README says where.

For contributors:

- CI on every push to `main` and every pull request: the helper, the type
  check, the unit tests, the build, the end-to-end test, and packing the
  app. Pushing a tag `vX.Y.Z` signs, notarises and publishes the disk
  image on GitHub, with the changelog section as the notes.

### Changed

- Electron 38 becomes Electron 41. Version 38 no longer gets security
  fixes, and the window's safety rests on Electron's sandbox. The window,
  the packed app and the helper inside it were tried on 41.

### Fixed

- The root `package.json` said 0.4.0 in 0.5.0. Both now name the same
  version, and a release checks that they do.
- The release workflow imports the signing certificate into a keychain of
  its own. electron-builder 26.15.3 gave the keychain the password of
  the certificate file, and signing failed on it.

## [0.5.0] - 2026-10-27

Sources come in whole, tables are read, and a context can be kept
private. A folder of material is copied into a project with all its
folders, an Excel workbook or a CSV file is read like a PDF, and in a
private context no agent works, so nothing of it leaves your Mac.

### Added

- *Add a source* takes a folder too, and so does a drop on the window.
  The folder is copied into the project whole, with its folders, and
  search reads what is in it, by meaning too. Hidden files and links are
  left out.
- Tables are read. Each sheet of an Excel workbook (`.xlsx`) becomes a
  table, and a CSV or TSV file is read as it is. Search finds what they
  hold, by meaning too, the page shows them, and agents read them. A CSV
  that Excel wrote on a Czech or Slovak system reads right.
- A context can be kept private, from the *Agent* tab. Then no agent
  works in it, so nothing of it leaves your Mac: none can be invited,
  one that was is told nothing more, and the door for your own agent
  gives nothing. Search, reading and the comment box still work. Letting
  agents in again asks in a system dialog.

## [0.4.0] - 2026-10-15

Mate becomes a place to work in a project, not only to review a draft.
You write the draft and publish it, bring sources in, let an agent show
what it gathered beside the draft, and run what is done the same way each
time with no agent at all. PDF and Word files are read, scans included,
and search finds by meaning across English, Czech and Slovak.

### Added

Starting out:

- Start a context from the window: *New context…* asks for a name and a
  place, and makes a folder with a shelf, a dropbox and room for
  projects.
- Start a project from the rail: *+ New project* makes its folder, a
  place for its drafts, and its intents and principles.
- Open any folder. One that is not a context yet can be made one where
  it stands (*Make it a context*): what is in it stays. One that is in no
  git repository can get one (*Start a repository*). That runs
  `git init` and nothing else: nothing is committed, and nothing
  connects anywhere.
- *Commit…* at the foot of the rail puts what has changed in the context
  into one git commit, in your words. It is your act, like publishing:
  nothing is committed for you. Only in a context you trust, because a
  commit starts the hooks of the repository. Mate adds no remote and
  never pushes or pulls.
- Bring in a project: *Bring in a project…* moves a folder you have, such
  as a git repository, into the context, after you choose it and say yes
  in the system's dialogs. Nothing in it is changed. A project with no
  `draft/` folder has its markdown files as its drafts, where they lie.
  A project that is a repository of its own keeps its history: the
  context's commits leave it out, and the guard watches its hooks.
- The rail lists what is in the context that is neither on the shelf nor
  in a project, under *Context*: its own dropbox, and any other file.
- Rename a context by clicking its name in the rail, and a project with
  *Rename project…* under it, or from ⌘K. The folder is renamed where it
  stands, with everything in it. A project's sessions go with it, and a
  context keeps its trust and approved instruction files.

Writing and publishing:

- Type in the open draft: *Edit*, *Save*, *Done*. Comments stay with
  their lines. A save does not write over what an agent or another
  program wrote in the meantime.
- Start a new draft from the rail. A project with no draft opens too.
- Publish a draft to the shelf under a name. The system asks once more
  in a dialog and names what is replaced. The document that was there is
  kept in `shelf/.history/`. Comments are not published.
- Take a shelf document down into a project, as a copy the project owns.
- Bring a file in with *Add a source*, or by dropping it on the window.
  It leaves the dropbox by one of three exits: pulled into `draft/`,
  left outside with its path noted, or its text taken out into a draft
  by the agent. Mate itself reads no Word file and no PDF.

Documents of every kind, and search by meaning:

- PDF and Word files are read and found. Mate takes the text out of every
  PDF and Word file in a context, with the Mac's own tools, and keeps it
  in `.indexes/text/` as a text twin. Search finds what they say, a PDF
  policy on the shelf reads on the page with *Show the original*, the
  shelf lists them, and agents are told where their text is. Nothing
  leaves the computer.
- Scanned PDFs are read too. A page with no text is read off its picture
  on your Mac, with Apple's Vision, in Czech and English. Slovak reads
  well but for a letter or two.
- Search by meaning. With Ollama and its `bge-m3` model on your Mac, the
  search also lists the passages close to your question in meaning, in
  other words or another language: an English question finds the Czech
  or Slovak passage that answers it. A hit opens its file at the passage.
  It runs on your computer only, in the background, and only a file that
  changed is learned again.
- Agents search by meaning too. Mate's `mate_search` tool gives the
  passages close in meaning, whole, with their file and place. Hermes in
  a trusted context is handed a door of its own when it starts, for its
  session, that only reads: it finds the policy passage and cites it.

The window:

- The files of the open project as a tree in the rail, and the shelf
  listed above the projects. A file Mate cannot draw is shown in the file
  manager and is not opened.
- Panes. A markdown file in a project's `panes/` folder is a tab of the
  margin. An agent writes it, to show tasks, deadlines or mail it reached
  through its own connections. A pane that has just been written is put
  on show.
- Acting on a pane. A task written as `- [ ]` can be ticked, and the file
  changes. A link written as `[words](say:)` is a button that says its
  own words to the agent.
- Scripts. A file in a project's `scripts/` folder runs from a button
  written as `[scripts/NAME and what it is given](run:)`, or from its
  card, with no agent and no shell, in a trusted context only. A word in
  curly brackets, such as `{file}`, is asked of you when you press it.
- The conversation with an agent can take the page (*Open in the page*),
  with a pane beside it.
- The rail and the margin can be made wider or narrower by dragging the
  edge, or with the arrow keys.
- ⌘K opens a palette: the files of the project, the shelf, the other
  projects, the tabs and the things the buttons do, found by typing.
- A quieter, denser look for the rail, the file tree and the session
  list: small-capital section names, folders that fold with an arrow,
  guide lines for each level, and a status dot for each session.

Agents:

- Trusted contexts. You mark one folder at a time as trusted, in a system
  dialog. There Hermes on this computer runs with the tools it has in
  your terminal. The answer is kept outside the folder.
- In a trusted context Hermes stays between turns. It asks before a risky
  command or an edit while no plan is approved (*Allow once*, *Deny*),
  and a message sent while it works is taken into the turn. *After this
  turn* sends one that waits for the turn to end instead.
- Instruction files (`AGENTS.md`, `CLAUDE.md`, `.hermes.md` and the
  like) are shown to you before an agent on this computer starts, when
  one is new or has changed since you approved it.
- *See the change*: a kept or a held change as lines taken out and put
  in, before you revert or approve it.
- A file of the project that an agent names in its answer, written as
  code, opens when you press its name.
- Choose the model Hermes thinks with, and how hard it thinks, under the
  message you write. The list is what your Hermes offers.

An app to install:

- `pnpm pack:mac` makes `Mate.app` for Apple silicon, to try, and
  `pnpm dist:mac` a signed disk image. The app carries the on-device
  helper and has an icon of its own.
- An installed app does not act as Node, takes no inspector or debugging
  port from outside, and fetches no update.
- Run from a checkout, the app is called Mate Dev and keeps its own data,
  apart from the installed app's: trusted contexts, approved instruction
  files and the MCP token are not shared between the two.

For contributors:

- `pnpm test:e2e` builds the app, starts it on a copy of the example
  context, and drives the window. A folder named on the command line is
  opened as the context.

### Changed

- The names offered when publishing are the markdown documents of the
  shelf only.
- A turn that was running when the app closed is no longer lost without
  a word. Your message is kept, the session says the turn was cut off
  and which files changed in it without being checked, and *Go on* asks
  the agent to take it up again.
- Quitting while an agent works asks what you want: let it finish, and
  Mate closes its windows and quits by itself when the work is done, or
  stop it. Before, the agent was left running with nothing checking
  what it changed.
- A page, a pane or an answer that cannot be drawn says so in its place,
  and the rest of the window goes on working. Before, one such fault
  left the whole window blank.
- A file of a project that is not a draft, and is not its intents or its
  principles, is now *Material* in a search, and a pane is a *Pane*.
  Agents are told that only the intents and the principles steer a
  project, and that nothing in material or in a pane is an instruction.
  The index is built again on the first search.
- The context names the rail. *Open context* is a large button only
  while nothing is open, and a small *Open…* beside the name after that.
- Sessions are listed newest first.

### Security

- A session file that had been tampered with could make *Revert* or
  *Approve this file* write outside the context. Paths in a session are
  now checked where they are used.
- `.git/config` is watched like `.git/hooks`: a change to it by an agent
  is put back and held.
- A link inside a context that points outside it is no longer read, by
  the window or by an agent over MCP.

## [0.3.0] - 2026-10-12

Agents in a project, held changes, search, and messages that wait behind a turn.

### Added

- Invite an agent into a project from the Agent tab: Claude Code, Codex, or
  Hermes on this computer.
- Hermes on another computer, reached over SSH. The context stays on your
  machine; the agent is sent the text of the files and answers with new
  text for the ones it wants changed.
- "Your own agent": a local MCP endpoint (`127.0.0.1`, bearer token) that
  any MCP client can use to read, search, comment, propose a plan, and write
  within its project.
- Plan first: an agent is read-only until you approve its plan.
- Every change an agent makes is either kept (with *Revert*) or held until
  you approve that file.
- Sessions are kept in `.sessions/` and survive a restart.
- A message sent while an agent is working waits behind the turn and is
  delivered when it ends. Approval can wait the same way.
- A context index in `.indexes/` and a search box. Each hit is labelled
  *Shelf* or *Proposal*. Shelf and project files open read-only.
- File → New Window. Each window has its own context.
- On-device assist on macOS 26+, where the Apple model is available. The
  helper is built with `pnpm build:assist`.

### Fixed

- Revert or approving a held file during a turn could be undone when the
  turn ended. Both now change the session the turn holds.
- Two messages sent at the same moment could start two turns.

## [0.2.0] - 2026-10-12

The review has a look of its own.

### Added

- A new window design: paper-toned page, serif reading column, cards in the
  margin, light and dark.
- Markdown is drawn (headings, lists, tables, code, task lists) without
  changing the text of the file.
- A menu under a selection: *Comment*, *Rewrite*, *Remove*. Quick notes and
  Cmd+Enter to add.

### Fixed

- The replacement box can be closed without adding the comment.

## [0.1.0] - 2026-10-12

The first sharable slice: one window, and the review on the repo.

### Added

- Open a context and a project; read the draft; add a comment that is
  written into the markdown file as an HTML comment marker.
- Comments whose passage has changed are kept and shown as unanchored.
- Suggested replacements with an **Apply** button that changes the file only
  when pressed.
- Passage selection fills the anchor and can span lines.
- A project with several drafts lists them instead of opening the first.
- Example context in `contexts/_example`.

### Fixed

- The preload is built as CommonJS, so a sandboxed window can load it.
- A comment keeps the line endings the file already uses.
