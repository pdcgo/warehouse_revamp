package inventory_v1

import (
	"context"
	"strings"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// RestockReceiptHeldByOtherTeam implements [inventoryv1connect.RestockRequestServiceHandler].
//
// A RESI ANOTHER TEAM'S RESTOCK HOLDS — the form's warning (a-reference-in-use-stops-the-restock-form, its 🔄 2026-12-09,
// owner B: *warn but allow*). This team's own restocks are the per-team rule — the form's danger and inventory 00048's
// refusal (restock_reference_in_use.go); this read answers the OTHER half: is a restock of any other team, not
// cancelled, carrying this resi — the same match as 00048's index, letter case and the spaces around it aside, an empty
// one holding nothing.
//
// It answers yes or no and NOTHING else. A selling team cannot read another team's restocks, so the answer carries no
// team, no restock id and no status — only `held`. It holds nothing either: the save goes through, and no write asks it.
//
// One EXISTS over the restocks of every team but the asking one; `btrim` trims spaces only, as the index does, so the
// predicate repeats 00048's word for word (the probe of restock_reference_in_use.go reads the same way).
func (s *Service) RestockReceiptHeldByOtherTeam(
	ctx context.Context,
	req *connect.Request[inventoryv1.RestockReceiptHeldByOtherTeamRequest],
) (*connect.Response[inventoryv1.RestockReceiptHeldByOtherTeamResponse], error) {
	receipt := req.Msg.GetReceipt()

	// btrim's spaces — an empty resi is held by nobody, and nothing is asked.
	if strings.Trim(receipt, " ") == "" {
		return connect.NewResponse(&inventoryv1.RestockReceiptHeldByOtherTeamResponse{}), nil
	}

	var held bool

	err := s.db.
		WithContext(ctx).
		Raw(`SELECT EXISTS (
			SELECT 1 FROM restocks
			WHERE team_id <> ?
				AND status <> 'cancelled' AND btrim(receipt) <> ''
				AND lower(btrim(receipt)) = lower(btrim(?))
		)`, req.Msg.GetTeamId(), receipt).
		Scan(&held).
		Error
	if err != nil {
		return nil, restockErr(err)
	}

	return connect.NewResponse(&inventoryv1.RestockReceiptHeldByOtherTeamResponse{Held: held}), nil
}
