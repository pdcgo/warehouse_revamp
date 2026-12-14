//go:build perfaudit

package inventory_ledgers

// SetSoldTotals switches the supplier's sold totals' writer on (the default) or off, so a latency probe times the take
// and the rollback with and without it in ONE process (TestPerf_SoldTotals_TakeAndRollback_Committed). Compiled into
// perfaudit builds only: a production build has no switch.
func SetSoldTotals(on bool) {
	soldTotalsOff.Store(!on)
}
