import { randomBytes } from 'node:crypto'

/**
 * A token an agent Mate started holds while it works: for one session, and for the tools that move
 * files only. Each is made for a turn, or for a connection that stays between turns, and is taken
 * back when that ends. Every call through it goes through `judge`, as an agent's own write does.
 */

export const AGENT_TOOLS = ['mate_rename', 'mate_move', 'mate_delete'] as const

export type Grant = { contextDir: string; project: string; id: string }

const grants = new Map<string, Grant>()
let port = 0

/** Set when the door is listening: the address a grant leads to. */
export function setDoorPort(value: number): void {
  port = value
}

export function grantOf(token: string): Grant | null {
  return grants.get(token) ?? null
}

export function grantAgent(grant: Grant): { url: string; token: string; revoke: () => void } {
  const token = randomBytes(24).toString('hex')
  grants.set(token, grant)
  return { url: `http://127.0.0.1:${port}/mcp`, token, revoke: () => void grants.delete(token) }
}
