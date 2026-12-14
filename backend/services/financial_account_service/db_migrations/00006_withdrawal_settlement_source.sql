-- +goose Up
-- +goose StatementBegin
-- HOW A WITHDRAWAL CAME (docs/business/financial_account/context_decision.md —
-- a-statement-row-says-how-it-came-where-from-and-who): the withdrawal listener keeps the source of the settlement row
-- it posted from (`SettlementLogPosted.source_type`), in settlement's own words — `manual` (typed on Entri Toko: the
-- statement reads *Manual*), `importer` (an uploaded statement file: *Otomatis · Impor file*), `extension` (the Chrome
-- extension's wallet sync: *Otomatis · Ekstensi Chrome*).
--
-- '' on every other row (a person's, another listener's) and on a withdrawal posted before this — no backfill (dev data
-- only, not in production); such a row keeps *Otomatis — dari tempat kejadiannya*. No CHECK on the vocabulary: a later
-- third-party app is one value of settlement's enum and one name on the screen, never a migration here. A constant
-- default: metadata only, no table rewrite.
ALTER TABLE financial_account_logs ADD COLUMN settlement_source TEXT NOT NULL DEFAULT '';
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE financial_account_logs DROP COLUMN settlement_source;
-- +goose StatementEnd
