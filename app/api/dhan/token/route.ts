import { NextRequest, NextResponse } from 'next/server'
import { revalidateAllPages } from '@/lib/revalidate-pages'
import { supabase } from '@/lib/supabase'
import { runBackfill } from '@/lib/backfill'

export const dynamic = 'force-dynamic'

function extractClientId(jwt: string): string | null {
  try { return (JSON.parse(Buffer.from(jwt.split('.')[1], 'base64').toString()) as Record<string, unknown>)?.dhanClientId as string ?? null }
  catch { return null }
}

export async function PATCH(req: NextRequest) {
  let body: { access_token?: string; client_id?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const token = body.access_token?.trim()
  if (!token || !token.startsWith('eyJ')) {
    return NextResponse.json({ error: 'Invalid token — must be a JWT starting with eyJ' }, { status: 400 })
  }

  const clientId = body.client_id?.trim() || extractClientId(token) || null

  const renewedAt = new Date().toISOString()
  const { error } = await supabase.from('dhan_tokens').upsert({
    id: 1,
    access_token: token,
    ...(clientId ? { client_id: clientId } : {}),
    renewed_at: renewedAt,
  })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // Auto-backfill: check last ~10 trading days for EOD gaps caused by token expiry
  const toDate   = new Date().toISOString().slice(0, 10)
  const fromDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const backfill = await runBackfill(fromDate, toDate).catch((e: unknown) => ({
    inserted: 0,
    dates: [] as string[],
    error: String(e),
  }))

  revalidateAllPages()
  return NextResponse.json({ success: true, renewed_at: renewedAt, backfill })
}
