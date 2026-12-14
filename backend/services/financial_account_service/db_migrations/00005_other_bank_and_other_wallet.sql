-- +goose Up
-- +goose StatementBegin
-- EACH PICKED PROVIDER LIST ENDS WITH AN OTHER PROVIDER (docs/business/financial_account/context_decision.md —
-- bank-and-wallet-offer-other): a bank outside BCA · BNI · Jago is a bank account under provider `other_bank`
-- (*Bank lain*), a wallet outside ShopeePay a digital wallet under `other_wallet` (*Dompet lain*) — an ordinary account
-- whose NAME says which bank or wallet, never `unknown`, which stays the listener's and type Lainnya's.
--
-- Each goes with its own type only; the SERVER refuses any other pair (FinancialAccountCreate / Identify's
-- checkIdentity), as it refuses half of the `unknown` pair — the table checks the vocabulary, not the pairs.
-- The number stays unique per provider (financial_accounts_provider_number_unique), so every bank outside the list
-- shares `other_bank`: a Mandiri and a BRI account with the same number collide — rare, and adding that bank to the
-- list removes it.
ALTER TABLE financial_accounts DROP CONSTRAINT financial_accounts_provider_known;
ALTER TABLE financial_accounts ADD CONSTRAINT financial_accounts_provider_known CHECK (provider IN (
    'cash', 'bca', 'bni', 'jago', 'shopeepay', 'unknown', 'other_bank', 'other_wallet'
));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- Fails while any account still holds `other_bank` or `other_wallet` — a down never relabels a real account.
ALTER TABLE financial_accounts DROP CONSTRAINT financial_accounts_provider_known;
ALTER TABLE financial_accounts ADD CONSTRAINT financial_accounts_provider_known CHECK (provider IN (
    'cash', 'bca', 'bni', 'jago', 'shopeepay', 'unknown'
));
-- +goose StatementEnd
