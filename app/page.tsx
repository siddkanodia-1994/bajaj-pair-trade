import { supabase, fetchAllEodPrices, fetchRules } from '@/lib/supabase'
import { computeSpreadSeries } from '@/lib/spread-calculator'
import SpreadDashboard from '@/components/SpreadDashboard'
import { getApplicableStake } from '@/lib/spread-calculator'
import { fetchShareHistory } from '@/lib/supabase'
import type { LiveSpreadData, LiveQuote } from '@/types'

// Cached page (ISR): the full-history spread computation runs once per data change,
// not on every visit. Routes that write the data shown here call revalidateBajajPage();
// the 6-hour revalidate is only a safety net. Live prices are fetched in the browser
// by LiveSpreadBanner, so nothing on this page needs to be per-request.
export const revalidate = 21600

export default async function Page() {
  const [prices, { data: stakes }, { data: eodRows }, rules, shareHistory, { data: dhanMeta }] = await Promise.all([
    fetchAllEodPrices(),
    supabase.from('stake_history').select('*').order('quarter_end_date', { ascending: true }),
    supabase.from('eod_prices').select('*').order('date', { ascending: false }).limit(2),
    fetchRules(),
    fetchShareHistory(),
    supabase.from('dhan_tokens').select('renewed_at, client_id').eq('id', 1).single(),
  ])

  const spreadSeries = computeSpreadSeries(prices, stakes ?? [], shareHistory)

  let initialLiveData: LiveSpreadData | null = null
  try {
    const prevEod = eodRows?.[0] ?? null
    let fin: LiveQuote
    let finsv: LiveQuote

    // Last EOD close; LiveSpreadBanner replaces it with live prices on mount
    if (prevEod) {
      const eod2 = eodRows?.[1] ?? null
      const finChangePct  = eod2 && eod2.fin_price > 0   ? ((prevEod.fin_price   - eod2.fin_price)   / eod2.fin_price)   * 100 : 0
      const finsvChangePct = eod2 && eod2.finsv_price > 0 ? ((prevEod.finsv_price - eod2.finsv_price) / eod2.finsv_price) * 100 : 0
      fin   = { ticker: 'BAJFINANCE',  price: prevEod.fin_price,   mcap: prevEod.fin_mcap,   change_pct: finChangePct,   last_updated: prevEod.date }
      finsv = { ticker: 'BAJAJFINSV',  price: prevEod.finsv_price, mcap: prevEod.finsv_mcap, change_pct: finsvChangePct, last_updated: prevEod.date }
    } else {
      throw new Error('no data')
    }

    const today = new Date().toISOString().split('T')[0]
    const stake_pct = getApplicableStake(today, stakes ?? [])
    const stake_fraction = stake_pct / 100
    const underlying_stake_value = stake_fraction * fin.mcap
    const residual_value = finsv.mcap - underlying_stake_value
    const spread_pct = finsv.mcap > 0 ? (residual_value / finsv.mcap) * 100 : 0

    initialLiveData = { finsv, fin, stake_pct, underlying_stake_value, residual_value, spread_pct, as_of: new Date().toISOString() }
  } catch {
    // fall through — banner will fetch on mount
  }

  return (
    <SpreadDashboard
        spreadSeries={spreadSeries}
        stakes={stakes ?? []}
        initialLiveData={initialLiveData}
        rules={rules}
        shareHistory={shareHistory}
        renewedAt={dhanMeta?.renewed_at ?? null}
        clientId={(dhanMeta as { client_id?: string | null } | null)?.client_id ?? null}
      />
  )
}
