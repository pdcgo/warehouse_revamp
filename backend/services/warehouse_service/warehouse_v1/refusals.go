package warehouse_v1

import (
	"errors"
	"fmt"
	"strconv"

	"connectrpc.com/connect"

	warehousev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/warehouse/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW WarehouseFeeService AND WarehouseInfoService REFUSE — one helper per WarehouseServiceError case
// (each-service-declares-its-refusals-as-one-error-oneof; docs/faq/contract.md#how-does-a-service-refuse-a-request).
// Each keeps the Connect code and the English sentence the refusal had before, and adds its case as the error's detail;
// the frontend says it from `serviceError.warehouse.<case>`. A refusal sent any other way fails san_refusal's guard test.

var (
	errClosureBackwards     = errors.New("a closure's last day is before its first")
	errClosureReasonMissing = errors.New("a closure names its reason — the warning shows it")
	errClosureMissing       = errors.New("closure not found")
)

func refuse(code connect.Code, sentence error, err *warehousev1.WarehouseServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// feeNotSet names the warehouse: by its name, or "warehouse <id>" in the sentence when no name can be had — the case
// then carries the name empty, and the screen says it without one (never a raw id).
func feeNotSet(warehouseID uint64, warehouseName string) error {
	label := warehouseName
	if label == "" {
		label = "warehouse " + strconv.FormatUint(warehouseID, 10)
	}

	sentence := fmt.Errorf("%s has not set its fee", label)

	return refuse(connect.CodeFailedPrecondition, sentence, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_FeeNotSet{
			FeeNotSet: &warehousev1.FeeNotSetError{WarehouseId: warehouseID, WarehouseName: warehouseName},
		},
	})
}

func feeFloorAboveCap() error {
	return refuse(connect.CodeInvalidArgument, errFloorAboveCap, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_FloorAboveCap{FloorAboveCap: &warehousev1.FloorAboveCapError{}},
	})
}

func weekdayInvalid(day warehousev1.Weekday) error {
	sentence := fmt.Errorf("invalid weekday %v", day)

	return refuse(connect.CodeInvalidArgument, sentence, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_WeekdayInvalid{WeekdayInvalid: &warehousev1.WeekdayInvalidError{Weekday: day}},
	})
}

func weekdayRepeated(day warehousev1.Weekday) error {
	sentence := fmt.Errorf("weekday %v appears more than once", day)

	return refuse(connect.CodeInvalidArgument, sentence, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_WeekdayRepeated{WeekdayRepeated: &warehousev1.WeekdayRepeatedError{Weekday: day}},
	})
}

func openTimeMalformed(day warehousev1.Weekday) error {
	sentence := fmt.Errorf("weekday %v: open_time must be HH:MM", day)

	return refuse(connect.CodeInvalidArgument, sentence, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_OpenTimeMalformed{
			OpenTimeMalformed: &warehousev1.OpenTimeMalformedError{Weekday: day},
		},
	})
}

func closeTimeMalformed(day warehousev1.Weekday) error {
	sentence := fmt.Errorf("weekday %v: close_time must be HH:MM", day)

	return refuse(connect.CodeInvalidArgument, sentence, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_CloseTimeMalformed{
			CloseTimeMalformed: &warehousev1.CloseTimeMalformedError{Weekday: day},
		},
	})
}

func opensAfterClose(day warehousev1.Weekday) error {
	sentence := fmt.Errorf("weekday %v: open_time must be before close_time", day)

	return refuse(connect.CodeInvalidArgument, sentence, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_OpensAfterClose{OpensAfterClose: &warehousev1.OpensAfterCloseError{Weekday: day}},
	})
}

func dayMalformed() error {
	return refuse(connect.CodeInvalidArgument, errBadDay, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_DayMalformed{DayMalformed: &warehousev1.DayMalformedError{}},
	})
}

func closureEndsBeforeStart() error {
	return refuse(connect.CodeInvalidArgument, errClosureBackwards, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_ClosureEndsBeforeStart{
			ClosureEndsBeforeStart: &warehousev1.ClosureEndsBeforeStartError{},
		},
	})
}

func closureReasonMissing() error {
	return refuse(connect.CodeInvalidArgument, errClosureReasonMissing, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_ClosureReasonMissing{
			ClosureReasonMissing: &warehousev1.ClosureReasonMissingError{},
		},
	})
}

func closureNotFound() error {
	return refuse(connect.CodeNotFound, errClosureMissing, &warehousev1.WarehouseServiceError{
		Err: &warehousev1.WarehouseServiceError_ClosureNotFound{ClosureNotFound: &warehousev1.ClosureNotFoundError{}},
	})
}
