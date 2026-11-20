// Package stock_v1 implements warehouse.stock.v1 — RackService and RestockService — Thoni's stock design:
// docs/business/stock_thoni/restock_flow.md, rack_flow.md and model.md.
//
// Who may call each RPC is the proto's request_policy, enforced by the access interceptor before a handler runs, and
// the request's scope field (team_id or warehouse_id) is the team the caller was checked against. A handler then checks
// only what the policy cannot: that the transaction or rack it touches belongs to that scope.
package stock_v1

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1/stockv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// ProductOwners is what stock_service asks of product_service: which team owns each product (restock_flow.md, *Request
// data produk terlampir*) — a product the catalogue does not know is absent from the map — and, for the list's product
// filter, a search of names and codes AMONG the products on its restocks, never the rest of the catalogue.
type ProductOwners interface {
	Owners(ctx context.Context, callerTeamID uint64, productIDs []uint64) (map[uint64]uint64, error)
	SearchAmong(ctx context.Context, productIDs []uint64, q string, offset, limit int) ([]ProductMatch, int64, error)
}

// ProductMatch is one product found by SearchAmong, with how many match in all beside it.
type ProductMatch struct {
	ID          uint64
	TeamID      uint64
	ProductCode string
	Name        string
	Archived    bool
}

// TeamTypeReader answers whether a team is a warehouse — a restock may only go to one.
type TeamTypeReader interface {
	IsWarehouse(ctx context.Context, teamID uint64) (bool, error)
}

// PayingAccount is what a restock needs to know about the account it names as having paid — the existing restock's rule
// (dibayar-dari-rekening-operasional-tim): one of the team's ACTIVE OPERATIONAL financial accounts.
type PayingAccount struct {
	Name        string
	Active      bool
	Operational bool
}

// PayingAccounts answers it from financial_account_service. `found` is false for an unknown account AND for another
// team's — the two must read the same, or the answer confirms an id.
type PayingAccounts interface {
	Account(ctx context.Context, teamID, accountID uint64) (account PayingAccount, found bool, err error)
}

// SupplierStores answers which supplier owns each store a restock's lines name (restock_flow.md, *Periksa item
// terlampir*). A store supplier_service does not know, or has deleted, is absent from the map.
type SupplierStores interface {
	Suppliers(ctx context.Context, callerTeamID uint64, storeIDs []uint64) (map[uint64]uint64, error)
}

type Service struct {
	db       *gorm.DB
	products ProductOwners
	teams    TeamTypeReader
	accounts PayingAccounts
	stores   SupplierStores
}

var (
	_ stockv1connect.RackServiceHandler    = (*Service)(nil)
	_ stockv1connect.RestockServiceHandler = (*Service)(nil)
)

func NewService(
	db *gorm.DB,
	products ProductOwners,
	teams TeamTypeReader,
	accounts PayingAccounts,
	stores SupplierStores,
) *Service {
	return &Service{db: db, products: products, teams: teams, accounts: accounts, stores: stores}
}

// ---------------------------------------------------------------------------- errors

func invalid(format string, args ...any) error {
	return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(format, args...))
}

func dbError(err error) error {
	var ce *connect.Error
	if errors.As(err, &ce) {
		return err
	}

	return connect.NewError(connect.CodeInternal, err)
}

var errRestockMissing = connect.NewError(connect.CodeNotFound, errors.New("restock not found"))

// actorFrom is the caller — the PIC every status log names. 0 only on a route with no identity, which none of these is.
func actorFrom(ctx context.Context) uint64 {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0
	}

	return identity.GetIdentityId()
}

// ---------------------------------------------------------------------------- statuses

var statusToProto = map[string]stockv1.RestockStatus{
	m.StatusOngoing:   stockv1.RestockStatus_RESTOCK_STATUS_ONGOING,
	m.StatusArrived:   stockv1.RestockStatus_RESTOCK_STATUS_ARRIVED,
	m.StatusApproved:  stockv1.RestockStatus_RESTOCK_STATUS_APPROVED,
	m.StatusCancelled: stockv1.RestockStatus_RESTOCK_STATUS_CANCELLED,
}

var statusFromProto = map[stockv1.RestockStatus]string{
	stockv1.RestockStatus_RESTOCK_STATUS_ONGOING:   m.StatusOngoing,
	stockv1.RestockStatus_RESTOCK_STATUS_ARRIVED:   m.StatusArrived,
	stockv1.RestockStatus_RESTOCK_STATUS_APPROVED:  m.StatusApproved,
	stockv1.RestockStatus_RESTOCK_STATUS_CANCELLED: m.StatusCancelled,
}

// lastStatusSQL is a transaction's status: the newest row of its log.
const lastStatusSQL = `(SELECT l.status FROM stock_transaction_status_logs l WHERE l.tx_id = %s ORDER BY l.id DESC LIMIT 1)`

// lastStatusOf is lastStatusSQL for the transaction id in `col` (a column, or `?`).
func lastStatusOf(col string) string {
	return fmt.Sprintf(lastStatusSQL, col)
}

func errReceiptInUse(receipt string) error {
	return fmt.Errorf("receipt %s is already used by a restock that is not cancelled", receipt)
}

// ---------------------------------------------------------------------------- the step protocol

// lockedRestock takes a restock's lock (pg_advisory_xact_lock on its id, held to commit) and reads it with its last
// status — the first three lines of every step in restock_flow.md. NotFound when it is not a restock.
func lockedRestock(tx *gorm.DB, txID uint64) (m.Transaction, string, error) {
	err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtextextended('stock-tx:' || (?::bigint)::text, 0))`, txID).Error
	if err != nil {
		return m.Transaction{}, "", dbError(err)
	}

	rows := []m.Transaction{}

	err = tx.Where("id = ? AND type = ?", txID, m.TypeRestock).Limit(1).Find(&rows).Error
	if err != nil {
		return m.Transaction{}, "", dbError(err)
	}

	if len(rows) == 0 {
		return m.Transaction{}, "", errRestockMissing
	}

	var status string

	err = tx.Raw("SELECT "+lastStatusOf("?"), txID).Scan(&status).Error
	if err != nil {
		return m.Transaction{}, "", dbError(err)
	}

	return rows[0], status, nil
}

func logStatus(tx *gorm.DB, txID uint64, status string, by uint64) error {
	err := tx.Create(&m.TransactionStatusLog{TxID: txID, Status: status, CreatedBy: by}).Error
	if err != nil {
		return dbError(err)
	}

	return nil
}

func illegal(status string, step string) error {
	return connect.NewError(connect.CodeFailedPrecondition, fmt.Errorf("a %s restock cannot be %s", status, step))
}

// ---------------------------------------------------------------------------- kunci sku_statement

// statementDelta is what one step adds to one SKU's statement in one warehouse.
type statementDelta struct {
	ongoing, ready, lost, broken int64
}

// bumpStatements writes one statement per SKU, in sku_id order, the arithmetic in SQL (kunci sku_statement) — the unique
// (sku_id, warehouse_id) row is the lock, and the fixed order keeps two steps from deadlocking on each other's rows.
func bumpStatements(tx *gorm.DB, warehouseID uint64, deltas map[uint64]statementDelta) error {
	skus := make([]uint64, 0, len(deltas))
	for sku := range deltas {
		skus = append(skus, sku)
	}

	sort.Slice(skus, func(i, j int) bool { return skus[i] < skus[j] })

	for _, sku := range skus {
		d := deltas[sku]

		err := tx.Exec(`
			INSERT INTO stock_sku_statements (sku_id, warehouse_id, stock_ongoing, stock_ready, stock_lost, stock_broken)
			VALUES (?, ?, ?, ?, ?, ?)
			ON CONFLICT (sku_id, warehouse_id) DO UPDATE SET
				stock_ongoing = stock_sku_statements.stock_ongoing + EXCLUDED.stock_ongoing,
				stock_ready   = stock_sku_statements.stock_ready   + EXCLUDED.stock_ready,
				stock_lost    = stock_sku_statements.stock_lost    + EXCLUDED.stock_lost,
				stock_broken  = stock_sku_statements.stock_broken  + EXCLUDED.stock_broken,
				updated_at    = NOW()`,
			sku, warehouseID, d.ongoing, d.ready, d.lost, d.broken,
		).Error
		if err != nil {
			return dbError(err)
		}
	}

	return nil
}
