package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// RestockRequestNoteList reads a restock's notes as ONE timeline, the last added on top (`id DESC` —
// a-restocks-notes-are-a-timeline-added-to-never-edited), a page at a time (HARD RULE 9: the notes grow without bound).
//
// Whoever reads the restock reads its notes: RestockRequestDetail's policy, a marked read (the admin team's monitor
// included), and its two-sided scope as the WHERE clause — the raising team or the receiving warehouse; any other team's
// restock reads NotFound. Both teams read both sides' notes.
//
// Three statements: the restock's scope, the count and the page — the last two on restock_notes_restock_idx
// (restock_id, id DESC), so a page costs the same however many notes the table holds.
func (s *Service) RestockRequestNoteList(
	ctx context.Context,
	req *connect.Request[inventoryv1.RestockRequestNoteListRequest],
) (*connect.Response[inventoryv1.RestockRequestNoteListResponse], error) {
	teamID := req.Msg.GetTeamId()
	page := req.Msg.GetPage()

	var rr inventory_service_models.Restock

	err := s.db.
		WithContext(ctx).
		Select("id").
		Where("id = ? AND (team_id = ? OR warehouse_id = ?)", req.Msg.GetRequestId(), teamID, teamID).
		First(&rr).
		Error
	if err != nil {
		return nil, restockErr(err)
	}

	query := s.db.
		WithContext(ctx).
		Model(&inventory_service_models.RestockNote{}).
		Where("restock_id = ?", rr.ID)

	var total int64

	err = query.Count(&total).Error
	if err != nil {
		return nil, restockErr(err)
	}

	var rows []inventory_service_models.RestockNote

	err = query.
		Order("id DESC").
		Offset(pageOffset(page)).
		Limit(int(page.GetLimit())).
		Find(&rows).
		Error
	if err != nil {
		return nil, restockErr(err)
	}

	notes := make([]*inventoryv1.RestockNote, 0, len(rows))
	for i := range rows {
		notes = append(notes, restockNoteToProto(&rows[i]))
	}

	return connect.NewResponse(&inventoryv1.RestockRequestNoteListResponse{
		Notes:    notes,
		PageInfo: pageInfo(page, total),
	}), nil
}
