import type { PostgrestError } from '@supabase/supabase-js'

/**
 * Throws if a Supabase query failed. Used by the cached (ISR) pages: a render that
 * throws is discarded and the last good page keeps being served, so a transient
 * Supabase error can't get cached as a page with missing stakes or prices.
 * `allowNoRows` tolerates .single() finding nothing (PGRST116).
 */
export function assertQueryOk(
  label: string,
  error: PostgrestError | null,
  { allowNoRows = false }: { allowNoRows?: boolean } = {}
): void {
  if (!error) return
  if (allowNoRows && error.code === 'PGRST116') return
  throw new Error(`Supabase query failed (${label}): ${error.message}`)
}
