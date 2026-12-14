package san_metric_test

import (
	"slices"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// An asked 0 is looked up nowhere (the-headline-is-the-sum-of-its-rows, owner 2026-11-30): every other id stays, in the
// asked order; nothing asked, or only 0, looks up nothing.
func TestIDsToFill_LeavesZeroOut(t *testing.T) {
	for _, c := range []struct {
		asked, want []uint64
	}{
		{[]uint64{0}, []uint64{}},
		{[]uint64{16, 0, 77}, []uint64{16, 77}},
		{[]uint64{0, 5}, []uint64{5}},
		{[]uint64{5, 3}, []uint64{5, 3}},
		{nil, []uint64{}},
	} {
		if got := san_metric.IDsToFill(c.asked); !slices.Equal(got, c.want) {
			t.Fatalf("IDsToFill(%v) = %v, want %v", c.asked, got, c.want)
		}
	}
}
