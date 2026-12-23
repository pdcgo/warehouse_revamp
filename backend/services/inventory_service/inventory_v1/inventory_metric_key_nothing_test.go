package inventory_v1_test

import (
	"testing"

	"google.golang.org/protobuf/reflect/protoreflect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
)

// A KEY WITH NOTHING ANSWERS WHAT ITS READER SEES (a-warehouse-sees-no-seller-money): asked a product with nothing in
// the window, a seller reads Restock's, Transfer's and Returned stock's values SET at 0 — the table shows Rp 0 — and a
// warehouse reads them UNSET, as on every key, so its screen drops the column. Ready stock's value and Restock's COD are
// plain fields: 0 for both.
//
// Pinned before the move onto the generated code (backlog #468) and after it, where the generated fill builds an empty
// key's row from the query's ZeroFilled.
func TestInventoryMetric_AKeyWithNothingAnswersWhatItsReaderSees(t *testing.T) {
	svc := restockBook(t)

	const nothing = 999_999 // no product of the fixture

	for _, metric := range []struct {
		id    string
		value []protoreflect.Name
	}{
		{restockMetricID, []protoreflect.Name{"ordered_value", "accepted_value", "missing_value", "broken_value", "cancel_value"}},
		{transferMetricID, []protoreflect.Name{
			"sent_value", "in_created_value", "out_accepted_value", "received_value", "missing_value", "broken_value",
		}},
		{returnMetricID, []protoreflect.Name{"back_value"}},
	} {
		for _, who := range []struct {
			name      string
			team      uint64
			warehouse bool
		}{
			{"the seller", ledgerSellingTeam, false},
			{"the warehouse", ledgerWarehouse, true},
		} {
			ctx := restockSeller
			if who.warehouse {
				ctx = restockWarehouse
			}

			data := mustRead(t, svc, ctx, who.team, metric.id, analytic_basev1.GroupType_GROUP_TYPE_PRODUCT, ids(nothing))

			byID := data.ProtoReflect()
			container := byID.Get(byID.WhichOneof(byID.Descriptor().Oneofs().ByName("m"))).Message()
			items := container.Get(container.Descriptor().Fields().ByName("items")).Map()

			item := items.Get(protoreflect.ValueOfUint64(nothing).MapKey())
			if !item.IsValid() {
				t.Fatalf("%s as %s: product %d is missing — every asked key comes back", metric.id, who.name, nothing)
			}

			msg := item.Message()

			for _, name := range metric.value {
				fd := msg.Descriptor().Fields().ByName(name)

				if who.warehouse && msg.Has(fd) {
					t.Fatalf("%s as %s: %s = %v on a key with nothing — a warehouse is never given it",
						metric.id, who.name, name, msg.Get(fd))
				}

				if !who.warehouse && (!msg.Has(fd) || msg.Get(fd).Float() != 0) {
					t.Fatalf("%s as %s: %s on a key with nothing = %v (set %v) — want Rp 0, set",
						metric.id, who.name, name, msg.Get(fd), msg.Has(fd))
				}
			}
		}
	}
}
