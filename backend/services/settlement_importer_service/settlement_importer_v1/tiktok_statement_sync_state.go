package settlement_importer_v1

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
)

// TiktokStatementSyncState answers what the extension's panel draws for the TikTok rows on screen — synced already, on
// or before the shop's file day, type not mapped, or syncable — and the shop's file day itself
// (the-extension-syncs-tiktok-statement-transactions, as ShopeeWalletSyncState does for Shopee: one read for the rows
// on screen).
//
// A READ (NO_SIDE_EFFECTS): the rows' own check (only settled ones), the shop check, the file line, and ONE lookup of
// every line the rows' syncs wrote among the shop's synced lines — each row's own key and its affiliate commission's —
// the importer's own tables, since settlement has no lookup by unique id. Same checks as the sync, in the same order;
// whose order a row belongs to is the sync's to say (it is not on screen).
func (s *Service) TiktokStatementSyncState(
	ctx context.Context,
	req *connect.Request[settlement_importerv1.TiktokStatementSyncStateRequest],
) (*connect.Response[settlement_importerv1.TiktokStatementSyncStateResponse], error) {
	msg := req.Msg
	rows := tiktokStatementStateRowsOf(msg.GetRows())

	err := tiktokStatementRefusal(rows, false)
	if err != nil {
		return nil, err
	}

	shop, refusal, code := s.checkShopCode(ctx, msg.GetTeamId(), msg.GetShopId(), marketplacev1.Marketplace_MARKETPLACE_TIKTOK, uploaderFrom(ctx))
	if refusal != "" {
		return nil, connect.NewError(code, errors.New(refusal))
	}

	fileLine, err := s.fileLineAt(ctx, tiktokDateLine, msg.GetTeamId(), shop.ID)
	if err != nil {
		return nil, dbError(err)
	}

	// The state rows carry no commission, so both keys are asked for every row: a row with none has no line under the
	// second, and that absence is what tiktokStatementWhole reads.
	keys := make([]string, 0, 2*len(rows))
	for _, row := range rows {
		key := tiktokStatementKeyPrefix + row.id
		keys = append(keys, key, key+affiliateKeySuffix)
	}

	landed, err := s.tiktokLinesLanded(ctx, msg.GetTeamId(), shop.ID, keys)
	if err != nil {
		return nil, dbError(err)
	}

	out := &settlement_importerv1.TiktokStatementSyncStateResponse{FileLineDay: dayText(fileLine)}

	for _, row := range rows {
		out.Items = append(out.Items, &settlement_importerv1.TiktokStatementSyncStateItem{
			StatementDetailId: row.id,
			State:             tiktokStatementState(row, fileLine, landed),
		})
	}

	return connect.NewResponse(out), nil
}

// tiktokLinesLanded answers, for each key a sync of the shop wrote a line under, whether one of its lines posted or
// was already there (true) or none did (false: held every time — refused by settlement, another shop's order, …); a
// key no sync wrote is absent. One read on 00008's partial index — its predicate repeated as a LITERAL, or a generic
// plan cannot prove it applies — grouped, since a row synced again writes its keys again.
func (s *Service) tiktokLinesLanded(ctx context.Context, teamID, shopID uint64, keys []string) (map[string]bool, error) {
	var found []struct {
		UniqueID string
		Landed   bool
	}

	err := s.db.
		WithContext(ctx).
		Raw(`SELECT l.unique_id, bool_or(l.outcome IN ('posted', 'existing')) AS landed
FROM uploaded_file_lines l
JOIN uploaded_files f ON f.id = l.uploaded_file_id
WHERE l.sheet = '`+tiktokStatementSheet+`' AND l.unique_id IN ?
  AND f.team_id = ? AND f.shop_id = ? AND f.kind = ?
GROUP BY l.unique_id`, keys, teamID, shopID, kindExtension).
		Scan(&found).
		Error
	if err != nil {
		return nil, err
	}

	out := make(map[string]bool, len(found))
	for _, key := range found {
		out[key.UniqueID] = key.Landed
	}

	return out, nil
}

// tiktokStatementWhole is whether a row is SYNCED: EVERY line its sync writes landed (backlog #363, ⚠ my spec from
// the-extension-syncs-tiktok-statement-transactions) — its own key, and its affiliate commission's whenever a sync of
// the shop wrote one. A fund that posted while its commission could not is not synced: the row stays SYNCABLE, and
// syncing it again posts the commission (the fund answering already there).
func tiktokStatementWhole(id string, landed map[string]bool) bool {
	key := tiktokStatementKeyPrefix + id
	commission, written := landed[key+affiliateKeySuffix]

	return landed[key] && (!written || commission)
}

// tiktokStatementState is one row's answer: SYNCED first, then the sync's own decisions in its order.
func tiktokStatementState(
	row tiktokStatementRow,
	fileLine time.Time,
	landed map[string]bool,
) settlement_importerv1.TiktokStatementSyncState {
	if tiktokStatementWhole(row.id, landed) {
		return settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCED
	}

	rec := tiktokStatementRecord(row, fileLine)
	classifyTiktokStatement(&rec, row)

	switch rec.reason {
	case reasonBeforeFileLine:
		return settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_BEFORE_FILE_LINE
	case reasonUnmappedType:
		return settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_NOT_MAPPED
	default:
		return settlement_importerv1.TiktokStatementSyncState_TIKTOK_STATEMENT_SYNC_STATE_SYNCABLE
	}
}
