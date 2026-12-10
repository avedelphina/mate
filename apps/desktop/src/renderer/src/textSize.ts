import { useSyncExternalStore } from 'react'

/**
 * How large the text of a page is. Like the width of the page, it is the reader's taste and their screen's,
 * so it is kept in the window and not in a file. Headings are set in ems of the text, so they follow it.
 */
export const TEXT_SIZES = [
  { value: 'small', label: 'Small', px: 15 },
  { value: 'medium', label: 'Medium', px: 17 },
  { value: 'large', label: 'Large', px: 19 },
  { value: 'largest', label: 'Largest', px: 21 }
] as const
export type TextSize = (typeof TEXT_SIZES)[number]['value']

const KEY = 'page-text-size'
const CHANGED = 'page-text-size-changed'
let memory: TextSize | null = null

export function textSize(): TextSize {
  if (memory) return memory
  try {
    const kept = localStorage.getItem(KEY)
    return TEXT_SIZES.some((each) => each.value === kept) ? (kept as TextSize) : 'medium'
  } catch {
    return 'medium'
  }
}

/** Show a choice on the window: the style sheet reads it from the root. */
export const applyTextSize = (value: TextSize = textSize()): void => {
  document.documentElement.dataset.text = value
}

export function setTextSize(value: TextSize): void {
  memory = value
  try {
    localStorage.setItem(KEY, value)
  } catch {
    // The choice is not kept. It still holds until the window closes.
  }
  applyTextSize(value)
  window.dispatchEvent(new Event(CHANGED))
}

export const useTextSize = (): TextSize =>
  useSyncExternalStore(
    (listener) => (window.addEventListener(CHANGED, listener), () => window.removeEventListener(CHANGED, listener)),
    textSize
  )
