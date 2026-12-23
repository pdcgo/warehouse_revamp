package liability_v1

import (
	"fmt"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_period"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW liability_service REFUSES — one helper per LiabilityServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.liability.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

func refuse(code connect.Code, sentence error, err *liabilityv1.LiabilityServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── a pair of teams ──

func sameTeam() error {
	return refuse(connect.CodeInvalidArgument, errSameTeam, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_SameTeam{SameTeam: &liabilityv1.SameTeamError{}},
	})
}

// ── payments ──

func accountNotUsable(accountID uint64) error {
	return refuse(connect.CodeInvalidArgument, errAccountNotUsable, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_AccountNotUsable{
			AccountNotUsable: &liabilityv1.AccountNotUsableError{AccountId: accountID},
		},
	})
}

func paymentNotPositive() error {
	return refuse(connect.CodeInvalidArgument, errPaymentNotPositive, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PaymentNotPositive{PaymentNotPositive: &liabilityv1.PaymentNotPositiveError{}},
	})
}

func nothingToPay(creditorTeamID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errNothingToPay, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_NothingToPay{
			NothingToPay: &liabilityv1.NothingToPayError{CreditorTeamId: creditorTeamID},
		},
	})
}

func nothingOwed(debtorTeamID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errNothingOwed, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_NothingOwed{
			NothingOwed: &liabilityv1.NothingOwedError{DebtorTeamId: debtorTeamID},
		},
	})
}

func paymentNotFound() error {
	return refuse(connect.CodeNotFound, errPaymentMissing, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PaymentNotFound{PaymentNotFound: &liabilityv1.PaymentNotFoundError{}},
	})
}

func paymentNotConfirmable() error {
	return refuse(connect.CodeFailedPrecondition, errPaymentNotWaiting, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PaymentNotConfirmable{
			PaymentNotConfirmable: &liabilityv1.PaymentNotConfirmableError{},
		},
	})
}

func paymentNotRejectable() error {
	return refuse(connect.CodeFailedPrecondition, errPaymentNotRejectable, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PaymentNotRejectable{
			PaymentNotRejectable: &liabilityv1.PaymentNotRejectableError{},
		},
	})
}

func paymentNotCancellable() error {
	return refuse(connect.CodeFailedPrecondition, errPaymentNotCancellable, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PaymentNotCancellable{
			PaymentNotCancellable: &liabilityv1.PaymentNotCancellableError{},
		},
	})
}

func paymentAlreadyPosted() error {
	return refuse(connect.CodeFailedPrecondition, ErrAlreadyPosted, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PaymentAlreadyPosted{
			PaymentAlreadyPosted: &liabilityv1.PaymentAlreadyPostedError{},
		},
	})
}

// ── the lists' date filters ──

func listBadDate() error {
	return refuse(connect.CodeInvalidArgument, errListBadDate, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_ListBadDate{ListBadDate: &liabilityv1.ListBadDateError{}},
	})
}

func listPeriodInverted() error {
	return refuse(connect.CodeInvalidArgument, errListPeriodInverted, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_ListPeriodInverted{ListPeriodInverted: &liabilityv1.ListPeriodInvertedError{}},
	})
}

// ── a day, and the series by day, month or year ──

func badDate() error {
	return refuse(connect.CodeInvalidArgument, errBadDate, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_BadDate{BadDate: &liabilityv1.BadDateError{}},
	})
}

func periodRequired() error {
	return refuse(connect.CodeInvalidArgument, errPeriodRequired, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PeriodRequired{PeriodRequired: &liabilityv1.PeriodRequiredError{}},
	})
}

func periodInverted() error {
	return refuse(connect.CodeInvalidArgument, errPeriodInverted, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PeriodInverted{PeriodInverted: &liabilityv1.PeriodInvertedError{}},
	})
}

// periodGrain is san_period.Of's refusal (decision ⚠ (2): a package's error a service sends on is the service's own
// case) — `sentence` is that error, so it still answers errors.Is(san_period.ErrGrain).
func periodGrain(group analytic_basev1.GroupType, sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PeriodGrain{
			PeriodGrain: &liabilityv1.PeriodGrainError{Group: group},
		},
	})
}

// periodTooLong is san_period.CheckSpan's refusal, carrying the grain and the most buckets it allows — `sentence` is
// that error, so it still answers errors.Is(san_period.ErrSpanTooLong).
func periodTooLong(grain san_period.Grain, sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_PeriodTooLong{
			PeriodTooLong: &liabilityv1.PeriodTooLongError{
				Group:      groupOf(grain),
				MaxBuckets: uint32(grain.MaxBuckets()),
			},
		},
	})
}

// groupOf is the wire's name for a grain — the group a series at it is asked by.
func groupOf(grain san_period.Grain) analytic_basev1.GroupType {
	switch grain {
	case san_period.Month:
		return analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	case san_period.Year:
		return analytic_basev1.GroupType_GROUP_TYPE_YEARLY
	}

	return analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

// metricGroupUnread is a group the metric's query does not read — the generated check let it through (the metric lists
// it), and no table holds such a key. InvalidArgument, its sentence as before.
func metricGroupUnread(group analytic_basev1.GroupType) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("%s is not a group this service reads", group), &liabilityv1.LiabilityServiceError{
		Err: &liabilityv1.LiabilityServiceError_MetricGroupUnread{MetricGroupUnread: &liabilityv1.MetricGroupUnreadError{}},
	})
}
