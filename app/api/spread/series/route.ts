import { NextRequest, NextResponse } from 'next/server'
import { supabase, fetchAllEodPrices } from '@/lib/supabase'
import { computeSpreadSeries } from '@/lib/spread-calculator'

export const dynamic = 'force-dynamic'

// Not used by the app; reads the full price history and runs the whole spread
// computation, so only the owner may call it.
export async function GET(req: NextRequest) {
  if (req.cookies.get('bajaj_owner')?.value !== '1') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  try {
    const [prices, { data: stakes, error: se }] = await Promise.all([
      fetchAllEodPrices(),
      supabase.from('stake_history').select('*').order('quarter_end_date', { ascending: true }),
    ])

    if (se) throw se

    const series = computeSpreadSeries(prices, stakes ?? [])

    return NextResponse.json({ series, count: series.length })
  } catch (err) {
    console.error('[/api/spread/series]', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
