import {
  fetchAllGrasimEodPrices,
  fetchGrasimStakes,
  fetchGrasimRules,
} from '@/lib/supabase-grasim'
import { computeGrasimRawPoints, getApplicableGrasimStakes } from '@/lib/grasim-spread-calculator'
import { GRASIM_DEFAULT_SELECTION } from '@/types/grasim'
import type { GrasimLiveData, GrasimLiveQuote, GrasimSubsidiary } from '@/types/grasim'
import { supabase } from '@/lib/supabase'
import GrasimDashboard from '@/components/GrasimDashboard'
import { assertQueryOk } from '@/lib/query-guard'

// Cached page (ISR), like the Bajaj page: rebuilt when Grasim data changes
// (revalidateGrasimPage), after 4 hours at most, or on the owner's "Refresh data"
// button. Live prices are fetched in the
// browser by GrasimLiveBanner.
export const revalidate = 14400

export default async function GrasimPage() {
  const [eodRows, stakes, rules, { data: recentEod, error: recentErr }, { data: dhanMeta, error: dhanErr }] = await Promise.all([
    fetchAllGrasimEodPrices(),
    fetchGrasimStakes(),
    fetchGrasimRules(),
    supabase
      .from('grasim_eod_prices')
      .select('*')
      .order('date', { ascending: false })
      .limit(2),
    supabase.from('dhan_tokens').select('renewed_at').eq('id', 1).single(),
  ])
  // Any failed query aborts this render so ISR keeps serving the last good page
  assertQueryOk('grasim_eod_prices (latest)', recentErr)
  assertQueryOk('dhan_tokens', dhanErr, { allowNoRows: true })

  // GrasimDashboard derives the spread series from rawPoints for whichever basket is
  // selected, so the precomputed default series is not sent.
  const rawPoints = computeGrasimRawPoints(eodRows)

  // Initial banner data from the last EOD close; GrasimLiveBanner fetches live prices on mount
  let initialLiveData: GrasimLiveData | null = null
  try {
    const prevEod  = recentEod?.[0] ?? null
    const prevEod2 = recentEod?.[1] ?? null

    if (!prevEod) throw new Error('no eod data')

    function buildQuote(
      ticker: string,
      eodPrice: number,
      eodPrice2: number | null,
      eodMcap: number
    ): GrasimLiveQuote {
      return {
        ticker,
        price: eodPrice,
        mcap: eodMcap,
        change_pct: eodPrice2 && eodPrice2 > 0 ? ((eodPrice - eodPrice2) / eodPrice2) * 100 : 0,
        last_updated: prevEod.date,
      }
    }

    const grasim     = buildQuote('GRASIM', prevEod.grasim_price, prevEod2?.grasim_price ?? null, prevEod.grasim_mcap)
    const ultracemco = buildQuote('ULTRACEMCO', prevEod.ultracemco_price, prevEod2?.ultracemco_price ?? null, prevEod.ultracemco_mcap)
    const abcapital  = buildQuote('ABCAPITAL', prevEod.abcapital_price, prevEod2?.abcapital_price ?? null, prevEod.abcapital_mcap)
    const idea       = buildQuote('IDEA', prevEod.idea_price, prevEod2?.idea_price ?? null, prevEod.idea_mcap)
    const hindalco   = buildQuote('HINDALCO', prevEod.hindalco_price, prevEod2?.hindalco_price ?? null, prevEod.hindalco_mcap)
    const abfrl      = buildQuote('ABFRL', prevEod.abfrl_price, prevEod2?.abfrl_price ?? null, prevEod.abfrl_mcap)
    const ablbl      = buildQuote('ABLBL', prevEod.ablbl_price ?? 0, prevEod2?.ablbl_price ?? null, prevEod.ablbl_mcap ?? 0)

    const quoteMap: Record<GrasimSubsidiary, GrasimLiveQuote> = {
      ULTRACEMCO: ultracemco, ABCAPITAL: abcapital, IDEA: idea,
      HINDALCO: hindalco, ABFRL: abfrl, ABLBL: ablbl,
    }

    const today    = new Date().toISOString().split('T')[0]
    const stakeMap = getApplicableGrasimStakes(today, stakes, GRASIM_DEFAULT_SELECTION)

    let basket_mcap = 0
    for (const company of GRASIM_DEFAULT_SELECTION) {
      basket_mcap += ((stakeMap[company] ?? 0) / 100) * quoteMap[company].mcap
    }

    const residual_value = grasim.mcap - basket_mcap
    const spread_pct     = grasim.mcap > 0 ? (residual_value / grasim.mcap) * 100 : 0

    initialLiveData = {
      grasim, ultracemco, abcapital, idea, hindalco, abfrl, ablbl,
      selectedCompanies: GRASIM_DEFAULT_SELECTION,
      basket_mcap,
      residual_value,
      spread_pct,
      as_of: new Date().toISOString(),
    }
  } catch {
    // fall through — banner fetches on mount
  }

  return (
    <GrasimDashboard
        rawPoints={rawPoints}
        stakes={stakes}
        initialLiveData={initialLiveData}
        rules={rules}
        renewedAt={dhanMeta?.renewed_at ?? null}
      />
  )
}
