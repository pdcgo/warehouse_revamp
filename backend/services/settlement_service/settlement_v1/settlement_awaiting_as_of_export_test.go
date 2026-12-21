package settlement_v1

// AwaitingClause is the *Belum cair* rule over the rows posted by `postedBy` — for the perf audit's OLD query
// (settlement_awaiting_as_of_perf_test.go: the read as it stood before #505, timed beside the new one).
func AwaitingClause(postedBy string) string {
	return awaitingClause(postedBy)
}
