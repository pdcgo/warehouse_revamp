package selling_v1

// orderDraftSearchMatch is the drafts list's search condition on `order_drafts` for a trimmed, non-empty term
// (the-drafts-list-searches-and-filters-by-shop), returned with its named arguments. OrderDraftList ANDs it with the
// team + author scope, the source and the shop, before the ready count, the total and the page — so all three follow it.
//
// What is searched — the order search's columns (orderSearchMatch) minus the order id (a draft's id is on no screen),
// plus the buyer's username and the lines' titles the owner picked (B, 2026-12-11):
//
//   - the MARKETPLACE'S ORDER NUMBER (`external_id`), the BUYER'S USERNAME and the RESI (`receipt_code`), on the draft;
//   - the buyer's NAME and PHONE, on the draft's one address row (00046, one-address-per-order-and-per-draft);
//   - the PRODUCT TITLES on the draft's lines (`order_draft_items.external_name`) — as an id set or an EXISTS, never a
//     JOIN: a draft whose two lines both match is still one draft in the total and one row on the page.
//
// Each column's `ILIKE '%term%'` — any letter case, any part of the text — with a typed `%`, `_` or `\` matching itself
// (likeEscaper, the order search's own escaper).
//
// THE SHAPE IS PICKED PER TERM CLASS BY THE MEASUREMENT (audits/services/selling_service/performances/OrderDraftList.md,
// 50 000 drafts × 3 lines, one author's 5 000 in scope, the page's reads together):
//
//   - a term pg_trgm can serve (trigramsServe) is matched IDS FIRST (orderDraftSearchIDsFirst): 5–16 ms for an order
//     number, a phone, a username, a resi, a name or a rare title word, where testing each draft in scope costs ~100 ms.
//     Its worst case is a title word on half the drafts (125–160 ms: the id set holds every team's matches);
//   - a term it cannot serve (no run of three letters or digits — "ka", "08", "a b") is tested on each draft in scope
//     (orderDraftSearchScan): ~55 ms, where id sets read the whole of both child tables (430–800 ms).
//
// A variable only so the perf audit can time the real handler under each shape on one seed (order_draft_list_perf_test.go,
// via export_test.go). Nothing else assigns it.
var orderDraftSearchMatch = orderDraftSearchByTerm

// orderDraftSearchByTerm routes a term to its shape — see orderDraftSearchMatch.
func orderDraftSearchByTerm(term string) (string, map[string]any) {
	if !trigramsServe(term) {
		return orderDraftSearchScan(term)
	}

	return orderDraftSearchIDsFirst(term)
}

// orderDraftSearchIDsFirst finds the matching DRAFT IDS first: the union of three id sets, each read through its GIN
// trigram index (selling 00064) — the drafts whose order number, username or resi matches, the drafts whose address row
// matches, the drafts with a line whose title matches. `order_drafts.id = ANY(ARRAY(…))` fences the set before the scope
// (an InitPlan computed once, then a primary-key condition), as orderSearchIDsFirst does; UNION de-duplicates it.
func orderDraftSearchIDsFirst(term string) (string, map[string]any) {
	args := map[string]any{"like": "%" + likeEscaper.Replace(term) + "%"}

	ids := `SELECT d.id FROM order_drafts d WHERE d.external_id ILIKE @like ESCAPE '\'` +
		` OR d.buyer_username ILIKE @like ESCAPE '\'` +
		` OR d.receipt_code ILIKE @like ESCAPE '\'` +
		` UNION SELECT a.order_draft_id FROM order_draft_addresses a WHERE a.customer_name ILIKE @like ESCAPE '\'` +
		` OR a.customer_phone ILIKE @like ESCAPE '\'` +
		` UNION SELECT i.draft_id FROM order_draft_items i WHERE i.external_name ILIKE @like ESCAPE '\'`

	return `(order_drafts.id = ANY(ARRAY(` + ids + `)))`, args
}

// orderDraftSearchScan is the search tested on each draft in scope — the shape for a term no trigram serves: the draft's
// own three ILIKEs, then its address row and its lines, each a correlated EXISTS probed through the draft's key
// (order_draft_addresses_draft_unique, order_draft_items_draft_idx).
//
// ⚠ OFFSET 0 inside each EXISTS is load-bearing: without it the planner turns the EXISTS back into a hashed id set over
// EVERY team's address rows and lines (a sequential read of both tables, 370 ms measured), and with no trigram to look a
// short term up, nothing narrows that read. The fence keeps each EXISTS a per-draft probe of the caller's own drafts.
//
// The whole disjunction is ONE parenthesised clause, written by hand rather than chained through GORM's Or(): it sits
// beside the team + author scope, and an unparenthesised `a OR b AND c` would list a colleague's or another team's drafts.
func orderDraftSearchScan(term string) (string, map[string]any) {
	args := map[string]any{"like": "%" + likeEscaper.Replace(term) + "%"}

	clause := `(order_drafts.external_id ILIKE @like ESCAPE '\'` +
		` OR order_drafts.buyer_username ILIKE @like ESCAPE '\'` +
		` OR order_drafts.receipt_code ILIKE @like ESCAPE '\'` +
		` OR EXISTS (SELECT 1 FROM order_draft_addresses a WHERE a.order_draft_id = order_drafts.id` +
		` AND (a.customer_name ILIKE @like ESCAPE '\' OR a.customer_phone ILIKE @like ESCAPE '\') OFFSET 0)` +
		` OR EXISTS (SELECT 1 FROM order_draft_items i WHERE i.draft_id = order_drafts.id` +
		` AND i.external_name ILIKE @like ESCAPE '\' OFFSET 0))`

	return clause, args
}
