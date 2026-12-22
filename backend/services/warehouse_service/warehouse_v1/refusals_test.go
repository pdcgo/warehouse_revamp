package warehouse_v1_test

import (
	"context"
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	warehousev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/warehouse/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/warehouse_service/warehouse_v1"
)

// refusalOf is the WarehouseServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *warehousev1.WarehouseServiceError {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*warehousev1.WarehouseServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no WarehouseServiceError detail", err)

	return nil
}

// Every helper of refusals.go keeps the refusal's Connect code and its English sentence BYTE FOR BYTE (the sentences
// below are copied from the code before the refusals were typed), and carries its own case with its facts.
func TestRefusalsKeepCodeAndSentence(t *testing.T) {
	wed := warehousev1.Weekday_WEEKDAY_WEDNESDAY

	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		want     *warehousev1.WarehouseServiceError
	}{
		{
			"fee_not_set, named", warehouse_v1.RefuseFeeNotSet(7, "Gudang A"), connect.CodeFailedPrecondition, "Gudang A has not set its fee",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_FeeNotSet{
				FeeNotSet: &warehousev1.FeeNotSetError{WarehouseId: 7, WarehouseName: "Gudang A"},
			}},
		},
		{
			"fee_not_set, no name to be had", warehouse_v1.RefuseFeeNotSet(999, ""), connect.CodeFailedPrecondition, "warehouse 999 has not set its fee",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_FeeNotSet{
				FeeNotSet: &warehousev1.FeeNotSetError{WarehouseId: 999},
			}},
		},
		{
			"floor_above_cap", warehouse_v1.RefuseFeeFloorAboveCap(), connect.CodeInvalidArgument,
			"the floor (min_fee) cannot be above the cap (max_fee) — equal is a flat fee",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_FloorAboveCap{FloorAboveCap: &warehousev1.FloorAboveCapError{}}},
		},
		{
			"weekday_invalid", warehouse_v1.RefuseWeekdayInvalid(warehousev1.Weekday_WEEKDAY_UNSPECIFIED), connect.CodeInvalidArgument,
			"invalid weekday WEEKDAY_UNSPECIFIED",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_WeekdayInvalid{WeekdayInvalid: &warehousev1.WeekdayInvalidError{}}},
		},
		{
			"weekday_repeated", warehouse_v1.RefuseWeekdayRepeated(wed), connect.CodeInvalidArgument,
			"weekday WEEKDAY_WEDNESDAY appears more than once",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_WeekdayRepeated{WeekdayRepeated: &warehousev1.WeekdayRepeatedError{Weekday: wed}}},
		},
		{
			"open_time_malformed", warehouse_v1.RefuseOpenTimeMalformed(wed), connect.CodeInvalidArgument,
			"weekday WEEKDAY_WEDNESDAY: open_time must be HH:MM",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_OpenTimeMalformed{OpenTimeMalformed: &warehousev1.OpenTimeMalformedError{Weekday: wed}}},
		},
		{
			"close_time_malformed", warehouse_v1.RefuseCloseTimeMalformed(wed), connect.CodeInvalidArgument,
			"weekday WEEKDAY_WEDNESDAY: close_time must be HH:MM",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_CloseTimeMalformed{CloseTimeMalformed: &warehousev1.CloseTimeMalformedError{Weekday: wed}}},
		},
		{
			"opens_after_close", warehouse_v1.RefuseOpensAfterClose(wed), connect.CodeInvalidArgument,
			"weekday WEEKDAY_WEDNESDAY: open_time must be before close_time",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_OpensAfterClose{OpensAfterClose: &warehousev1.OpensAfterCloseError{Weekday: wed}}},
		},
		{
			"day_malformed", warehouse_v1.RefuseDayMalformed(), connect.CodeInvalidArgument, "a day must be YYYY-MM-DD",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_DayMalformed{DayMalformed: &warehousev1.DayMalformedError{}}},
		},
		{
			"closure_ends_before_start", warehouse_v1.RefuseClosureEndsBeforeStart(), connect.CodeInvalidArgument,
			"a closure's last day is before its first",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_ClosureEndsBeforeStart{ClosureEndsBeforeStart: &warehousev1.ClosureEndsBeforeStartError{}}},
		},
		{
			"closure_reason_missing", warehouse_v1.RefuseClosureReasonMissing(), connect.CodeInvalidArgument,
			"a closure names its reason — the warning shows it",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_ClosureReasonMissing{ClosureReasonMissing: &warehousev1.ClosureReasonMissingError{}}},
		},
		{
			"closure_not_found", warehouse_v1.RefuseClosureNotFound(), connect.CodeNotFound, "closure not found",
			&warehousev1.WarehouseServiceError{Err: &warehousev1.WarehouseServiceError_ClosureNotFound{ClosureNotFound: &warehousev1.ClosureNotFoundError{}}},
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if connect.CodeOf(c.err) != c.code {
				t.Errorf("code %v, want %v", connect.CodeOf(c.err), c.code)
			}

			var connectErr *connect.Error
			if !errors.As(c.err, &connectErr) || connectErr.Message() != c.sentence {
				t.Errorf("message %q, want %q", c.err, c.sentence)
			}

			got := refusalOf(t, c.err)
			if !proto.Equal(got, c.want) {
				t.Errorf("case %v, want %v", got, c.want)
			}
		})
	}
}

// A GRID THE EDITOR SENDS WRONG is refused naming the weekday at fault, each fault its own case — the screen says which
// day to fix. Nothing is written.
func TestWarehouseInfoUpdate_ABadGridNamesItsDay(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	wed := warehousev1.Weekday_WEEKDAY_WEDNESDAY

	update := func(rows ...*warehousev1.DayHours) error {
		_, err := svc.WarehouseInfoUpdate(context.Background(), connect.NewRequest(&warehousev1.WarehouseInfoUpdateRequest{
			TeamId: gudangA, ReceivingHours: rows,
		}))

		return err
	}

	err := update(&warehousev1.DayHours{Weekday: wed, Open: true, OpenTime: "17:00", CloseTime: "08:00"})
	if connect.CodeOf(err) != connect.CodeInvalidArgument || refusalOf(t, err).GetOpensAfterClose().GetWeekday() != wed {
		t.Fatalf("Wednesday opening after it closes: %v, want opens_after_close naming Wednesday", err)
	}

	err = update(&warehousev1.DayHours{Weekday: wed, Open: true, OpenTime: "8am", CloseTime: "17:00"})
	if refusalOf(t, err).GetOpenTimeMalformed().GetWeekday() != wed {
		t.Fatalf("an opening time of 8am: %v, want open_time_malformed naming Wednesday", err)
	}

	err = update(&warehousev1.DayHours{Weekday: wed, Open: true, OpenTime: "08:00", CloseTime: "5pm"})
	if refusalOf(t, err).GetCloseTimeMalformed().GetWeekday() != wed {
		t.Fatalf("a closing time of 5pm: %v, want close_time_malformed naming Wednesday", err)
	}

	err = update(&warehousev1.DayHours{Weekday: wed}, &warehousev1.DayHours{Weekday: wed})
	if refusalOf(t, err).GetWeekdayRepeated().GetWeekday() != wed {
		t.Fatalf("Wednesday twice: %v, want weekday_repeated naming Wednesday", err)
	}

	err = update(&warehousev1.DayHours{Weekday: warehousev1.Weekday(8)})
	if refusalOf(t, err).GetWeekdayInvalid().GetWeekday() != warehousev1.Weekday(8) {
		t.Fatalf("weekday 8: %v, want weekday_invalid", err)
	}

	got, err := svc.WarehouseInfoDetail(context.Background(), connect.NewRequest(&warehousev1.WarehouseInfoDetailRequest{TeamId: gudangA}))
	if err != nil || len(got.Msg.GetInfo().GetReceivingHours()) != 0 {
		t.Fatalf("a refused grid was saved: %+v (%v)", got.Msg.GetInfo().GetReceivingHours(), err)
	}
}

// A CLOSURE WITH A DAY THAT IS NOT YYYY-MM-DD, or with no reason, is refused — each its own case.
func TestWarehouseClosureAdd_ABadDayOrNoReasonIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	add := func(first, last, reason string) error {
		_, err := svc.WarehouseClosureAdd(context.Background(), connect.NewRequest(&warehousev1.WarehouseClosureAddRequest{
			TeamId: gudangA, FirstDay: first, LastDay: last, Reason: reason,
		}))

		return err
	}

	for name, err := range map[string]error{
		"a first day of 1/1/2027": add("1/1/2027", "2027-01-02", "Tahun baru"),
		"a last day of 2/1/2027":  add("2027-01-01", "2/1/2027", "Tahun baru"),
	} {
		if connect.CodeOf(err) != connect.CodeInvalidArgument || refusalOf(t, err).GetDayMalformed() == nil {
			t.Errorf("%s: %v, want InvalidArgument day_malformed", name, err)
		}
	}

	err := add("2027-01-01", "2027-01-02", "")
	if connect.CodeOf(err) != connect.CodeInvalidArgument || refusalOf(t, err).GetClosureReasonMissing() == nil {
		t.Fatalf("no reason: %v, want InvalidArgument closure_reason_missing", err)
	}
}
