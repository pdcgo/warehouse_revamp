-- +goose Up
-- THE PAYER'S STATUS TABS' INDEX — a pure index (a-pure-index-is-added-without-asking): no query, write, constraint or
-- result changes. LiabilityPaymentList's status filter (each-payment-tab-splits-by-status) narrows one side to one
-- status; the RECEIVED side already reads `liability_payments_awaiting_idx` (creditor_team_id, status, id DESC), and
-- this is its mirror for the PAID side — *Pembayaran Saya*'s Diterima / Ditolak / Dibatalkan count and page — which
-- otherwise read every payment the team ever made and filtered the status on the heap.
-- `liability_payments_payer_idx` stays: the side without a status still pages by it.
CREATE INDEX liability_payments_payer_status_idx ON liability_payments (payer_team_id, status, id DESC);

-- +goose Down
DROP INDEX liability_payments_payer_status_idx;
