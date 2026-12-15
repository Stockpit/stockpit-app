import { useState } from 'react'
import { readBacktestData } from '@/data/lighter-fundings'
import { useAction } from '@/hooks/use-action'
import type { CarryRule, Limits, MarketSpec } from '@/lib/agent-rule'
import { skipNote } from '@/lib/market-scan'
import { backtest, type BacktestResult } from '@/lib/rule-backtest'

type Run = { symbol: string; rule: CarryRule; result: BacktestResult | null; skip: string | null }

/** The rule on one market's last 30 days, read from Lighter when `start` is called. Nothing is sent anywhere. */
export function useRuleBacktest(rule: CarryRule, limits: Limits, spec: MarketSpec) {
  const { busy, error, run: act } = useAction()
  const [run, setRun] = useState<Run | null>(null)
  const start = () =>
    void act(async () => {
      const { candles, fundings } = await readBacktestData(spec.id)
      setRun({ symbol: spec.symbol, rule, result: backtest(rule, limits, spec, candles, fundings), skip: skipNote(rule, limits, spec) })
    })
  /** The rule changed since the run on screen. */
  const stale = run !== null && JSON.stringify(run.rule) !== JSON.stringify(rule)
  return { run, stale, busy, error, start }
}
