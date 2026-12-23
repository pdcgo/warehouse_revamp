package settlement_v1

import (
	"fmt"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW SettlementService REFUSES — one helper per SettlementServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before — its sentinel error (service.go) still answers errors.Is through the Connect error — and adds its
// case as the error's detail; the frontend says it from `serviceError.settlement.<case>`. A refusal sent any other way
// fails san_refusal's guard test. A PermissionDenied (errCancelNotMachine, errWrongTeam, …) is not a refusal here and
// stays a bare connect.NewError.

func refuse(code connect.Code, sentence error, err *settlementv1.SettlementServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── any read or write naming a day ──

func badDate() error {
	return refuse(connect.CodeInvalidArgument, errBadDate, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_BadDate{BadDate: &settlementv1.BadDateError{}},
	})
}

// ── SettlementPost and the in-process posts ──

func unknownSettlementType() error {
	return refuse(connect.CodeInvalidArgument, errUnknownType, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_UnknownSettlementType{
			UnknownSettlementType: &settlementv1.UnknownSettlementTypeError{},
		},
	})
}

func unknownSourceType() error {
	return refuse(connect.CodeInvalidArgument, errUnknownSource, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_UnknownSourceType{
			UnknownSourceType: &settlementv1.UnknownSourceTypeError{},
		},
	})
}

func initialNeedsOrder() error {
	return refuse(connect.CodeInvalidArgument, errInitialNeedsOrder, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_InitialNeedsOrder{
			InitialNeedsOrder: &settlementv1.InitialNeedsOrderError{},
		},
	})
}

func deductionNeedsOrder() error {
	return refuse(connect.CodeInvalidArgument, errDeductionNeedsOrder, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_DeductionNeedsOrder{
			DeductionNeedsOrder: &settlementv1.DeductionNeedsOrderError{},
		},
	})
}

func adjustmentIsShopWide() error {
	return refuse(connect.CodeInvalidArgument, errAdjustmentIsShopWide, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_AdjustmentIsShopWide{
			AdjustmentIsShopWide: &settlementv1.AdjustmentIsShopWideError{},
		},
	})
}

func withdrawalIsShopWide() error {
	return refuse(connect.CodeInvalidArgument, errWithdrawalIsShopWide, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_WithdrawalIsShopWide{
			WithdrawalIsShopWide: &settlementv1.WithdrawalIsShopWideError{},
		},
	})
}

func changeNotFinite() error {
	return refuse(connect.CodeInvalidArgument, errChangeNotFinite, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_ChangeNotFinite{ChangeNotFinite: &settlementv1.ChangeNotFiniteError{}},
	})
}

// shopNotTheTeams is the shop's NotFound in settlement's words: another team's shop reads exactly as one that never
// existed, so the answer confirms no id (every-shop-call-is-scoped-to-its-team). The case carries no id — the request
// names the shop.
func shopNotTheTeams(shopID uint64) error {
	sentence := fmt.Errorf("shop #%d is not one of this team's shops", shopID)

	return refuse(connect.CodeNotFound, sentence, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_ShopNotTheTeams{ShopNotTheTeams: &settlementv1.ShopNotTheTeamsError{}},
	})
}

func noPrimaryCS() error {
	return refuse(connect.CodeFailedPrecondition, errNoPrimaryCS, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_NoPrimaryCs{NoPrimaryCs: &settlementv1.NoPrimaryCsError{}},
	})
}

func uniqueIDTaken() error {
	return refuse(connect.CodeInvalidArgument, errUniqueIDTaken, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_UniqueIdTaken{UniqueIdTaken: &settlementv1.UniqueIdTakenError{}},
	})
}

// belongsToAnotherShop is the case `wrong_shop` (postEntry's local `wrongShop` would shadow a helper of that name).
func belongsToAnotherShop() error {
	return refuse(connect.CodeInvalidArgument, errWrongShop, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_WrongShop{WrongShop: &settlementv1.WrongShopError{}},
	})
}

func reversesUnknown() error {
	return refuse(connect.CodeInvalidArgument, errReversesUnknown, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_ReversesUnknown{ReversesUnknown: &settlementv1.ReversesUnknownError{}},
	})
}

func reversalNotOpposite() error {
	return refuse(connect.CodeInvalidArgument, errReversalNotOpposite, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_ReversalNotOpposite{
			ReversalNotOpposite: &settlementv1.ReversalNotOppositeError{},
		},
	})
}

func alreadyReversed() error {
	return refuse(connect.CodeFailedPrecondition, errAlreadyReversed, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_AlreadyReversed{AlreadyReversed: &settlementv1.AlreadyReversedError{}},
	})
}

// nothingToCancel wraps the exported ErrNothingToCancel, so the order's cancel still matches it with errors.Is.
func nothingToCancel() error {
	return refuse(connect.CodeFailedPrecondition, ErrNothingToCancel, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_NothingToCancel{NothingToCancel: &settlementv1.NothingToCancelError{}},
	})
}

func saleAlreadyOpen() error {
	return refuse(connect.CodeFailedPrecondition, errSaleAlreadyOpen, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_SaleAlreadyOpen{SaleAlreadyOpen: &settlementv1.SaleAlreadyOpenError{}},
	})
}

func cancelExceedsSale() error {
	return refuse(connect.CodeFailedPrecondition, errCancelExceedsSale, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_CancelExceedsSale{
			CancelExceedsSale: &settlementv1.CancelExceedsSaleError{},
		},
	})
}

// ── the reads ──

// noAccount carries no id — the request names the order.
func noAccount() error {
	return refuse(connect.CodeNotFound, errNoAccount, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_NoAccount{NoAccount: &settlementv1.NoAccountError{}},
	})
}

func shopAndPerson() error {
	return refuse(connect.CodeInvalidArgument, errShopAndPerson, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_ShopAndPerson{ShopAndPerson: &settlementv1.ShopAndPersonError{}},
	})
}

func windowBackwards() error {
	return refuse(connect.CodeInvalidArgument, errDeductionWindowBackwards, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_WindowBackwards{WindowBackwards: &settlementv1.WindowBackwardsError{}},
	})
}

// ── AnalyticReplayCompute — the same cases as supplier's replay ──

// retentionUnreadable is a replay refused because the broker could not say how far back it redelivers; `err` is why.
func retentionUnreadable(err error) error {
	sentence := fmt.Errorf("cannot read how far back the subscription can redeliver — refusing rather than guessing: %w", err)

	return refuse(connect.CodeFailedPrecondition, sentence, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_RetentionUnreadable{
			RetentionUnreadable: &settlementv1.RetentionUnreadableError{},
		},
	})
}

func retentionEmpty() error {
	return refuse(connect.CodeFailedPrecondition, errRetentionEmpty, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_RetentionEmpty{RetentionEmpty: &settlementv1.RetentionEmptyError{}},
	})
}

// outsideRetention is a replay asked to start before the earliest day the subscription can still redeliver.
func outsideRetention(earliest, start time.Time) error {
	sentence := fmt.Errorf(
		"the replay can reach back to %s — %s is outside the subscription's retention; repair older damage with a system_adjustment",
		earliest.Format(dateLayout), start.Format(dateLayout))

	return refuse(connect.CodeFailedPrecondition, sentence, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_OutsideRetention{
			OutsideRetention: &settlementv1.OutsideRetentionError{
				Earliest: earliest.Format(dateLayout),
				Start:    start.Format(dateLayout),
			},
		},
	})
}

// eventLockUnreadable is takeEventLock's errEventLockUnreadable (with the value it read), as it is.
func eventLockUnreadable(err error) error {
	return refuse(connect.CodeFailedPrecondition, err, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_EventLockUnreadable{
			EventLockUnreadable: &settlementv1.EventLockUnreadableError{},
		},
	})
}

func replayLockHeld() error {
	return refuse(connect.CodeFailedPrecondition, errReplayLockHeld, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_ReplayLockHeld{ReplayLockHeld: &settlementv1.ReplayLockHeldError{}},
	})
}

// brokerCannotSeek is a replay refused before anything is deleted; `err` is the broker's reason.
func brokerCannotSeek(err error) error {
	sentence := fmt.Errorf("the replay is refused before deleting anything — the reports are as they were: %w", err)

	return refuse(connect.CodeFailedPrecondition, sentence, &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_BrokerCannotSeek{BrokerCannotSeek: &settlementv1.BrokerCannotSeekError{}},
	})
}

// metricGroupUnread is a group the metric's query does not read — the generated check let it through (the metric lists
// it), and no table holds such a key. InvalidArgument, its sentence as before.
func metricGroupUnread(group analytic_basev1.GroupType) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("%s is not a group this service reads", group), &settlementv1.SettlementServiceError{
		Err: &settlementv1.SettlementServiceError_MetricGroupUnread{MetricGroupUnread: &settlementv1.MetricGroupUnreadError{}},
	})
}
