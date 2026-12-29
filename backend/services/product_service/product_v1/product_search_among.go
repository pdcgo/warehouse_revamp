package product_v1

import (
	"context"
	"strconv"
	"strings"

	"gorm.io/gorm"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// ProductSearchAmong is one search among a KNOWN set of products: those of `IDs` whose name or product code contains
// `Q` (case-insensitive, anywhere) — or which carried `Q` whole as a FORMER code (productTermClause, backlog #152) — one
// window of them by name, and how many match in all. An EMPTY `Q` lists the whole
// set — still only `IDs`, never the rest of the catalogue. `TagIDs` keeps those carrying ANY of the product tags (the
// warehouse's Products list's Tag filter, the-team-code-and-product-tags-prototype-is-accepted); `WithTags` fills each
// row's tags — the warehouse's list asks for them (products-have-their-own-tag-list, its 🔄 *who sees*: every warehouse
// holding the product), the picker does not. `OwnerTeamID` keeps those the selling team owns (`products.team_id` — the
// warehouse's Products list's owner-team filter, the-warehouse-product-pages-take-the-selling-shape); 0 = every team's.
// Every narrowing at once (AND).
type ProductSearchAmong struct {
	IDs         []uint64
	Q           string
	TagIDs      []uint64
	OwnerTeamID uint64
	WithTags    bool
	Offset      int
	Limit       int
}

// SearchAmong answers a warehouse's product picker (a-warehouse-picks-only-what-it-has-held) and its product list
// (a-warehouses-product-list-is-its-links): inventory knows which products have had a batch in a building (the picker's
// set) and which are linked to it (the list's), and hands their ids here, where the names and codes live. It searches
// only among them — never the rest of the catalogue — so a warehouse finds what it handles and nothing it does not.
//
// Two modes, one statement: with a term it narrows by name or code (the picker from one letter, the Stock screen from
// two); with NONE it lists every product of the set, in the same order (the picker opened with nothing typed —
// a-product-picker-needs-no-two-letters — and the Stock screen before anything is typed).
//
// A plain method, not an RPC: the composition root calls it for inventory's WarehouseProductSearch, which ran its own
// policy against the warehouse, and it reads nothing but product_service's rows (HARD RULE 3). As an RPC it would have to
// take the id list from a caller — the very browse ProductDiscover keeps from warehouse roles. That is also why an empty
// term may list: the set is inventory's, never a browser's.
//
// ARCHIVED products are in, flagged (an-archived-product-held-here-can-be-picked): archiving retires a product from its
// catalogue and every other picker, not its units from a shelf, so the warehouse that holds them still finds it. A
// LOCKED one is in too — the lock keeps other teams from selling it, not the warehouse holding it from finding it.
//
// The ids go as ONE array parameter, not a list GORM expands: a warehouse that has held 5 000 products would otherwise
// send 5 000 placeholders per keystroke. And they go ONCE: the window and the count of every match come back from one
// statement (COUNT(*) OVER (), taken before the LIMIT), so the list is not shipped a second time for the total.
func (s *Service) SearchAmong(
	ctx context.Context,
	search ProductSearchAmong,
) ([]*productv1.ProductRowItem, int64, error) {
	if len(search.IDs) == 0 || search.Limit <= 0 {
		return nil, 0, nil
	}

	query := searchAmongScope(s.db.WithContext(ctx), search)

	var found []searchAmongRow

	err := query.
		Session(&gorm.Session{}).
		Select("products.*, COUNT(*) OVER () AS total_matches").
		Order("name ASC, product_code ASC, id ASC").
		Offset(search.Offset).
		Limit(search.Limit).
		Scan(&found).
		Error
	if err != nil {
		return nil, 0, err
	}

	var total int64

	switch {
	case len(found) > 0:
		total = found[0].TotalMatches
	case search.Offset > 0:
		// A window past the last match carries no row to read the count from — the one case that counts on its own.
		err = query.
			Count(&total).
			Error
		if err != nil {
			return nil, 0, err
		}
	}

	rows := make([]*productv1.ProductRowItem, 0, len(found))
	for i := range found {
		rows = append(rows, productRowItem(&found[i].Product))
	}

	if search.WithTags {
		// Every row here is a product the asking warehouse holds (the ids are inventory's), so its tags are the warehouse's
		// to read.
		err = withRowTags(s.db.WithContext(ctx), rows)
		if err != nil {
			return nil, 0, err
		}
	}

	return rows, total, nil
}

// SearchAmongIDs is EVERY match of a search among a known set — no window, no order, no row but its id: what the
// warehouse's Products list sums its summary cards over (the-warehouse-product-pages-take-the-selling-shape — the totals
// over the whole narrowed list, never the page). The same narrowing as SearchAmong's page (searchAmongScope), so the cards
// and the list's total can never count two different lists. `Offset`, `Limit` and `WithTags` are ignored.
func (s *Service) SearchAmongIDs(ctx context.Context, search ProductSearchAmong) ([]uint64, error) {
	if len(search.IDs) == 0 {
		return nil, nil
	}

	var ids []uint64

	err := searchAmongScope(s.db.WithContext(ctx), search).
		Pluck("products.id", &ids).
		Error
	if err != nil {
		return nil, err
	}

	return ids, nil
}

// searchAmongScope is a search's narrowing among a known set, written ONCE: the given ids (one array parameter), the term
// (productTermClause — name or code anywhere, or a former code whole; none lists the whole set), the Tag filter (ANY of),
// and the owner team — every one at once. SearchAmong pages it; SearchAmongIDs reads all of it.
func searchAmongScope(db *gorm.DB, search ProductSearchAmong) *gorm.DB {
	query := db.
		Model(&product_service_models.Product{}).
		Where("products.id = ANY(CAST(? AS bigint[]))", idArray(search.IDs))

	// No term: the whole set, listed. A term: those of it whose name or code holds it, or which carried it as a former code
	// (productTermClause, backlog #152).
	q := strings.TrimSpace(search.Q)
	if q != "" {
		query = productTermClause(query, q)
	}

	// The Tag filter, inside the same statement as the window and its count — the total counts the narrowed set.
	query = tagFilterClause(query, search.TagIDs)

	// The owner-team filter, the same way: a held product of that selling team only.
	if search.OwnerTeamID > 0 {
		query = query.Where("products.team_id = ?", search.OwnerTeamID)
	}

	return query
}

// searchAmongRow is a product row and the count of every match beside it.
type searchAmongRow struct {
	product_service_models.Product
	TotalMatches int64
}

// idArray is a Postgres bigint array literal, bound as one parameter.
func idArray(ids []uint64) string {
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		parts = append(parts, strconv.FormatUint(id, 10))
	}

	return "{" + strings.Join(parts, ",") + "}"
}
