import { useEffect, useRef, useState } from 'react'

type Page = { pages: number; data: string; mimeType: string }

/** One page, asked for when it comes near the window. */
function Sheet({ path, number, first }: { path: string; number: number; first?: Page }) {
  const [page, setPage] = useState<Page | null>(first ?? null)
  const [failed, setFailed] = useState(false)
  const place = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (page || !place.current) return
    let current = true
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        seen.disconnect()
        window.mate.readPage(path, number).then((next) => current && setPage(next), () => current && setFailed(true))
      },
      { rootMargin: '800px' }
    )
    seen.observe(place.current)
    return () => {
      current = false
      seen.disconnect()
    }
  }, [path, number, page])
  return (
    <div ref={place} className="sheet">
      {page && <img src={`data:${page.mimeType};base64,${page.data}`} alt={`Page ${number}`} />}
      {failed && <p className="meta">Page {number} could not be drawn.</p>}
    </div>
  )
}

/** A document as it is laid out: pictures of its pages. Searching, selecting and comments are in its text. */
export function Pages({ path }: { path: string }) {
  const [first, setFirst] = useState<Page | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    window.mate.readPage(path, 1).then(
      (page) => current && setFirst(page),
      (caught: Error) => current && setError(caught.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
    )
    return () => {
      current = false
    }
  }, [path])
  return (
    <div className="page sheets">
      {error ? (
        <p className="meta" role="alert">{error}</p>
      ) : !first ? (
        <p className="meta">Drawing the pages…</p>
      ) : (
        Array.from({ length: first.pages }, (_, at) => <Sheet key={at} path={path} number={at + 1} first={at === 0 ? first : undefined} />)
      )}
    </div>
  )
}
