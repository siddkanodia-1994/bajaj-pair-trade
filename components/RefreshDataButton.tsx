'use client'

import { useState } from 'react'

/** Owner-only: rebuild the cached pages after editing data directly in Supabase. */
export default function RefreshDataButton({ className }: { className: string }) {
  const [busy, setBusy] = useState(false)

  async function refresh() {
    setBusy(true)
    try {
      const res = await fetch('/api/revalidate', { method: 'POST' })
      if (res.ok) {
        window.location.reload()
        return
      }
    } catch { /* fall through */ }
    setBusy(false)
  }

  return (
    <button
      onClick={refresh}
      disabled={busy}
      className={className}
      title="Rebuild the page from the database now (use after editing data directly in Supabase)"
    >
      {busy ? 'Refreshing…' : '↻ Refresh data'}
    </button>
  )
}
