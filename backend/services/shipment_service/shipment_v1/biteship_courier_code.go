package shipment_v1

import (
	"errors"
	"regexp"
	"strings"

	"connectrpc.com/connect"
)

// THE CHANNEL'S BITESHIP CODE — the code Biteship knows a courier by (an-orders-tracking-is-read-through-biteship,
// its *which courier* row): `jne`, `gojek` for GoSend, `grab` for GrabExpress; "" = Biteship cannot track it, and its
// orders keep the link only. Root keeps it (only-root-manages-channels).
//
// The 50-character cap is also the proto's (`max_len`), checked by the validator before a handler runs; the table's
// CHECK `shipment_channels_biteship_courier_code_shape` (shipment 00004) is the last word on the same shape.

// biteshipCodeShape is lower-case letters, digits and `_`, up to 50 — empty included.
var biteshipCodeShape = regexp.MustCompile(`^[a-z0-9_]{0,50}$`)

var errBiteshipCodeShape = errors.New("the Biteship courier code must be lower-case letters, digits or _, up to 50")

// checkBiteshipCode trims the code a write sends and answers what to store, or INVALID_ARGUMENT.
func checkBiteshipCode(raw string) (string, error) {
	code := strings.TrimSpace(raw)

	if !biteshipCodeShape.MatchString(code) {
		return "", connect.NewError(connect.CodeInvalidArgument, errBiteshipCodeShape)
	}

	return code, nil
}
