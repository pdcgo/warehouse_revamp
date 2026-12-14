package selling_v1

import (
	"context"
	"strconv"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/reflect/protoreflect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// MetricData FILLS the keys a search returned with every asked order metric — or, grouped by SUMMARY with no keys,
// reads the headline: the same figures over the whole scope (the-headline-is-the-metric-grouped-by-summary).
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back for every asked metric, one with nothing in the scope all zero — never missing. An asked 0 matches
//     nothing (the-headline-is-the-sum-of-its-rows, owner 2026-11-30): it comes back all zero.
//   - One answer per asked metric, in the asked order (one-call-answers-every-asked-metric).
//   - A warehouse's money fields on an order metric are UNSET, never 0 (a-warehouse-sees-no-seller-money); Warehouse
//     Fee's amount is set for it (a-warehouse-sees-its-own-fee-amount). Order status moves is counts only, every one
//     set for a warehouse.
//   - Order status moves reads one report value per count (ordersMovesMetric); its rows group by value like any other's.
//
// ONE statement for all the asked metrics, after the reader's team type: grouped by metric and key.
func (a *Analytic) MetricData(
	ctx context.Context,
	req *connect.Request[sellingv1.MetricDataRequest],
) (*connect.Response[sellingv1.MetricDataResponse], error) {
	msg := req.Msg

	metrics := make([]*orderMetric, 0, len(msg.GetMetricIds()))

	for _, id := range msg.GetMetricIds() {
		metric, err := orderMetricByID(id)
		if err != nil {
			return nil, err
		}

		metrics = append(metrics, metric)
	}

	filters, err := parseMetricFilters(msg.GetFilters(), metrics)
	if err != nil {
		return nil, err
	}

	reader, err := a.readerOf(ctx, msg.GetTeamId())
	if err != nil {
		return nil, err
	}

	var datas []*sellingv1.MetricData

	switch {
	case msg.GetGroupBy() == analytic_basev1.GroupType_GROUP_TYPE_SUMMARY:
		datas, err = a.metricSummary(ctx, reader, filters, metrics, msg.GetKeys())
	default:
		datas, err = a.metricByKey(ctx, reader, filters, metrics, msg.GetGroupBy(), msg.GetKeys())
	}

	if err != nil {
		return nil, err
	}

	asOf, err := a.asOf(ctx)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&sellingv1.MetricDataResponse{MetricDatas: datas, AsOfUnix: asOf}), nil
}

// asOf is when this service last folded an event — the newest claim in `order_event_logs`, unix seconds; 0 before the first
// (a-money-metric-says-as-of-when). One time for the service: every metric it serves is folded by the same fold.
// Indexed on created_at (migration 00031), so it is one index read.
func (a *Analytic) asOf(ctx context.Context) (int64, error) {
	var unix int64

	err := a.db.WithContext(ctx).
		Raw(`SELECT COALESCE(EXTRACT(EPOCH FROM MAX(created_at))::bigint, 0) FROM order_event_logs`).
		Scan(&unix).
		Error
	if err != nil {
		return 0, dbError(err)
	}

	return unix, nil
}

// reportSumsRow is one grouped row of a summary: which metric, and its sums.
type reportSumsRow struct {
	Metric string
	selling_service_models.OrderMetricColumns
}

// reportDayRow and reportIDRow are one grouped row of a fill, keyed by a period or by an id.
type reportDayRow struct {
	Metric string
	Key    time.Time
	selling_service_models.OrderMetricColumns
}

type reportIDRow struct {
	Metric string
	Key    uint64
	selling_service_models.OrderMetricColumns
}

func (a *Analytic) metricSummary(
	ctx context.Context,
	reader metricReader,
	filters metricFilters,
	metrics []*orderMetric,
	keys *analytic_basev1.MetricKeys,
) ([]*sellingv1.MetricData, error) {
	if keys.GetK() != nil {
		return nil, invalidMetric("a summary takes no keys")
	}

	var rows []reportSumsRow

	err := reportRows(a.db.WithContext(ctx), reader, filters, metrics).
		Select("r.metric AS metric, " + reportSums).
		Group("r.metric").
		Scan(&rows).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	sums := map[string]selling_service_models.OrderMetricColumns{}
	for _, row := range rows {
		sums[row.Metric] = row.OrderMetricColumns
	}

	datas := make([]*sellingv1.MetricData, 0, len(metrics))

	for _, metric := range metrics {
		data := &sellingv1.MetricData{}
		reflected := data.ProtoReflect()
		of := func(report string) selling_service_models.OrderMetricColumns { return sums[report] }

		reflected.Set(oneofField(reflected, metric, "_summary"),
			protoreflect.ValueOfMessage(metricMessage(metric, of, metric.showsMoney(reader))))

		datas = append(datas, data)
	}

	return datas, nil
}

func (a *Analytic) metricByKey(
	ctx context.Context,
	reader metricReader,
	filters metricFilters,
	metrics []*orderMetric,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
) ([]*sellingv1.MetricData, error) {
	key, err := keyOf(group, metrics)
	if err != nil {
		return nil, err
	}

	query := reportRows(a.db.WithContext(ctx), reader, filters, metrics).
		Select("r.metric AS metric, " + key.sql + " AS key, " + reportSums).
		Group("r.metric, " + key.sql)

	// asked is every asked key, as text and as the response map's key; filled is report value → key text → sums.
	type askedKey struct {
		text   string
		mapKey protoreflect.MapKey
	}

	var asked []askedKey

	filled := map[string]map[string]selling_service_models.OrderMetricColumns{}
	for _, metric := range metrics {
		for _, report := range metric.reports {
			filled[report] = map[string]selling_service_models.OrderMetricColumns{}
		}
	}

	suffix := "_by_id"

	if key.isDay {
		suffix = "_by_day"

		if keys.GetDays() == nil {
			return nil, invalidMetric("%s is keyed by days", group)
		}

		days := keys.GetDays().GetDays()

		for _, raw := range days {
			day, err := time.Parse(metricDateLayout, raw)
			if err != nil {
				return nil, invalidMetric("%q is not a day", raw)
			}

			// A period is keyed by its FIRST day — any other day of it names no row, and would come back a quiet zero.
			if !periodStart(group, day).Equal(day) {
				return nil, invalidMetric("%s is not the first day of its %s period", raw, group)
			}

			asked = append(asked, askedKey{text: raw, mapKey: protoreflect.ValueOfString(raw).MapKey()})
		}

		if len(days) > 0 {
			var rows []reportDayRow

			err = query.Where(key.sql+" IN ?", days).Scan(&rows).Error
			if err != nil {
				return nil, dbError(err)
			}

			for _, row := range rows {
				filled[row.Metric][row.Key.Format(metricDateLayout)] = row.OrderMetricColumns
			}
		}
	} else {
		if keys.GetIds() == nil {
			return nil, invalidMetric("%s is keyed by ids", group)
		}

		ids := keys.GetIds().GetIds()
		for _, id := range ids {
			asked = append(asked, askedKey{text: strconv.FormatUint(id, 10), mapKey: protoreflect.ValueOfUint64(id).MapKey()})
		}

		// An asked 0 is looked up nowhere (san_metric.IDsToFill): a row recording no creator, shop, seller or warehouse
		// is no row of an id group here (MetricSearch), so key 0 comes back all zero — never those orders.
		lookup := san_metric.IDsToFill(ids)

		if len(lookup) > 0 {
			var rows []reportIDRow

			err = query.Where(key.sql+" IN ?", lookup).Scan(&rows).Error
			if err != nil {
				return nil, dbError(err)
			}

			for _, row := range rows {
				filled[row.Metric][strconv.FormatUint(row.Key, 10)] = row.OrderMetricColumns
			}
		}
	}

	datas := make([]*sellingv1.MetricData, 0, len(metrics))

	for _, metric := range metrics {
		data := &sellingv1.MetricData{}
		reflected := data.ProtoReflect()
		field := oneofField(reflected, metric, suffix)

		keyed := reflected.NewField(field).Message()
		items := keyed.Mutable(keyed.Descriptor().Fields().ByName("items")).Map()

		// Every asked key, zero where nothing happened — never missing (the-rows-are-the-keys-step-one-sends).
		for _, k := range asked {
			of := func(report string) selling_service_models.OrderMetricColumns { return filled[report][k.text] }

			items.Set(k.mapKey, protoreflect.ValueOfMessage(metricMessage(metric, of, metric.showsMoney(reader))))
		}

		reflected.Set(field, protoreflect.ValueOfMessage(keyed))
		datas = append(datas, data)
	}

	return datas, nil
}

// oneofField is MetricData's case for one metric — `<prefix>_by_id`, `_by_day` or `_summary`. Named in the proto, so a
// metric added there is answered here without a case per metric.
func oneofField(data protoreflect.Message, metric *orderMetric, suffix string) protoreflect.FieldDescriptor {
	field := data.Descriptor().Fields().ByName(protoreflect.Name(metric.oneof + suffix))
	if field == nil {
		panic("order metrics: MetricData has no case " + metric.oneof + suffix)
	}

	return field
}
