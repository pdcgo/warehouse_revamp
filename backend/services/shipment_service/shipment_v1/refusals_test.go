package shipment_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
)

// refusalOf is the ShipmentServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *shipmentv1.ShipmentServiceError {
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

		typed, ok := msg.(*shipmentv1.ShipmentServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no ShipmentServiceError detail", err)

	return nil
}

// trackingCaseSentence is the English sentence of the tracking-link case a refusal carries ("" for any other case) —
// so the link table can hold its case against the reason it expects.
func trackingCaseSentence(refusal *shipmentv1.ShipmentServiceError) string {
	switch {
	case refusal.GetTrackingUrlNotHttps() != nil:
		return "the tracking link must start with https://"
	case refusal.GetTrackingUrlNoResi() != nil:
		return "the tracking link must hold {resi} where the resi goes"
	case refusal.GetTrackingUrlNotWebAddress() != nil:
		return "the tracking link is not a web address"
	default:
		return ""
	}
}

// Every helper of refusals.go keeps the refusal's Connect code and its English sentence BYTE FOR BYTE (the sentences
// below are copied from the code before the refusals were typed), and carries its own case with its facts.
func TestRefusalsKeepCodeAndSentence(t *testing.T) {
	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		want     *shipmentv1.ShipmentServiceError
	}{
		{
			"channel_not_found", shipment_v1.RefuseNotFound(), connect.CodeNotFound, "shipment channel not found",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_ChannelNotFound{ChannelNotFound: &shipmentv1.ChannelNotFoundError{}}},
		},
		{
			"code_exists", shipment_v1.RefuseCodeExists("jne"), connect.CodeAlreadyExists, `code "jne" already exists`,
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_CodeExists{CodeExists: &shipmentv1.CodeExistsError{Code: "jne"}}},
		},
		{
			"code_of_deleted_channel", shipment_v1.RefuseCodeOfDeletedChannel("jnt"), connect.CodeAlreadyExists,
			`code "jnt" belongs to a deleted channel — restore it instead`,
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_CodeOfDeletedChannel{
				CodeOfDeletedChannel: &shipmentv1.CodeOfDeletedChannelError{Code: "jnt"},
			}},
		},
		{
			"duplicate_code", shipment_v1.RefuseDuplicateCode(), connect.CodeAlreadyExists, "a shipment channel with this code already exists",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_DuplicateCode{DuplicateCode: &shipmentv1.DuplicateCodeError{}}},
		},
		{
			"biteship_code_malformed", shipment_v1.RefuseBiteshipCodeMalformed(), connect.CodeInvalidArgument,
			"the Biteship courier code must be lower-case letters, digits or _, up to 50",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_BiteshipCodeMalformed{BiteshipCodeMalformed: &shipmentv1.BiteshipCodeMalformedError{}}},
		},
		{
			"tracking_url_not_https", shipment_v1.RefuseTrackingURLNotHTTPS(), connect.CodeInvalidArgument,
			"the tracking link must start with https://",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_TrackingUrlNotHttps{TrackingUrlNotHttps: &shipmentv1.TrackingUrlNotHttpsError{}}},
		},
		{
			"tracking_url_no_resi", shipment_v1.RefuseTrackingURLNoResi(), connect.CodeInvalidArgument,
			"the tracking link must hold {resi} where the resi goes",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_TrackingUrlNoResi{TrackingUrlNoResi: &shipmentv1.TrackingUrlNoResiError{}}},
		},
		{
			"tracking_url_not_web_address", shipment_v1.RefuseTrackingURLNotWebAddress(), connect.CodeInvalidArgument,
			"the tracking link is not a web address",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_TrackingUrlNotWebAddress{
				TrackingUrlNotWebAddress: &shipmentv1.TrackingUrlNotWebAddressError{},
			}},
		},
		{
			"resi_malformed", shipment_v1.RefuseResiMalformed(), connect.CodeInvalidArgument, "the resi must be 1 to 100 characters",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_ResiMalformed{ResiMalformed: &shipmentv1.ResiMalformedError{}}},
		},
		{
			"checks_busy", shipment_v1.RefuseChecksBusy(), connect.CodeResourceExhausted,
			"two label checks are already running — try again in a moment",
			&shipmentv1.ShipmentServiceError{Err: &shipmentv1.ShipmentServiceError_ChecksBusy{ChecksBusy: &shipmentv1.ChecksBusyError{Running: 2}}},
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
