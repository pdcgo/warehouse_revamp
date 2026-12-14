-- +goose Up
-- +goose StatementBegin
-- THE OPERATIONAL MARK IS GONE (docs/business/financial_account/context_decision.md — any-active-account-pays,
-- backlog #248): every form naming the account that paid offers every active account of the team, so nothing marks an
-- account any more and nothing reads the mark (#247 stopped every check and screen asking it). The table goes with its
-- rows — not in production, dev data only. FinancialAccountOperationalSet, the account's `operational` field and the
-- list's `operational_only` filter are reserved in the proto in the same slice.
DROP TABLE operational_accounts;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- Recreated EMPTY, as 00001 made it, so 00001's own Down still finds it; the marks themselves are not brought back.
CREATE TABLE operational_accounts (
    id         BIGSERIAL   PRIMARY KEY,
    team_id    BIGINT      NOT NULL,
    account_id BIGINT      NOT NULL REFERENCES financial_accounts (id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX operational_accounts_account_unique ON operational_accounts (account_id);
-- +goose StatementEnd
