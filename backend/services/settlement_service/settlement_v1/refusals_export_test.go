package settlement_v1

import (
	"context"
	"errors"
	"fmt"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1metric"
)

// EveryRefusal is each refusal helper (refusals.go) called with sample facts, keyed by the SettlementServiceError case it
// must set — for refusals_test.go's table (each-service-declares-its-refusals-as-one-error-oneof). Exported to the
// external test package only.
func EveryRefusal() map[string]error {
	// The generated checks' refusal (metric_refused): the generated MetricData asked for no metric.
	_, noMetric := settlementv1metric.SettlementAnalyticServiceMetrics{}.MetricData(context.Background(),
		connect.NewRequest(&settlementv1.MetricDataRequest{}))

	return map[string]error{
		"bad_date":                badDate(),
		"unknown_settlement_type": unknownSettlementType(),
		"unknown_source_type":     unknownSourceType(),
		"initial_needs_order":     initialNeedsOrder(),
		"deduction_needs_order":   deductionNeedsOrder(),
		"adjustment_is_shop_wide": adjustmentIsShopWide(),
		"withdrawal_is_shop_wide": withdrawalIsShopWide(),
		"change_not_finite":       changeNotFinite(),
		"shop_not_the_teams":      shopNotTheTeams(21),
		"no_primary_cs":           noPrimaryCS(),
		"unique_id_taken":         uniqueIDTaken(),
		"wrong_shop":              belongsToAnotherShop(),
		"reverses_unknown":        reversesUnknown(),
		"reversal_not_opposite":   reversalNotOpposite(),
		"already_reversed":        alreadyReversed(),
		"nothing_to_cancel":       nothingToCancel(),
		"sale_already_open":       saleAlreadyOpen(),
		"cancel_exceeds_sale":     cancelExceedsSale(),
		"no_account":              noAccount(),
		"shop_and_person":         shopAndPerson(),
		"window_backwards":        windowBackwards(),
		"retention_unreadable":    retentionUnreadable(errors.New("admin API down")),
		"retention_empty":         retentionEmpty(),
		"outside_retention": outsideRetention(
			time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC),
			time.Date(2026, 11, 22, 0, 0, 0, 0, time.UTC),
		),
		"event_lock_unreadable": eventLockUnreadable(fmt.Errorf("%w: %q", errEventLockUnreadable, "{}")),
		"replay_lock_held":      replayLockHeld(),
		"broker_cannot_seek":    brokerCannotSeek(errors.New("the emulator cannot replay")),
		"metric_group_unread":   metricGroupUnread(analytic_basev1.GroupType_GROUP_TYPE_PRODUCT),
		"metric_refused":        noMetric,
	}
}
