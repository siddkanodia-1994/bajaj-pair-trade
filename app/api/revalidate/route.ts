import { NextRequest, NextResponse } from 'next/server'
import { revalidateAllPages } from '@/lib/revalidate-pages'

/**
 * Owner-only: rebuild both cached pages now. For data changed outside the app
 * (Supabase table editor, SQL, seed scripts), which otherwise shows only after the
 * 4-hour revalidate.
 */
export async function POST(req: NextRequest) {
  if (req.cookies.get('bajaj_owner')?.value !== '1') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  revalidateAllPages()
  return NextResponse.json({ ok: true })
}
