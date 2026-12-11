package selling_v1

// SetOrderCommitResult installs the test seam over the order transaction's result (backlog #10c): `f` is handed what the
// transaction returned and its answer is what placeOrder sees — a test returns an error after a commit that landed.
func SetOrderCommitResult(s *Service, f func(error) error) {
	s.orderCommitResult = f
}

// SetOrderSearchMatch swaps the order search's condition (orderSearchMatch) until the test ends — the old-vs-new test
// runs the real handlers with the previous clause on the same fixture. nil puts the built one back.
func SetOrderSearchMatch(t interface{ Cleanup(func()) }, f func(term string) (string, map[string]any)) {
	if f == nil {
		f = orderSearchIDsFirst
	}

	was := orderSearchMatch
	orderSearchMatch = f

	t.Cleanup(func() {
		orderSearchMatch = was
	})
}

// SetOrderDraftSearchMatch swaps the drafts list's search condition (orderDraftSearchMatch) until the test ends — the perf
// audit times the real OrderDraftList under each shape on one seed. nil puts the built one back.
func SetOrderDraftSearchMatch(t interface{ Cleanup(func()) }, f func(term string) (string, map[string]any)) {
	if f == nil {
		f = orderDraftSearchByTerm
	}

	was := orderDraftSearchMatch
	orderDraftSearchMatch = f

	t.Cleanup(func() {
		orderDraftSearchMatch = was
	})
}

// OrderDraftSearchIDsFirst and OrderDraftSearchScan are the drafts search's two shapes, for the perf audit to install
// whole through SetOrderDraftSearchMatch.
var (
	OrderDraftSearchIDsFirst = orderDraftSearchIDsFirst
	OrderDraftSearchScan     = orderDraftSearchScan
)

// UnboxingWarning is the one sentence OrderLabels stamps with `unboxing_warning` on — read by the tests from the one
// constant that holds it (the-unboxing-warning-is-one-sentence-on-each-label), never typed again.
const UnboxingWarning = unboxingWarning
