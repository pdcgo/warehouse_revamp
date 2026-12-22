package inventory_v1

import (
	"context"
	"errors"
	"fmt"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
)

// errAccountNotActive is FailedPrecondition: a restock, a transfer's shipping or a resolution's money names an account
// that is archived, `unknown` or another team's (which reads as one that never existed). Any ACTIVE account of the team
// pays — any-active-account-pays: no account is marked for it. restockErr, transferErr and the custom shipment's map
// it.
var errAccountNotActive = errors.New("not one of the team's active accounts")

// PayingAccount is what inventory needs to know about the account a restock or a transfer's shipping names as having
// paid: whether the team may pay from it today, and what to call it when it may not.
type PayingAccount struct {
	Name   string
	Active bool
	// Unknown is the owner's `unknown` account (*Lainnya*) — a bank nobody has named yet. It is never offered as Paid
	// from (a-shop-with-no-account-gets-an-unknown-one), so the server refuses it too.
	Unknown bool
}

// PayingAccounts answers, for a restock or a warehouse transfer being raised or edited, the account it names
// (a-restock-names-its-paying-account, a-transfer-names-its-paying-account, any-active-account-pays).
// financial_account_service owns accounts; inventory never reads its tables. An INTERFACE THIS SERVICE OWNS, like
// ExpensePoster — the composition root adapts it to that service in-process (restock_accounts.go there).
//
// `found` is false for an account that does not exist AND for another team's — the two must read the same, or the
// answer confirms an id.
type PayingAccounts interface {
	Account(ctx context.Context, teamID, accountID uint64) (account PayingAccount, found bool, err error)
}

// accountsUnchecked counts every account as one of the team's active ones. It is what a Service built without the seam
// uses — a unit test raising its own restock has no financial_account_service, exactly as factsUnchecked counts every
// product as the team's own. The composition root always wires the real one.
type accountsUnchecked struct{}

func (accountsUnchecked) Account(context.Context, uint64, uint64) (PayingAccount, bool, error) {
	return PayingAccount{Active: true}, true, nil
}

// accountAnswer is financial_account_service's answer about one account, taken before any lock.
type accountAnswer struct {
	id      uint64
	account PayingAccount
	found   bool
	err     error
}

// askPayingAccount asks about the account a restock or a transfer names. 0 asks nothing (a restock's contract refuses 0
// on create; an arrived restock raised before paying accounts keeps its 0; a transfer with no shipping cost names none). Asked BEFORE any transaction: a call to another service
// never holds a pooled connection or a lock across its round-trip.
func (s *Service) askPayingAccount(ctx context.Context, teamID, accountID uint64) accountAnswer {
	if accountID == 0 {
		return accountAnswer{}
	}

	account, found, err := s.accounts.Account(ctx, teamID, accountID)

	return accountAnswer{id: accountID, account: account, found: found, err: err}
}

// checkActive is the one rule for every account inventory is told paid — a restock, a transfer's shipping, a
// resolution's money (any-active-account-pays): it must be one of the team's ACTIVE accounts and never an `unknown`
// one. Archived, `unknown` or another team's is FailedPrecondition, naming it, so the person knows which pick to change
// (the same words as expense's Paid from).
func (a accountAnswer) checkActive() error {
	if a.id == 0 {
		return nil
	}

	if a.err != nil {
		return fmt.Errorf("ask the account that paid: %w", a.err)
	}

	name := a.account.Name
	if name == "" {
		name = fmt.Sprintf("account #%d", a.id)
	}

	switch {
	case !a.found:
		// Another team's id reads as one that never existed.
		return &inventory_mutations.NamedError{
			Err:       fmt.Errorf("account #%d is %w", a.id, errAccountNotActive),
			AccountID: a.id,
			Facts:     &inventoryv1.AccountNotActiveError{Reason: inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_NOT_THE_TEAMS},
		}
	case !a.account.Active:
		return &inventory_mutations.NamedError{
			Err:         fmt.Errorf("%s is archived — it is %w", name, errAccountNotActive),
			AccountID:   a.id,
			AccountName: a.account.Name,
			Facts:       &inventoryv1.AccountNotActiveError{Reason: inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_ARCHIVED},
		}
	case a.account.Unknown:
		return &inventory_mutations.NamedError{
			Err:         fmt.Errorf("%s has no bank named yet — it is %w", name, errAccountNotActive),
			AccountID:   a.id,
			AccountName: a.account.Name,
			Facts:       &inventoryv1.AccountNotActiveError{Reason: inventoryv1.AccountNotActiveReason_ACCOUNT_NOT_ACTIVE_REASON_NO_BANK},
		}
	}

	return nil
}
