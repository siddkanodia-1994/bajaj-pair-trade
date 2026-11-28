import { revalidatePath } from 'next/cache'

// The dashboard pages are cached (ISR) and rebuilt only when the data they show
// changes. Call these from route handlers after a successful write.

/** Bajaj page: eod_prices, stake_history, share_history, trading_rules. */
export function revalidateBajajPage() {
  revalidatePath('/')
}

/** Grasim page: grasim_eod_prices, grasim stakes/shares, grasim_trading_rules. */
export function revalidateGrasimPage() {
  revalidatePath('/grasim')
}

/** Both pages: dhan_tokens (renewed_at / client_id shown in the token widget) and the owner refresh button. */
export function revalidateAllPages() {
  revalidatePath('/')
  revalidatePath('/grasim')
}
