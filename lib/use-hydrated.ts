'use client'

import { useSyncExternalStore } from 'react'

const noopSubscribe = () => () => {}

/**
 * False during server rendering and hydration, true afterwards. The dashboard pages are
 * cached, so anything derived from the current time (clocks, token age, "today") must
 * only render once this is true — otherwise the cached HTML and the browser disagree
 * (React hydration error #418).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false)
}
