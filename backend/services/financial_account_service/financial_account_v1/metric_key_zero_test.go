package financial_account_v1_test

import (
	"slices"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
)

// AN ASKED 0 MATCHES NOTHING (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 — analytic_base's IDList takes 0
// now): the Finance metrics have no row for "none" — every account, provider and change type is a real key above 0 — so
// a fill of [0] answers key 0 all zero under every id group, never the team's money; beside a real key, that key keeps
// its own figures. No search ranks 0.
func TestMetricKeyZero_FinanceFillsZeroWithNothing(t *testing.T) {
	b := book(t)

	for _, c := range []struct {
		group   analytic_basev1.GroupType
		metrics []string
	}{
		{analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT, []string{metricChanges, metricTypes}},
		{analytic_basev1.GroupType_GROUP_TYPE_PROVIDER, []string{metricChanges, metricTypes}},
		{analytic_basev1.GroupType_GROUP_TYPE_CHANGE_TYPE, []string{metricTypes}},
	} {
		resp, err := b.svc.MetricData(asAni(), connect.NewRequest(&financial_accountv1.MetricDataRequest{
			TeamId: teamA, GroupBy: c.group, Filters: []*analytic_basev1.FilterItem{window(30, 0)}, Keys: idKeys(0),
			MetricIds: c.metrics,
		}))
		if err != nil {
			t.Fatalf("%s, key [0]: %v", c.group, err)
		}

		for i, data := range resp.Msg.GetMetricDatas() {
			var items map[uint64]proto.Message

			if c.metrics[i] == metricChanges {
				items = asMessages(data.GetChangesById().GetItems())
			} else {
				items = asMessages(data.GetTypesById().GetItems())
			}

			if len(items) != 1 || items[0] == nil || !allZero(items[0]) {
				t.Fatalf("%s %s, key [0] = %v — want key 0 alone, all zero", c.metrics[i], c.group, items)
			}

			field := map[string]string{metricChanges: "change", metricTypes: "amount"}[c.metrics[i]]

			ranked := search(t, b.svc, teamA, c.group, c.metrics[i], field, analytic_basev1.SortType_SORT_TYPE_DESC, window(30, 0))
			if slices.Contains(ranked.GetKeys().GetIds().GetIds(), 0) {
				t.Fatalf("%s %s ranks key 0: %v", c.metrics[i], c.group, ranked.GetKeys().GetIds().GetIds())
			}
		}
	}

	// [0, BCA Ops]: BCA Ops keeps its 1.300.000 close, key 0 stays empty.
	items := fill(t, b.svc, teamA, analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT, idKeys(0, b.ops), window(30, 0)).
		GetMetricDatas()[0].
		GetChangesById().
		GetItems()

	if len(items) != 2 || !allZero(items[0]) || items[b.ops].GetClosingBalance() != 1_300_000 {
		t.Fatalf("[0, BCA Ops] = %v", items)
	}
}

func asMessages[M proto.Message](items map[uint64]M) map[uint64]proto.Message {
	out := make(map[uint64]proto.Message, len(items))
	for k, v := range items {
		out[k] = v
	}

	return out
}

// allZero reports whether every number a metric message carries is 0.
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
