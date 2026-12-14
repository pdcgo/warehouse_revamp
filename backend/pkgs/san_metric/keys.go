package san_metric

// KEY 0 IS A GROUP'S OWN ROW FOR "NONE" (docs/business/analytic/rpc_provide_decision.md —
// the-headline-is-the-sum-of-its-rows, owner 2026-11-30): analytic_base's IDList takes 0, so a MetricData may now be
// asked to fill key 0. Only a metric whose doc names 0 as its own row looks it up (Ads expense by shop — *Tanpa toko*,
// expense_service's zeroIsARow); every other metric keeps its answers as before: an asked 0 matches NOTHING — never the
// facts naming no key (an order with no creator, a batch with no supplier), never every fact.

// IDsToFill is the asked ids a metric with NO row keyed 0 looks up: every asked id but 0, in the asked order. The caller
// still answers every asked id, so a 0 comes back all zero — matched by nothing.
func IDsToFill(asked []uint64) []uint64 {
	out := make([]uint64, 0, len(asked))

	for _, id := range asked {
		if id != 0 {
			out = append(out, id)
		}
	}

	return out
}
