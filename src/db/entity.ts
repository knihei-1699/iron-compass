import type {Entity} from '../types'
export function entity(id = crypto.randomUUID() as string): Entity {
  const now = new Date().toISOString()
  return { id, createdAt: now, updatedAt: now }
}
