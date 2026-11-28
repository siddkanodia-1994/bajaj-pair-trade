'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** NSE cash session: 9:15 AM – 3:30 PM IST, Mon–Fri (same check the API routes use). */
export function isNseMarketOpen(now: Date = new Date()): boolean {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000)
  const day = ist.getUTCDay()
  if (day === 0 || day === 6) return false
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes()
  return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30
}

interface SmartPollingOptions {
  /** Timer interval in ms. 0 = no timer: refresh only on mount and when the tab is shown again. */
  intervalMs?: number
  /** Skip polls outside market hours — prices don't move then. */
  marketHoursOnly?: boolean
  /** Pause timer polls after this long without mouse/keyboard/scroll activity. 0 = never. */
  idleMs?: number
  /** Call once on mount. */
  runOnMount?: boolean
  /** Turn polling off entirely (e.g. a chart showing a past date). */
  enabled?: boolean
}

/**
 * Polls `callback` like setInterval, but only while someone can see the result:
 *  - stops while the tab is hidden, refreshes once immediately when it is shown again
 *  - (marketHoursOnly) stops outside NSE market hours
 *  - pauses after `idleMs` without interaction; any interaction resumes with an immediate refresh
 */
export function useSmartPolling(
  callback: () => void,
  {
    intervalMs = 60_000,
    marketHoursOnly = true,
    idleMs = 30 * 60_000,
    runOnMount = true,
    enabled = true,
  }: SmartPollingOptions = {}
): { idlePaused: boolean; resume: () => void } {
  const callbackRef = useRef(callback)
  useEffect(() => {
    callbackRef.current = callback
  })

  const [idlePaused, setIdlePaused] = useState(false)
  const pausedRef = useRef(false)
  const lastActivityRef = useRef(0)

  const shouldPoll = useCallback(
    () => !document.hidden && (!marketHoursOnly || isNseMarketOpen()),
    [marketHoursOnly]
  )

  const resume = useCallback(() => {
    lastActivityRef.current = Date.now()
    if (!pausedRef.current) return
    pausedRef.current = false
    setIdlePaused(false)
    if (shouldPoll()) callbackRef.current()
  }, [shouldPoll])

  useEffect(() => {
    if (!enabled) return
    lastActivityRef.current = Date.now()
    if (runOnMount) callbackRef.current()

    const onVisibility = () => {
      if (document.hidden) return
      lastActivityRef.current = Date.now()
      pausedRef.current = false
      setIdlePaused(false)
      if (shouldPoll()) callbackRef.current()
    }
    const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
    activityEvents.forEach((e) => window.addEventListener(e, resume, { passive: true }))
    document.addEventListener('visibilitychange', onVisibility)

    let timer: ReturnType<typeof setInterval> | undefined
    if (intervalMs > 0) {
      timer = setInterval(() => {
        if (!shouldPoll()) return
        if (idleMs > 0 && Date.now() - lastActivityRef.current > idleMs) {
          if (!pausedRef.current) {
            pausedRef.current = true
            setIdlePaused(true)
          }
          return
        }
        callbackRef.current()
      }, intervalMs)
    }

    return () => {
      if (timer) clearInterval(timer)
      activityEvents.forEach((e) => window.removeEventListener(e, resume))
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, intervalMs, idleMs, runOnMount, shouldPoll, resume])

  return { idlePaused, resume }
}
