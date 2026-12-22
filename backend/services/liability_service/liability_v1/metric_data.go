package liability_v1

import (
	"context"
	"database/sql"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
)

// MetricData FILLS the keys a search returned with every asked Hutang & Piutang metric — or, grouped by SUMMARY with no
// keys, reads the headline: the same figures over the whole window (analytic-gains-a-hutang-and-piutang-category).
// GENERATED (liabilityv1metric.LiabilityAnalyticServiceMetrics); this service's part is the query (metric_query.go):
//
//   - The filters scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters): every asked key
//     comes back for every asked metric. A team with no leg before the window's end is zero, and so is a period outside
//     the window. A quiet period or a quiet pair carries its position.
//   - Awal and Akhir are POSITIONS (a-position-is-its-own-stat-type) — the key's two edges, Jakarta midnights, split per
//     pair then summed, never summed over periods. The headline's are the window's two edges. Perubahan = Akhir − Awal.
//   - The root team reads every team: by COUNTERPARTY a row per team with its own totals, by time every team's totals.
//   - One answer per asked metric, in the asked order (one-call-answers-every-asked-metric), each through its own query
//     (one-interface-per-metric).
//   - `as_of_unix` is the read's own time: each leg is written in its posting's own transaction.
//
// ⚠ ONE SNAPSHOT FOR THE WHOLE ANSWER. Each metric is its own statement, and a statement sees the ledger as of its own
// start: Hutang and Piutang asked together were read at two moments, and a movement posted between them was in one and
// not the other — the root team's Hutang ≠ its Piutang, the identity of given 11, broken on read after read by the race
// audit (metric_data_race_test.go). So the statements run in one READ ONLY, REPEATABLE READ transaction: one snapshot,
// no lock taken, nothing a writer waits on.
func (s *Service) MetricData(
	ctx context.Context,
	req *connect.Request[liabilityv1.MetricDataRequest],
) (*connect.Response[liabilityv1.MetricDataResponse], error) {
	var res *connect.Response[liabilityv1.MetricDataResponse]

	err := s.db.
		WithContext(ctx).
		Transaction(func(tx *gorm.DB) error {
			var err error

			res, err = metricsOn(tx).MetricData(ctx, req)

			return err
		}, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		// The generated read's own answer (an InvalidArgument, a read error) as it is; a snapshot that could not open
		// is the database's.
		var answered *connect.Error
		if errors.As(err, &answered) {
			return nil, answered
		}

		return nil, dbError(err)
	}

	return res, nil
}
