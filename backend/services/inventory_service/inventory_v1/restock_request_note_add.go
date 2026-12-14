package inventory_v1

import (
	"context"
	"errors"
	"strings"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// errRestockNoteEmpty refuses a note with no words — empty, or only white space once trimmed.
var errRestockNoteEmpty = errors.New("the note is empty")

// RestockRequestNoteAdd adds ONE note to a restock's timeline (a-restocks-notes-are-a-timeline-added-to-never-edited: the
// owner's "no edit, just append note and sorted by last inserted"). A note is added once and never edited or removed.
//
// WHO: the union of the two note writes before it — the raising selling team's writers and the receiving warehouse's
// members, Root and the Administrator as an override (the request's policy). The SIDE is which of the restock's two teams
// the call is scoped to, read by the same two-sided WHERE as Detail: the raising team (`restocks.team_id`) writes
// *selling*, the receiving warehouse (`restocks.warehouse_id`) *warehouse*; any other team's restock reads NotFound.
//
// WHEN: every status, cancelled and lost included (the-note-is-edited-in-any-status, for adding). From which status the
// warehouse may write stays undecided — not the owner's call — so nothing refuses one.
//
// The note is trimmed; an empty or blank one is InvalidArgument. Nothing else of the restock moves: no money event, and NO
// trail row — the timeline is its own history, writer and time included. No lock is taken: a note changes no row a
// concurrent write reads, so two adds — from one side or both — both land, each with its own id.
func (s *Service) RestockRequestNoteAdd(
	ctx context.Context,
	req *connect.Request[inventoryv1.RestockRequestNoteAddRequest],
) (*connect.Response[inventoryv1.RestockRequestNoteAddResponse], error) {
	note := strings.TrimSpace(req.Msg.GetNote())
	if note == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errRestockNoteEmpty)
	}

	teamID := req.Msg.GetTeamId()

	var rr inventory_service_models.Restock

	err := s.db.
		WithContext(ctx).
		Select("id", "team_id", "warehouse_id").
		Where("id = ? AND (team_id = ? OR warehouse_id = ?)", req.Msg.GetRequestId(), teamID, teamID).
		First(&rr).
		Error
	if err != nil {
		return nil, restockErr(err)
	}

	row, err := addRestockNote(s.db.WithContext(ctx), rr.ID, restockNoteSide(&rr, teamID), note, actorFrom(ctx), overrideFrom(ctx), time.Now())
	if err != nil {
		return nil, restockErr(err)
	}

	return connect.NewResponse(&inventoryv1.RestockRequestNoteAddResponse{
		Note: restockNoteToProto(&row),
	}), nil
}

// restockNoteSide is the side a team writes on a restock it is part of: the raising selling team writes *selling*, the
// receiving warehouse *warehouse*. The caller has already scoped the restock to one of the two.
func restockNoteSide(rr *inventory_service_models.Restock, teamID uint64) string {
	if rr.TeamID == teamID {
		return inventory_service_models.RestockNoteSideSelling
	}

	return inventory_service_models.RestockNoteSideWarehouse
}

// addRestockNote adds one note to the restock's timeline (`restock_notes`), in the caller's transaction when it is given
// one — the timeline's ONE insert: RestockRequestNoteAdd's row and the raise's first note (RestockRequestCreate). The
// caller trims the words and adds nothing for a blank note (the table's CHECK refuses an empty one).
func addRestockNote(
	db *gorm.DB,
	restockID uint64,
	side string,
	note string,
	actor uint64,
	override bool,
	at time.Time,
) (inventory_service_models.RestockNote, error) {
	row := inventory_service_models.RestockNote{
		RestockID:       restockID,
		Side:            side,
		Note:            note,
		CreatedByUserID: actor,
		IsOverride:      override,
		CreatedAt:       at,
	}

	err := db.Create(&row).Error

	return row, err
}

// restockNoteToProto is one note as both teams read it.
func restockNoteToProto(n *inventory_service_models.RestockNote) *inventoryv1.RestockNote {
	side := inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_SELLING
	if n.Side == inventory_service_models.RestockNoteSideWarehouse {
		side = inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_WAREHOUSE
	}

	return &inventoryv1.RestockNote{
		Id:              n.ID,
		RequestId:       n.RestockID,
		Side:            side,
		Note:            n.Note,
		CreatedByUserId: n.CreatedByUserID,
		IsOverride:      n.IsOverride,
		CreatedAtUnix:   n.CreatedAt.Unix(),
	}
}
