package settlement_importer_v1

import (
	"context"
	"errors"
	"strings"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_marketplace"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
)

// TiktokStatementSync posts the settled TikTok rows a person picked in the extension, each under TikTok's own
// statement_detail_id (the-extension-syncs-tiktok-statement-transactions) — exactly as ShopeeWalletSync posts Shopee's
// wallet transactions: the file import's policy, row by row — the same shop check, the same order lookup across the
// team, the same other-shop refusal (per row, never the whole call), the same user_id rule, post and outcomes — KEPT
// LIKE AN UPLOAD (an uploaded_files row of kind `extension`, platform TikTok, its lines on sheet *Transaksi*), so the
// import pages list it and TiktokStatementSyncState answers SYNCED from the importer's own tables. A row books as the
// TikTok file's row of the same *Type* would, an order's affiliate commission as its own affiliate_fee line.
//
//  0. the rows — one that is not settled, or an order without its commission, refuses the call before anything is read
//  1. the shop check — refused as a whole before anything is read or written
//  2. the shop's file line (by Jakarta day), and every order id in one call
//  3. each row read as the file's: the date line → another shop's order → the type → the money (the commission split)
//  4. its own row, running — then every line posted or recorded
//  5. done
//
// ⚠ Steps 3–5 run WITHOUT the request's cancellation (as an import does): a panel closed mid-call must not turn the
// rest of a selection into lines held as "refused".
func (s *Service) TiktokStatementSync(
	ctx context.Context,
	req *connect.Request[settlement_importerv1.TiktokStatementSyncRequest],
) (*connect.Response[settlement_importerv1.TiktokStatementSyncResponse], error) {
	msg := req.Msg
	uploader := uploaderFrom(ctx)
	rows := tiktokStatementRowsOf(msg.GetTransactions())

	// 0 · THE ROWS — only settled ones, and an order with its commission (as a file with no Affiliate column is refused).
	err := tiktokStatementRefusal(rows, true)
	if err != nil {
		return nil, err
	}

	// 1 · THE SHOP CHECK — the import's own (the-shop-is-checked-before-the-file-is-stored).
	shop, refusal, code := s.checkShopCode(ctx, msg.GetTeamId(), msg.GetShopId(), marketplacev1.Marketplace_MARKETPLACE_TIKTOK, uploader)
	if refusal != "" {
		return nil, connect.NewError(code, errors.New(refusal))
	}

	// 2 · THE FILE LINE, AND THE ORDERS — one read, one call.
	fileLine, err := s.fileLineAt(ctx, tiktokDateLine, msg.GetTeamId(), shop.ID)
	if err != nil {
		return nil, dbError(err)
	}

	funds := make([]record, 0, len(rows))
	for _, row := range rows {
		funds = append(funds, tiktokStatementRecord(row, fileLine))
	}

	found := map[string][]OrderRef{}

	refs := refsOf(funds)
	if len(refs) > 0 {
		found, err = s.orders.OrdersByRefs(ctx, msg.GetTeamId(), refs)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable,
				errors.New("The orders could not be looked up — nothing was synced: "+rpcMessage(err)))
		}
	}

	// 3 · EVERY ROW, READ AS THE FILE'S.
	work := context.WithoutCancel(ctx)
	foreignNames := map[uint64]string{}
	lines := make([][]record, len(rows))
	total := 0

	for i, row := range rows {
		rec := funds[i]

		// ANOTHER SHOP'S ORDER (a-file-with-another-shops-orders-is-refused) — refused for this row only.
		if row.orderID != "" {
			foreign, _ := foreignShop(map[string][]OrderRef{row.orderID: found[row.orderID]}, shop.ID)
			if foreign != 0 {
				name, seen := foreignNames[foreign]
				if !seen {
					name = s.shopName(work, msg.GetTeamId(), foreign, uploader)
					foreignNames[foreign] = name
				}

				rec.hold(reasonOtherShop, name)
			}
		}

		lines[i] = tiktokStatementLines(rec, row)
		total += len(lines[i])
	}

	// 4 · ITS OWN ROW, then every line.
	from, to := periodOf(funds)
	file := settlement_importer_service_models.UploadedFile{
		TeamID:          msg.GetTeamId(),
		ShopID:          shop.ID,
		Platform:        san_marketplace.ToText(marketplacev1.Marketplace_MARKETPLACE_TIKTOK),
		Kind:            kindExtension,
		PeriodFrom:      dateOf(from),
		PeriodTo:        dateOf(to),
		Status:          statusRunning,
		RowsTotal:       total,
		CreatedByUserID: uploader,
		PrimaryUserID:   shop.PrimaryUserID,
		IsOverride:      san_auth.IsOverride(ctx),
	}

	err = s.db.WithContext(work).Create(&file).Error
	if err != nil {
		return nil, dbError(err)
	}

	out := &settlement_importerv1.TiktokStatementSyncResponse{
		UploadedFileId: file.ID,
		FileLineDay:    dayText(fileLine),
	}
	lineNo := 0

	for i, row := range rows {
		settled := make([]settledLine, 0, len(lines[i]))

		for j := range lines[i] {
			lineNo++

			line, _, text, err := s.settleLine(work, &file, shop, lineNo, &lines[i][j], found)
			if err != nil {
				return nil, dbError(err)
			}

			settled = append(settled, settledLine{line: line, text: text})
		}

		out.Results = append(out.Results, tiktokStatementResult(row.id, settled))
	}

	// 5 · DONE.
	finished := s.now()
	file.Status = statusDone
	file.FinishedAt = &finished

	err = s.saveFile(work, &file)
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(out), nil
}

// settledLine is one line as written, and the import's words for it.
type settledLine struct {
	line settlement_importer_service_models.UploadedFileLine
	text string
}

// tiktokStatementResult is one row's answer from its lines: the fund's order, every line's words, and the outcome
// (tiktokStatementOutcome).
func tiktokStatementResult(id string, lines []settledLine) *settlement_importerv1.TiktokStatementSyncResult {
	texts := make([]string, 0, len(lines))
	for _, l := range lines {
		texts = append(texts, l.text)
	}

	return &settlement_importerv1.TiktokStatementSyncResult{
		StatementDetailId: id,
		Outcome:           tiktokStatementOutcome(lines),
		OrderId:           lines[0].line.OrderID,
		Message:           strings.Join(texts, walletTextSeparator),
	}
}

// tiktokStatementOutcome is a row's outcome — its fund's, unless its commission did not land beside it: with the fund
// posted or already there, a commission posted now reads POSTED and one that could not post reads as it did (FAILED —
// syncing the row again retries it, the fund answering already there). A fund that did not land answers for the pair:
// every decision before the post is the commission's too (withCommission).
func tiktokStatementOutcome(lines []settledLine) settlement_importerv1.TiktokStatementSyncOutcome {
	const (
		posted   = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_POSTED
		existing = settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_ALREADY_THERE
	)

	outcome := tiktokLineOutcome(lines[0].line.Outcome, lines[0].line.Reason)

	for _, fee := range lines[1:] {
		feeOutcome := tiktokLineOutcome(fee.line.Outcome, fee.line.Reason)

		switch {
		case outcome != posted && outcome != existing:
		case feeOutcome == posted:
			outcome = posted
		case feeOutcome != existing:
			outcome = feeOutcome
		}
	}

	return outcome
}

// tiktokLineOutcome is a line's outcome and reason as the TikTok sync names it.
func tiktokLineOutcome(outcome, reason string) settlement_importerv1.TiktokStatementSyncOutcome {
	switch {
	case outcome == outcomePosted:
		return settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_POSTED
	case outcome == outcomeExisting:
		return settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_ALREADY_THERE
	case reason == reasonBeforeFileLine:
		return settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_BEFORE_FILE_LINE
	case reason == reasonUnmappedType:
		return settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_NOT_MAPPED
	case reason == reasonOtherShop:
		return settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_REFUSED_OTHER_SHOP
	default:
		return settlement_importerv1.TiktokStatementSyncOutcome_TIKTOK_STATEMENT_SYNC_OUTCOME_FAILED
	}
}
