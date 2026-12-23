package san_metric_test

import (
	"context"
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1/expensev1metric"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1metric"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1metric"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1metric"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1metric"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1metric"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1metric"
)

// EVERY METRIC SERVICE SENDS THE CHECKS' REFUSALS AS ITS OWN ERROR (each-service-declares-its-refusals-as-one-error-oneof,
// ⚠ (2)): each generated MetricSearch / MetricData answers a refusal with the service's `<Service>Error`, its
// `metric_refused` case carrying the MetricRefusal — the code and the English sentence as before. Two requests reach a
// refusal before any query is built: a MetricData asking for no metric, and a MetricSearch sorting by a metric the
// service does not serve.

type metricService struct {
	name   string
	search func(context.Context, *analytic_basev1.MetricSort) error
	data   func(context.Context) error
	// refused reads the MetricRefusal out of the service's own wrapper — nil when the detail is not it.
	refused func(proto.Message) *analytic_basev1.MetricRefusal
}

func metricServices() []metricService {
	return []metricService{
		{
			name: "expense",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := expensev1metric.ExpenseAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&expensev1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := expensev1metric.ExpenseAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&expensev1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*expensev1.ExpenseServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
		{
			name: "financial_account",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := financial_accountv1metric.FinancialAccountAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&financial_accountv1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := financial_accountv1metric.FinancialAccountAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&financial_accountv1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*financial_accountv1.FinancialAccountServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
		{
			name: "inventory",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := inventoryv1metric.InventoryAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&inventoryv1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := inventoryv1metric.InventoryAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&inventoryv1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*inventoryv1.InventoryServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
		{
			name: "liability",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := liabilityv1metric.LiabilityAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&liabilityv1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := liabilityv1metric.LiabilityAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&liabilityv1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*liabilityv1.LiabilityServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
		{
			name: "selling",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := sellingv1metric.OrderAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&sellingv1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := sellingv1metric.OrderAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&sellingv1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*sellingv1.SellingServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
		{
			name: "settlement",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := settlementv1metric.SettlementAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&settlementv1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := settlementv1metric.SettlementAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&settlementv1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*settlementv1.SettlementServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
		{
			name: "supplier",
			search: func(ctx context.Context, sort *analytic_basev1.MetricSort) error {
				_, err := supplierv1metric.SupplierAnalyticServiceMetrics{}.MetricSearch(ctx,
					connect.NewRequest(&supplierv1.MetricSearchRequest{Sort: sort}))

				return err
			},
			data: func(ctx context.Context) error {
				_, err := supplierv1metric.SupplierAnalyticServiceMetrics{}.MetricData(ctx,
					connect.NewRequest(&supplierv1.MetricDataRequest{}))

				return err
			},
			refused: func(m proto.Message) *analytic_basev1.MetricRefusal {
				wrapper, ok := m.(*supplierv1.SupplierServiceError)
				if !ok {
					return nil
				}

				return wrapper.GetMetricRefused()
			},
		},
	}
}

func TestEveryMetricServiceRefusesAsItsOwnError(t *testing.T) {
	ctx := context.Background()

	for _, s := range metricServices() {
		t.Run(s.name, func(t *testing.T) {
			checks := []struct {
				what     string
				err      error
				sentence string
				want     *analytic_basev1.MetricRefusal
			}{
				{"MetricData asking for no metric", s.data(ctx), "no metric asked",
					&analytic_basev1.MetricRefusal{Reason: analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_NO_METRIC}},
				{"MetricSearch sorting by a metric it does not serve",
					s.search(ctx, &analytic_basev1.MetricSort{MetricId: "metrics/elsewhere"}),
					`this service does not serve "metrics/elsewhere"`,
					&analytic_basev1.MetricRefusal{
						Reason:   analytic_basev1.MetricRefusalReason_METRIC_REFUSAL_REASON_METRIC_NOT_SERVED,
						MetricId: "metrics/elsewhere",
					}},
			}

			for _, c := range checks {
				var refused *connect.Error
				if !errors.As(c.err, &refused) {
					t.Fatalf("%s: want a connect error, got %T %v", c.what, c.err, c.err)
				}

				if refused.Code() != connect.CodeInvalidArgument || refused.Message() != c.sentence {
					t.Fatalf("%s: want InvalidArgument %q, got %s %q", c.what, c.sentence, refused.Code(), refused.Message())
				}

				details := refused.Details()
				if len(details) != 1 {
					t.Fatalf("%s: want the service's wrapper as the one detail, got %d", c.what, len(details))
				}

				value, err := details[0].Value()
				if err != nil {
					t.Fatalf("%s: %v", c.what, err)
				}

				got := s.refused(value)
				if !proto.Equal(got, c.want) {
					t.Fatalf("%s: want the %s wrapper's metric_refused %v, got %T %v", c.what, s.name, c.want, value, value)
				}
			}
		})
	}
}
