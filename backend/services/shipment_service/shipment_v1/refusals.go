package shipment_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW shipment_service REFUSES — ShipmentChannelService, ShipmentTrackingService and ReceiptService alike: one helper
// per ShipmentServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.shipment.<case>`.
// A refusal sent any other way fails san_refusal's guard test.
//
// Each is built per call: a *connect.Error carries a metadata map, and one shared value would be one map written by
// every refused call at once.

var errDuplicateCode = errors.New("a shipment channel with this code already exists")

func refuse(code connect.Code, sentence error, err *shipmentv1.ShipmentServiceError) error {
	return san_refusal.New(code, sentence, err)
}

func notFound() error {
	return refuse(connect.CodeNotFound, errChannelMissing, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_ChannelNotFound{ChannelNotFound: &shipmentv1.ChannelNotFoundError{}},
	})
}

// codeExists and codeOfDeletedChannel are ShipmentChannelCreate's pre-check, which only chooses the message
// (a-deleted-code-is-restored-not-recreated); duplicateCode is the unique index's answer to a create that raced past it.
func codeExists(code string) error {
	sentence := fmt.Errorf("code %q already exists", code)

	return refuse(connect.CodeAlreadyExists, sentence, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_CodeExists{CodeExists: &shipmentv1.CodeExistsError{Code: code}},
	})
}

func codeOfDeletedChannel(code string) error {
	sentence := fmt.Errorf("code %q belongs to a deleted channel — restore it instead", code)

	return refuse(connect.CodeAlreadyExists, sentence, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_CodeOfDeletedChannel{
			CodeOfDeletedChannel: &shipmentv1.CodeOfDeletedChannelError{Code: code},
		},
	})
}

func duplicateCode() error {
	return refuse(connect.CodeAlreadyExists, errDuplicateCode, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_DuplicateCode{DuplicateCode: &shipmentv1.DuplicateCodeError{}},
	})
}

func biteshipCodeMalformed() error {
	return refuse(connect.CodeInvalidArgument, errBiteshipCodeShape, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_BiteshipCodeMalformed{
			BiteshipCodeMalformed: &shipmentv1.BiteshipCodeMalformedError{},
		},
	})
}

func trackingURLNotHTTPS() error {
	return refuse(connect.CodeInvalidArgument, errTrackingNotHTTPS, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_TrackingUrlNotHttps{TrackingUrlNotHttps: &shipmentv1.TrackingUrlNotHttpsError{}},
	})
}

func trackingURLNoResi() error {
	return refuse(connect.CodeInvalidArgument, errTrackingNoResi, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_TrackingUrlNoResi{TrackingUrlNoResi: &shipmentv1.TrackingUrlNoResiError{}},
	})
}

func trackingURLNotWebAddress() error {
	return refuse(connect.CodeInvalidArgument, errTrackingNotAURL, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_TrackingUrlNotWebAddress{
			TrackingUrlNotWebAddress: &shipmentv1.TrackingUrlNotWebAddressError{},
		},
	})
}

func resiMalformed() error {
	return refuse(connect.CodeInvalidArgument, errResiShape, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_ResiMalformed{ResiMalformed: &shipmentv1.ResiMalformedError{}},
	})
}

// checksBusy is ReceiptCheck's: every slot is taken (receiptChecksAtOnce), the next check refused at once.
func checksBusy() error {
	return refuse(connect.CodeResourceExhausted, errChecksBusy, &shipmentv1.ShipmentServiceError{
		Err: &shipmentv1.ShipmentServiceError_ChecksBusy{ChecksBusy: &shipmentv1.ChecksBusyError{Running: receiptChecksAtOnce}},
	})
}
