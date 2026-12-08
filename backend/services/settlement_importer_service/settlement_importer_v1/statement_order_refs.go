package settlement_importer_v1

import (
	"context"
	"strings"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
)

// SettlementLogIdsByOrderRef is an IN-PROCESS read beside StatementLinesBySettlementLogIds — settlement's Shop Entries
// search asks it through the composition root (cmd/app_development/settlement_shop_entries.go), never a browser
// (shop-entries-search-the-reference): the settlement log ids whose statement line's ORDER REF holds q —
// case-insensitive, part of the text, trimmed; an empty q asks nothing. It writes nothing.
//
// WHAT THE REFERENCE COLUMN SHOWS IS WHAT IT FINDS: the screen names a line's order ref only for a row the line POSTED
// to the shop because the ref found no order or several (StatementLinesBySettlementLogIds' reason), so only those
// lines are read — a ref that found its order posted to the ORDER, which is no shop row, and a later file that only
// found the row again says nothing the posting line did not.
//
// Scoped by the files' team — the root team reads every team's, as settlement's own reads do — and, when shopID is
// not 0, the files' shop. Walks the team's files (uploaded_files_team_created_idx) and each file's posted lines
// (uploaded_file_lines_file_outcome_idx); the ref itself is a filter, as the order settlement list's q is.
func (s *Service) SettlementLogIdsByOrderRef(
	ctx context.Context,
	teamID uint64,
	shopID uint64,
	q string,
) ([]uint64, error) {
	q = strings.TrimSpace(q)
	if q == "" {
		return nil, nil
	}

	query := s.db.
		WithContext(ctx).
		Table("uploaded_file_lines AS l").
		Joins("JOIN uploaded_files AS f ON f.id = l.uploaded_file_id").
		Select("DISTINCT l.settlement_log_id").
		// The predicate of uploaded_file_lines_shop_ref_idx, as LITERALS: a bound value would leave the planner unable to
		// prove the partial index applies.
		Where(shopRefLines).
		Where(`l.order_ref ILIKE ? ESCAPE '\'`, "%"+escapeLike(q)+"%")

	if teamID != san_auth.RootTeamID {
		query = query.Where("f.team_id = ?", teamID)
	}

	if shopID != 0 {
		query = query.Where("f.shop_id = ?", shopID)
	}

	var ids []uint64

	err := query.
		Order("l.settlement_log_id").
		Scan(&ids).
		Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return ids, nil
}

// shopRefLines is the lines a shop row's ref is read from — posted to the shop because the ref found no order or several.
// It is uploaded_file_lines_shop_ref_idx's predicate word for word (00007).
const shopRefLines = "l.outcome = '" + outcomePosted + "' AND l.reason IN ('" + reasonNoOrder + "', '" + reasonSeveralOrders + "')"

// escapeLike makes q literal inside a LIKE pattern: a `%` or `_` someone types is a character, not a wildcard.
func escapeLike(q string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
}
