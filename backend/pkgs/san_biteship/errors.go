package san_biteship

import (
	"errors"
	"fmt"
	"net/http"
)

// The kinds of failure a caller tells apart with errors.Is.
var (
	// ErrNoAPIKey — the client holds no API key. Nothing was sent.
	ErrNoAPIKey = errors.New("biteship: no API key")

	// ErrUnauthorized — Biteship refused the key: HTTP 401 or 403, or one of the authentication codes it documents
	// (https://biteship.com/en/docs/api/authentication) under any status.
	ErrUnauthorized = errors.New("biteship: the API key was refused")

	// ErrNotFound — Biteship does not know this waybill for this courier: its tracking code 40003003 (*Waybill not
	// found. It's either not activated or expired*), or HTTP 404.
	ErrNotFound = errors.New("biteship: waybill not found")
)

// APIError is any answer Biteship gave that is not a tracking: a non-2xx status, or a 2xx body saying
// `"success": false`. It carries what Biteship said, never what was sent.
//
// ErrUnauthorized and ErrNotFound arrive as an *APIError too, so errors.As always reaches Biteship's own words;
// errors.Is(err, ErrNotFound) / errors.Is(err, ErrUnauthorized) tells those two apart from the rest.
type APIError struct {
	// HTTPStatus is the response's HTTP status — 200 for a `"success": false` body.
	HTTPStatus int
	// Code is Biteship's own error code (e.g. 40003001), 0 when the body carried none.
	Code int
	// Message is Biteship's `error` text (or `message`), else the HTTP status text.
	Message string

	kind error
}

// Error reads `biteship: HTTP 400, code 40003001: Failed to retrieve tracking number.`
func (e *APIError) Error() string {
	msg := e.Message
	if msg == "" {
		msg = http.StatusText(e.HTTPStatus)
	}

	if e.Code != 0 {
		return fmt.Sprintf("biteship: HTTP %d, code %d: %s", e.HTTPStatus, e.Code, msg)
	}

	return fmt.Sprintf("biteship: HTTP %d: %s", e.HTTPStatus, msg)
}

// Unwrap answers ErrUnauthorized or ErrNotFound when the error is one of those, else nil.
func (e *APIError) Unwrap() error {
	return e.kind
}

// codeWaybillNotFound is Biteship's tracking code for a waybill it does not know (its 2022 API reference, *Tracking
// Error Codes*: "Waybill not found. It's either not activated or expired").
const codeWaybillNotFound = 40003003

// authCodes are the authentication codes Biteship documents.
var authCodes = map[int]bool{
	40000001: true, // Authentication for your key has failed.
	40101001: true, // Authorization failed
	40101002: true, // No account found with associated key
	40101003: true, // Cannot process authorization
	40301001: true, // There's no match token for this key
	40301002: true, // User information not found.
}

// newAPIError classifies one refusal.
func newAPIError(httpStatus, code int, message string) *APIError {
	e := &APIError{HTTPStatus: httpStatus, Code: code, Message: message}

	switch {
	case httpStatus == http.StatusUnauthorized, httpStatus == http.StatusForbidden, authCodes[code]:
		e.kind = ErrUnauthorized
	case code == codeWaybillNotFound, httpStatus == http.StatusNotFound:
		e.kind = ErrNotFound
	}

	return e
}
