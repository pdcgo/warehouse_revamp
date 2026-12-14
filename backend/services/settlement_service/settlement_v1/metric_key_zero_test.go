package settlement_v1_test

import (
	"testing"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// AN ASKED 0 MATCHES NOTHING (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 — analytic_base's IDList takes 0
// now): the settlement metrics have no row for "none" — a row with no id recorded is no key (idBase's `<> 0`) — so a
// fill of [0] answers key 0 all zero under every id group, never those rows; beside a real key, that key keeps its
// figures. On the worked example plus another order recording no creator: a Rp 40.000 sale and its Rp 35.000 fund.
func TestMetricKeyZero_SettlementFillsZeroWithNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	fold(t, svc, workedExample()...)
	fold(t, svc,
		logPosted(30, "2026-01-02", shop, otherOrder, 0, 3, settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL, -40_000),
		logPosted(31, "2026-01-03", shop, otherOrder, 0, 3, settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, 35_000),
	)

	filters := []*analytic_basev1.FilterItem{window("2026-01-01", "2026-01-04")}

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_SHOP,
		analytic_basev1.GroupType_GROUP_TYPE_USER,
		analytic_basev1.GroupType_GROUP_TYPE_TEAM,
	} {
		datas, err := metricData(svc, team, group, idKeys(0), filters, metricSettlement, metricTypes)
		if err != nil {
			t.Fatalf("%s, key [0]: %v", group, err)
		}

		settled := datas[0].GetSettlementById().GetItems()
		if m := settled[0]; len(settled) != 1 || m == nil || !allZero(m) {
			t.Fatalf("%s settlement, key [0] = %+v — want key 0 alone, nothing", group, settled)
		}

		types := datas[1].GetTypesById().GetItems()
		if m := types[0]; len(types) != 1 || m == nil || !allZero(m) {
			t.Fatalf("%s types, key [0] = %+v — want key 0 alone, nothing", group, types)
		}
	}

	// [0, the creator]: the creator keeps the worked example's sale, key 0 is still nothing.
	items := mustData(t, svc, analytic_basev1.GroupType_GROUP_TYPE_USER, idKeys(0, creator), filters, metricSettlement)[0].
		GetSettlementById().
		GetItems()

	if !allZero(items[0]) || items[creator].GetSales() != sale {
		t.Fatalf("[0, creator] = %+v", items)
	}
}

// allZero reports whether every number a metric message carries is 0 (an unset optional one included).
func allZero(m proto.Message) bool {
	zero := true

	m.ProtoReflect().Range(func(fd protoreflect.FieldDescriptor, v protoreflect.Value) bool {
		switch fd.Kind() {
		case protoreflect.DoubleKind, protoreflect.FloatKind:
			zero = zero && v.Float() == 0
		case protoreflect.Int32Kind, protoreflect.Int64Kind, protoreflect.Sint32Kind, protoreflect.Sint64Kind:
			zero = zero && v.Int() == 0
		case protoreflect.Uint32Kind, protoreflect.Uint64Kind:
			zero = zero && v.Uint() == 0
		}

		return zero
	})

	return zero
}
