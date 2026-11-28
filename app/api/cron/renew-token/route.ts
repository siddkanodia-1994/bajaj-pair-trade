import { NextResponse } from 'next/server'
import { revalidateAllPages } from '@/lib/revalidate-pages'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/**
 * Daily cron: renew the Dhan access token before it expires (24-hour lifetime).
 * Stores the new token in Supabase so all serverless instances pick it up immediately.
 * Schedule: 00:30 UTC = 06:00 IST, before market opens.
 *
 * Also callable manually:
 *   curl -H "Authorization: Bearer YOUR_SECRET" https://your-app.vercel.app/api/cron/renew-token
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Get current active token + client_id + last renewal time
  let currentToken = process.env.DHAN_ACCESS_TOKEN ?? ''
  const { data: stored } = await supabase
    .from('dhan_tokens')
    .select('access_token, client_id, renewed_at')
    .eq('id', 1)
    .single()
  if (stored?.access_token) currentToken = stored.access_token

  // Skip if already renewed within the last 8 hours (morning cron succeeded)
  if (stored?.renewed_at) {
    const ageMs = Date.now() - new Date(stored.renewed_at).getTime()
    if (ageMs < 8 * 60 * 60 * 1000) {
      console.log(`[renew-token] Skipped — last renewed ${Math.round(ageMs / 60000)}m ago`)
      return NextResponse.json({ skipped: true, reason: 'Renewed within last 8 hours', renewed_at: stored.renewed_at })
    }
  }

  // Prefer Supabase-stored client_id (stays in sync when account changes)
  const clientId = stored?.client_id ?? process.env.DHAN_CLIENT_ID ?? ''

  if (!currentToken || !clientId) {
    return NextResponse.json({ error: 'Missing DHAN_ACCESS_TOKEN or DHAN_CLIENT_ID' }, { status: 500 })
  }

  const res = await fetch('https://api.dhan.co/v2/RenewToken', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'access-token': currentToken,
      'client-id': clientId,
    },
    body: JSON.stringify({ clientId }),
    cache: 'no-store',
  })

  if (!res.ok) {
    const body = await res.text()
    console.error(`[renew-token] Dhan ${res.status}: ${body}`)
    return NextResponse.json({ error: `Dhan returned ${res.status}`, detail: body }, { status: 502 })
  }

  const json = await res.json()
  // Dhan docs don't show a clear response example; handle common field names
  const newToken =
    json.accessToken ??
    json.access_token ??
    json.data?.accessToken ??
    json.data?.access_token

  if (!newToken) {
    console.error('[renew-token] No token in Dhan response:', JSON.stringify(json))
    return NextResponse.json({ error: 'No token in response', raw: json }, { status: 502 })
  }

  const renewedAt = new Date().toISOString()
  const { error: upsertError } = await supabase.from('dhan_tokens').upsert({
    id: 1,
    access_token: newToken,
    renewed_at: renewedAt,
  })

  if (upsertError) {
    console.error('[renew-token] Failed to save new token to Supabase:', upsertError)
    return NextResponse.json({ error: 'Failed to persist new token', detail: upsertError.message }, { status: 500 })
  }

  revalidateAllPages()
  return NextResponse.json({ success: true, renewed_at: renewedAt })
}
