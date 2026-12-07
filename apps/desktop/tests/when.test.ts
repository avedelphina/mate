import assert from 'node:assert/strict'
import test from 'node:test'
import { when } from '../src/renderer/src/when.ts'

test('a time in the list of sessions says the time today, Yesterday, a weekday, else a date', () => {
  const now = new Date(2026, 11, 7, 15, 0)
  assert.match(when(new Date(2026, 11, 7, 9, 5).toISOString(), now), /9.05/)
  assert.equal(when(new Date(2026, 11, 6, 23, 0).toISOString(), now), 'Yesterday')
  assert.equal(when(new Date(2026, 11, 3).toISOString(), now), new Date(2026, 11, 3).toLocaleDateString(undefined, { weekday: 'short' }))
  assert.doesNotMatch(when(new Date(2026, 9, 2).toISOString(), now), /2026/)
  assert.match(when(new Date(2025, 9, 2).toISOString(), now), /2025/)
})
