package liability_v1

import (
	"context"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

// pairWaiting answers the position list's WAITING slice — for each counterparty of the page, the payments still
// waiting on the pair, BOTH WAYS: this team's own to it (waiting for ITS accept) and its to this team (waiting for this
// team's). The team page's two cards read it (the-team-page-links-its-payments-to-pembayaran): *Pembayaran saya
// menunggu* and *Menunggu persetujuan Anda*, each a count and a total.
//
// ⚠ THE SERVER SUMS, over every waiting payment of the pair — never the screen over a loaded page of payments, which
// would leave out whatever sat on page 2.
//
// ONE QUERY, both sides, bounded by the page's counterparties: each arm of the OR reads its own index —
// `liability_payments_payer_status_idx (payer_team_id, status, …)` for this team's, `liability_payments_awaiting_idx
// (creditor_team_id, status, …)` for theirs — and only RECORDED rows, the few still waiting. Asked only when the request
// names the slice, so the list and the menu's count never pay for it.
//
// Only RECORDED waits. A confirmed payment is done, a rejected one refused, and a cancelled one taken back by its payer
// before anybody decided — awaitingConfirmation's own rule.
//
// Every counterparty asked about is in the answer, one with nothing waiting at zeros: a card at 0 still shows.
func (s *Service) pairWaiting(
	ctx context.Context,
	teamID uint64,
	counterpartyIDs []uint64,
) (map[uint64]*liabilityv1.LiabilityPairWaiting, error) {
	out := make(map[uint64]*liabilityv1.LiabilityPairWaiting, len(counterpartyIDs))
	for _, id := range counterpartyIDs {
		out[id] = &liabilityv1.LiabilityPairWaiting{CounterpartyId: id}
	}

	if len(counterpartyIDs) == 0 {
		return out, nil
	}

	type row struct {
		PayerTeamID    uint64
		CreditorTeamID uint64
		Waiting        uint32
		Total          float64
	}

	var rows []row

	err := s.db.
		WithContext(ctx).
		Model(&liability_service_models.LiabilityPayment{}).
		Select("payer_team_id, creditor_team_id, COUNT(*) AS waiting, SUM(amount) AS total").
		Where("status = ?", paymentRecorded).
		// ⚠ GROUPED in its own parentheses — the two arms are an OR, and without the group `status = ?` would bind to
		// the first arm alone and count every decided payment this team received.
		Where(
			s.db.
				Where("payer_team_id = ? AND creditor_team_id IN ?", teamID, counterpartyIDs).
				Or("creditor_team_id = ? AND payer_team_id IN ?", teamID, counterpartyIDs),
		).
		Group("payer_team_id, creditor_team_id").
		Scan(&rows).
		Error
	if err != nil {
		return nil, err
	}

	for i := range rows {
		if rows[i].PayerTeamID == teamID {
			// This team paid: waiting on the counterparty, the creditor.
			w := out[rows[i].CreditorTeamID]
			if w == nil {
				continue
			}

			w.MineCount = rows[i].Waiting
			w.MineAmount = rows[i].Total

			continue
		}

		// The counterparty paid this team: waiting on THIS team.
		w := out[rows[i].PayerTeamID]
		if w == nil {
			continue
		}

		w.TheirsCount = rows[i].Waiting
		w.TheirsAmount = rows[i].Total
	}

	return out, nil
}
