package liability_v1

import (
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
)

// The metrics' own group refusal (each-service-declares-its-refusals-as-one-error-oneof): the code and English sentence
// the query's san_metric.Invalidf sent before, byte for byte, and its LiabilityServiceError case.
func TestMetricGroupUnread(t *testing.T) {
	err := metricGroupUnread(analytic_basev1.GroupType_GROUP_TYPE_SHOP)

	var refused *connect.Error
	if !errors.As(err, &refused) {
		t.Fatalf("%v is not a Connect error", err)
	}

	if refused.Code() != connect.CodeInvalidArgument || refused.Message() != "GROUP_TYPE_SHOP is not a group this service reads" {
		t.Fatalf("got %s %q", refused.Code(), refused.Message())
	}

	details := refused.Details()
	if len(details) != 1 {
		t.Fatalf("want one detail, got %d", len(details))
	}

	value, err := details[0].Value()
	if err != nil {
		t.Fatal(err)
	}

	want := &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_MetricGroupUnread{MetricGroupUnread: &liabilityv1.MetricGroupUnreadError{}},
	}
	if !proto.Equal(value, want) {
		t.Fatalf("detail %v, want %v", value, want)
	}
}
