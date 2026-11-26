/**
 * The kinds of file whose text Mate takes out and keeps, so that search, the page and agents can
 * read them: PDF, what the system's text converter reads, Word among it, and tables. The text of one is
 * its twin, kept in `.indexes/text/` under the file's own path with `.txt` added.
 */
export const TWINNED = ['.pdf', '.docx', '.doc', '.rtf', '.odt', '.html', '.htm', '.webarchive', '.xlsx', '.csv', '.tsv']

/** The files that can be shown as pages: a PDF as it is, the others through LibreOffice. Not HTML, which could ask the network for things. */
export const isPaged = (path: string): boolean => /\.(pdf|docx|doc|rtf|odt)$/i.test(path)

export const isTwinned = (path: string): boolean => {
  const lower = path.toLowerCase()
  return TWINNED.some((ending) => lower.endsWith(ending))
}

/** Where the twin of a file of the context is, from the context folder. */
export const twinOf = (path: string): string => `.indexes/text/${path}.txt`
