package settlement_importer_v1

import (
	"context"
	"errors"
	"strings"
	"time"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_marketplace"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
)

// ShopeeWalletSync posts the Shopee wallet transactions a person picked in the extension, each under Shopee's own
// transaction id (the-extension-syncs-shopee-wallet-transactions). It is the file import's policy, transaction by
// transaction — the same shop check, the same order lookup across the team, the same other-shop refusal (per
// transaction here, never the whole call), the same user_id rule, post and outcomes — and it is KEPT LIKE AN UPLOAD: an
// uploaded_files row of kind `extension` (no stored document) with one line per transaction, so the import pages list
// it and ShopeeWalletSyncState answers SYNCED from the importer's own tables.
//
//  1. the shop check — refused as a whole before anything is read or written
//  2. the shop's file line, and every order_sn in one call
//  3. its own row, running
//  4. each transaction: the date line → another shop's order → the type and the withdrawal rule → the amount → post
//  5. done
//
// ⚠ Steps 3–5 run WITHOUT the request's cancellation (as an import does): a panel closed mid-call must not turn the
// rest of a selection into lines held as "refused".
func (s *Service) ShopeeWalletSync(
	ctx context.Context,
	req *connect.Request[settlement_importerv1.ShopeeWalletSyncRequest],
) (*connect.Response[settlement_importerv1.ShopeeWalletSyncResponse], error) {
	msg := req.Msg
	uploader := uploaderFrom(ctx)

	// 1 · THE SHOP CHECK — the import's own (the-shop-is-checked-before-the-file-is-stored).
	shop, refusal, code := s.checkShopCode(ctx, msg.GetTeamId(), msg.GetShopId(), marketplacev1.Marketplace_MARKETPLACE_SHOPEE, uploader)
	if refusal != "" {
		return nil, connect.NewError(code, errors.New(refusal))
	}

	// 2 · THE FILE LINE, AND THE ORDERS — one read, one call.
	fileLine, err := s.fileLineAt(ctx, shopeeDateLine, msg.GetTeamId(), shop.ID)
	if err != nil {
		return nil, dbError(err)
	}

	txs := walletTransactionsOf(msg.GetTransactions())

	found := map[string][]OrderRef{}

	refs := walletRefs(txs)
	if len(refs) > 0 {
		found, err = s.orders.OrdersByRefs(ctx, msg.GetTeamId(), refs)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable,
				errors.New("The orders could not be looked up — nothing was synced: "+rpcMessage(err)))
		}
	}

	// 3 · ITS OWN ROW.
	work := context.WithoutCancel(ctx)
	from, to := walletPeriod(txs)
	file := settlement_importer_service_models.UploadedFile{
		TeamID:          msg.GetTeamId(),
		ShopID:          shop.ID,
		Platform:        san_marketplace.ToText(marketplacev1.Marketplace_MARKETPLACE_SHOPEE),
		Kind:            kindExtension,
		PeriodFrom:      dateOf(from),
		PeriodTo:        dateOf(to),
		Status:          statusRunning,
		RowsTotal:       len(txs),
		CreatedByUserID: uploader,
		PrimaryUserID:   shop.PrimaryUserID,
		IsOverride:      san_auth.IsOverride(ctx),
	}

	err = s.db.WithContext(work).Create(&file).Error
	if err != nil {
		return nil, dbError(err)
	}

	// 4 · EVERY TRANSACTION.
	out := &settlement_importerv1.ShopeeWalletSyncResponse{
		UploadedFileId: file.ID,
		FileLineAt:     unixOf(fileLine),
	}
	foreignNames := map[uint64]string{}

	for i, tx := range txs {
		rec := walletRecord(tx, fileLine)

		// ANOTHER SHOP'S ORDER (a-file-with-another-shops-orders-is-refused) — refused for this transaction only.
		if tx.orderSn != "" {
			foreign, _ := foreignShop(map[string][]OrderRef{tx.orderSn: found[tx.orderSn]}, shop.ID)
			if foreign != 0 {
				name, seen := foreignNames[foreign]
				if !seen {
					name = s.shopName(work, file.TeamID, foreign, uploader)
					foreignNames[foreign] = name
				}

				rec.hold(reasonOtherShop, name)
			}
		}

		classifyWallet(&rec, tx)
		rec.amount(signedAmount(tx))

		line, _, text, err := s.settleLine(work, &file, shop, i+1, &rec, found)
		if err != nil {
			return nil, dbError(err)
		}

		out.Results = append(out.Results, &settlement_importerv1.ShopeeWalletSyncResult{
			TransactionId: tx.id,
			Outcome:       walletOutcome(line.Outcome, line.Reason),
			OrderId:       line.OrderID,
			Message:       text,
		})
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

// walletOutcome is a line's outcome and reason as the sync names it.
func walletOutcome(outcome, reason string) settlement_importerv1.ShopeeWalletSyncOutcome {
	switch {
	case outcome == outcomePosted:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_POSTED
	case outcome == outcomeExisting:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_ALREADY_THERE
	case reason == reasonBeforeFileLine:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_BEFORE_FILE_LINE
	case reason == reasonUnmappedType:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_NOT_MAPPED
	case reason == reasonOtherShop:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_REFUSED_OTHER_SHOP
	case outcome == outcomeSkipped:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_SKIPPED
	default:
		return settlement_importerv1.ShopeeWalletSyncOutcome_SHOPEE_WALLET_SYNC_OUTCOME_FAILED
	}
}

func walletTransactionsOf(in []*settlement_importerv1.ShopeeWalletTransaction) []walletTransaction {
	out := make([]walletTransaction, 0, len(in))

	for _, tx := range in {
		out = append(out, walletTransaction{
			id:        tx.GetTransactionId(),
			txType:    tx.GetTransactionType(),
			status:    tx.GetStatus(),
			flow:      tx.GetFlow(),
			amount:    tx.GetAmount(),
			createdAt: time.Unix(tx.GetCreatedAt(), 0).UTC(),
			orderSn:   tx.GetOrderSn(),
			note:      walletStoredText(tx.GetTitle(), tx.GetDescription()),
		})
	}

	return out
}

// walletStoredText is a synced transaction in the words the side panel shows it (a-synced-row-reads-as-the-panel-shows-it):
// the row's title and its readable note, `title · note`, each trimmed — either alone when the other is empty, "" when
// both are. It is the ledger row's note (cut to 500), the statement line's description, and what the ads top-up rule
// reads. The extension makes the note readable (its settlementNoteOf), so no JSON note is formatted here; an older
// extension sends no title and Shopee's raw comment, and that is recorded as sent.
func walletStoredText(title, note string) string {
	title = strings.TrimSpace(title)
	note = strings.TrimSpace(note)

	switch {
	case title == "":
		return note
	case note == "":
		return title
	default:
		return title + walletTextSeparator + note
	}
}

// walletTextSeparator joins a synced row's title and note — the panel's own " · " between a note's fields.
const walletTextSeparator = " · "

// walletRefs is every order_sn the transactions carry, once each.
func walletRefs(txs []walletTransaction) []string {
	seen := map[string]bool{}
	refs := []string{}

	for _, tx := range txs {
		if tx.orderSn == "" || seen[tx.orderSn] {
			continue
		}

		seen[tx.orderSn] = true
		refs = append(refs, tx.orderSn)
	}

	return refs
}

// walletPeriod is the first and last moment of the transactions — the row's period, as a file's own range is.
func walletPeriod(txs []walletTransaction) (time.Time, time.Time) {
	ats := make([]time.Time, 0, len(txs))
	for _, tx := range txs {
		ats = append(ats, tx.createdAt)
	}

	return momentPeriod(ats)
}

// periodOf is the first and last moment of the records — a TikTok sync's period, from its rows' funds.
func periodOf(records []record) (time.Time, time.Time) {
	ats := make([]time.Time, 0, len(records))
	for i := range records {
		ats = append(ats, records[i].occurredOn)
	}

	return momentPeriod(ats)
}

// momentPeriod is the first and last of the moments, in Jakarta — a sync's period, as a file's own range is.
func momentPeriod(ats []time.Time) (time.Time, time.Time) {
	var from, to time.Time

	for i, moment := range ats {
		at := moment.In(san_excel_readers.WIB)
		if i == 0 || at.Before(from) {
			from = at
		}

		if i == 0 || at.After(to) {
			to = at
		}
	}

	return from, to
}

func unixOf(t time.Time) int64 {
	if t.IsZero() {
		return 0
	}

	return t.Unix()
}
