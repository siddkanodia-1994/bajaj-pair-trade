'use client'

import { useState, useEffect } from 'react'
import { useHydrated } from '@/lib/use-hydrated'

function extractClientId(jwt: string): string | null {
  try { return (JSON.parse(atob(jwt.split('.')[1])) as Record<string, unknown>)?.dhanClientId as string ?? null }
  catch { return null }
}

interface Props {
  renewedAt: string | null
  clientId?: string | null
}

function getStatus(renewedAt: string | null): 'ok' | 'warning' | 'expired' {
  if (!renewedAt) return 'expired'
  const ageHours = (Date.now() - new Date(renewedAt).getTime()) / 3_600_000
  if (ageHours < 20) return 'ok'
  if (ageHours < 24) return 'warning'
  return 'expired'
}

function ageLabel(renewedAt: string | null): string {
  if (!renewedAt) return 'never'
  const ageMs = Date.now() - new Date(renewedAt).getTime()
  const hours = Math.floor(ageMs / 3_600_000)
  const mins  = Math.floor((ageMs % 3_600_000) / 60_000)
  if (hours === 0) return `${mins}m ago`
  if (mins  === 0) return `${hours}h ago`
  return `${hours}h ${mins}m ago`
}

export default function DhanTokenWidget({ renewedAt: initialRenewedAt, clientId = null }: Props) {
  const [renewedAt, setRenewedAt] = useState(initialRenewedAt)
  const [open, setOpen]           = useState(false)
  const [token, setToken]         = useState('')
  const [saving, setSaving]       = useState(false)
  const [error, setError]         = useState<string | null>(null)
  const [savedMsg, setSavedMsg]   = useState<string | null>(null)
  const [tick, setTick]           = useState(0)
  const hydrated = useHydrated()

  // Re-render age label every minute
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000)
    return () => clearInterval(id)
  }, [])

  // Auto-expand when expiring or expired
  useEffect(() => {
    const status = getStatus(renewedAt)
    if (status !== 'ok') setOpen(true)
  }, [renewedAt])

  void tick // consumed to re-render age label

  // Token age depends on the current time — neutral until hydrated (cached page)
  const status = hydrated ? getStatus(renewedAt) : 'ok'

  const pillStyle =
    status === 'expired' ? 'bg-red-500/15 border-red-500/50 text-red-400' :
    status === 'warning' ? 'bg-amber-500/15 border-amber-500/50 text-amber-400' :
    'text-slate-500'

  const pillBorder = status !== 'ok'
    ? `border rounded-full px-2 py-0.5 ${pillStyle}`
    : pillStyle

  async function handleSave() {
    setError(null)
    const t = token.trim()
    if (!t) { setError('Paste your Dhan token first'); return }
    if (!t.startsWith('eyJ')) { setError('Not a valid token — should start with eyJ'); return }

    setSaving(true)
    try {
      const clientId = extractClientId(t)
      const res = await fetch('/api/dhan/token', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: t, ...(clientId ? { client_id: clientId } : {}) }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Save failed'); return }
      setRenewedAt(data.renewed_at)
      setToken('')
      setOpen(false)
      const bf = data.backfill as { inserted: number; dates: string[]; error?: string } | undefined
      const msg = bf?.error
        ? 'Token saved (backfill check failed)'
        : bf && bf.inserted > 0
          ? `Token saved · ${bf.inserted} missing date${bf.inserted > 1 ? 's' : ''} recovered`
          : 'Token saved · all dates current'
      setSavedMsg(msg)
      setTimeout(() => setSavedMsg(null), 6000)
    } catch {
      setError('Network error — try again')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`text-xs transition-colors ${pillBorder}`}
        title="Dhan token status — click to update"
      >
        {!hydrated
          ? 'Token'
          : status === 'expired'
          ? 'Token: EXPIRED ⚠'
          : status === 'warning'
            ? `Token: ${ageLabel(renewedAt)} ⚠`
            : `Token: ${ageLabel(renewedAt)}`}
      </button>

      {open && (
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={token}
              onChange={(e) => { setToken(e.target.value); setError(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSave() }}
              placeholder="Paste new Dhan token…"
              autoFocus
              className="text-xs font-mono bg-slate-800 border border-slate-600 text-white rounded px-2 py-1 w-48 focus:outline-none focus:border-blue-500 placeholder-slate-600"
            />
            <button
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1 rounded border border-blue-600 bg-blue-600/10 text-blue-400 hover:bg-blue-600/20 transition-colors disabled:opacity-50"
            >
              {saving ? 'Checking…' : 'Save'}
            </button>
            {error && <span className="text-xs text-red-400">{error}</span>}
          </div>
          {token.trim()
            ? extractClientId(token.trim()) && (
                <span className="text-xs text-slate-500 font-mono">
                  Client ID: {extractClientId(token.trim())}
                </span>
              )
            : clientId && (
                <span className="text-xs text-slate-600 font-mono">
                  Active: {clientId}
                </span>
              )
          }
        </div>
      )}
      {savedMsg && (
        <span className="text-xs text-emerald-400">{savedMsg}</span>
      )}
    </div>
  )
}
