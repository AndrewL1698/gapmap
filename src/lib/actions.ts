/**
 * Call a server action from the browser — the documented pattern from
 * /guides/server-actions: the user's JWT from `getAuthToken()` as a Bearer
 * header, POST to `/api/actions/<name>`.
 *
 * Never throws: network errors, non-JSON responses, and 401/404 all become
 * `{ success: false, error }` so callers render one error path.
 */

import { getAuthToken } from 'deepspace'

export type ActionResult<T> = { success: true; data: T } | { success: false; error: string }

export async function callAction<T>(
  name: string,
  params: Record<string, unknown>,
): Promise<ActionResult<T>> {
  const token = await getAuthToken()
  if (!token) return { success: false, error: 'Please sign in first.' }
  try {
    const res = await fetch(`/api/actions/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(params),
    })
    const body = (await res.json().catch(() => null)) as ActionResult<T> | null
    if (body && typeof body.success === 'boolean') return body
    return { success: false, error: `Something went wrong (HTTP ${res.status}). Please try again.` }
  } catch {
    return { success: false, error: 'Network error. Check your connection and try again.' }
  }
}
