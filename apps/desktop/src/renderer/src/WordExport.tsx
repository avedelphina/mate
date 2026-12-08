import { useEffect, useRef, useState } from 'react'
import type { Thread, WordNews } from '../../shared/comments'

export type WordList = { original: string; news: WordNews[] }

const count = (n: number) => `${n} ${n === 1 ? 'reply' : 'replies'}`

/** What goes into the copy of the Word file, for the reader to pick. A private comment starts unticked. */
export function WordExport(props: { list: WordList; comments: Thread[]; onClose: () => void; onExport: (ids: string[], name: string) => void }) {
  const { list, comments, onClose, onExport } = props
  const box = useRef<HTMLDialogElement>(null)
  const rows = list.news.flatMap((each) => {
    const comment = comments.find((one) => one.id === each.id)
    return comment ? [{ ...each, comment }] : []
  })
  const [picked, setPicked] = useState(() => new Set(rows.filter((row) => !row.comment.private).map((row) => row.id)))
  const [name, setName] = useState(() => localStorage.getItem('mate.wordName') ?? '')
  // Word wants a name where Mate says "you".
  const nameless = rows.some((row) => picked.has(row.id) && [row.comment.author, ...row.replies.map((reply) => reply.author)].includes('you'))
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal()
  }, [])
  return (
    <dialog ref={box} className="whatsnew wordout" aria-label="Export comments to Word" onClose={onClose}>
      <h2>Export comments to Word</h2>
      <p className="meta">A copy of {list.original} gets what you tick. The comments it already has stay as they are.</p>
      {rows.length === 0 ? (
        <p>Nothing to add: the file has all of these comments.</p>
      ) : (
        <div className="notes">
          <label className="all">
            <input type="checkbox" checked={picked.size === rows.length} onChange={(event) => setPicked(new Set(event.target.checked ? rows.map((row) => row.id) : []))} />
            All
          </label>
          {rows.map((row) => (
            <label key={row.id}>
              <input
                type="checkbox"
                checked={picked.has(row.id)}
                onChange={(event) => {
                  const next = new Set(picked)
                  if (event.target.checked) next.add(row.id)
                  else next.delete(row.id)
                  setPicked(next)
                }}
              />
              <span>
                <span className="meta">
                  {row.comment.author}
                  {row.comment.private && ' · private'}
                  {row.known
                    ? [row.replies.length > 0 && ` · ${count(row.replies.length)}`, row.state !== null && (row.state ? ' · resolved' : ' · open again')]
                    : [row.replies.length > 0 && ` · ${count(row.replies.length)}`, row.state && ' · resolved']}
                </span>
                <q>{row.comment.anchor}</q>
                {row.known ? row.replies.map((reply, n) => <span key={n}>↳ {reply.text}</span>) : <span>{row.comment.text || row.comment.suggestion}</span>}
              </span>
            </label>
          ))}
        </div>
      )}
      <form
        className="end"
        onSubmit={(event) => {
          event.preventDefault()
          localStorage.setItem('mate.wordName', name.trim())
          onExport([...picked], name.trim())
        }}
      >
        {nameless && <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name in Word" aria-label="Your name in Word" required />}
        <button type="button" className="quiet" onClick={onClose}>
          {rows.length === 0 ? 'Close' : 'Cancel'}
        </button>
        {rows.length > 0 && <button className="primary" disabled={picked.size === 0}>Export…</button>}
      </form>
    </dialog>
  )
}
