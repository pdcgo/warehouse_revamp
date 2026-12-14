package liability_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

// LiabilityPositionAsOf answers LiabilityPositionList's two tiles — what the other teams owe this team, and what it owes
// them — as they stood at the END of a Jakarta day: the financial report's Piutang / Utang antar tim at a period's last
// day (#450). The list itself reads `liability_balances`, which is only ever NOW.
//
// FROM THE LEDGER. Each leg stores the balance it left (`balance_after`, the upsert's RETURNING in postLeg), so a pair's
// balance at a moment is the `balance_after` of its last leg posted before it. "Last" is the LEG ID: a pair's legs are
// written under its balance row's lock (moveBalance's upsert), so within a pair the id order IS the posting order — and
// the pair index `(team_id, counterparty_id, id DESC)` hands that leg over in one probe.
//
// The pairs are the team's `liability_balances` rows — the projection is written in the same transaction as every
// leg, so it holds exactly the pairs that have legs. A pair whose first leg came after the day has no leg before the
// bound and drops out of the join: it owed nothing yet.
//
// THE SUMS ARE THE TILES' (sumPositions), so a day at or after the last leg reads exactly LiabilityPositionList's
// totals — the twin test pins it.
func (s *Service) LiabilityPositionAsOf(
	ctx context.Context,
	req *connect.Request[liabilityv1.LiabilityPositionAsOfRequest],
) (*connect.Response[liabilityv1.LiabilityPositionAsOfResponse], error) {
	// A pattern is not validity ("2026-02-31" matches), and a handler called in-process gets no validation interceptor.
	day, err := time.ParseInLocation(dateLayout, req.Msg.GetDay(), jakarta)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errBadDate)
	}

	// The END of the day: the next JAKARTA midnight, half-open (the-liability-day-is-the-jakarta-day) — a leg posted at
	// 23:59 WIB is the day's; one at 00:30 WIB the next morning is not, though its UTC date is still the day's.
	end := day.AddDate(0, 0, 1)

	lastLeg := s.db.
		Model(&liability_service_models.LiabilityLog{}).
		Select("balance_after").
		Where("team_id = pair.team_id AND counterparty_id = pair.counterparty_id").
		Where("created_at < ?", end).
		Order("id DESC").
		Limit(1)

	positions := s.db.
		Table("liability_balances AS pair").
		Select("leg.balance_after AS balance").
		Joins("CROSS JOIN LATERAL (?) AS leg", lastLeg).
		// The team_id clause IS the scope check — one team can never read another's positions by id.
		Where("pair.team_id = ?", req.Msg.GetTeamId())

	receivable, payable, err := sumPositions(s.db.WithContext(ctx).Table("(?) AS positions", positions))
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&liabilityv1.LiabilityPositionAsOfResponse{
		TotalReceivable: receivable,
		TotalPayable:    payable,
	}), nil
}
