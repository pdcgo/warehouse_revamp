package san_biteship

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Tracking is one parcel as Biteship reads it.
type Tracking struct {
	// ID is Biteship's id of this tracking object.
	ID string
	// WaybillID is the resi, as Biteship echoes it.
	WaybillID string
	// CourierCode is the courier Biteship says carries it (`courier.company`).
	CourierCode string
	// Status is the latest status.
	Status Status
	// Link is the courier's tracking page Biteship gives, "" when it gives none.
	Link string
	// History is every event in the order Biteship sent it (oldest first, in its examples) — never re-sorted here.
	History []Event
}

// Event is one line of a parcel's history.
type Event struct {
	Status    Status
	Note      string
	UpdatedAt time.Time
}

// maxBodyBytes caps what is read of one answer. A tracking with a long history is a few kilobytes.
const maxBodyBytes = 1 << 20

// PublicTracking reads one waybill (resi) carried by courierCode — Biteship's code, `jne`, `gojek`, `grab` — with
// ONE request: GET {base}/v1/trackings/{waybillID}/couriers/{courierCode}, both path-escaped, the key in the
// `authorization` header.
//
// It answers ErrNoAPIKey without sending anything when the client has no key, ErrUnauthorized when the key is
// refused, ErrNotFound when Biteship does not know the waybill, an *APIError for any other refusal, and ctx's error
// when ctx ends first. No retry: the caller decides whether to ask again.
func (c *Client) PublicTracking(ctx context.Context, waybillID, courierCode string) (*Tracking, error) {
	if c == nil || c.apiKey == "" {
		return nil, ErrNoAPIKey
	}

	if waybillID == "" || courierCode == "" {
		return nil, errors.New("biteship: a waybill id and a courier code are both required")
	}

	endpoint := c.baseURL + "/v1/trackings/" + url.PathEscape(waybillID) + "/couriers/" + url.PathEscape(courierCode)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("biteship: build the request: %w", err)
	}

	req.Header.Set("authorization", c.apiKey)
	req.Header.Set("accept", "application/json")

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("biteship: public tracking: %w", err)
	}

	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes))
	if err != nil {
		return nil, fmt.Errorf("biteship: read the answer: %w", err)
	}

	return decodeTracking(resp.StatusCode, raw)
}

// trackingBody is the JSON Biteship answers, success or not. Its success message is spelt `messsage` in Biteship's
// own example; a refusal says what went wrong in `error`.
type trackingBody struct {
	Success   *bool    `json:"success"`
	Error     string   `json:"error"`
	Message   string   `json:"message"`
	Code      flexCode `json:"code"`
	ID        string   `json:"id"`
	WaybillID string   `json:"waybill_id"`
	Courier   struct {
		Company string `json:"company"`
	} `json:"courier"`
	Link    *string `json:"link"`
	Status  string  `json:"status"`
	History []struct {
		Note      string `json:"note"`
		UpdatedAt string `json:"updated_at"`
		Status    string `json:"status"`
	} `json:"history"`
}

// flexCode reads Biteship's error code whether it arrives as a number or a string.
type flexCode int

func (f *flexCode) UnmarshalJSON(raw []byte) error {
	text := strings.Trim(string(raw), `"`)
	if text == "" || text == "null" {
		*f = 0

		return nil
	}

	n, err := strconv.Atoi(text)
	if err != nil {
		*f = 0

		return nil
	}

	*f = flexCode(n)

	return nil
}

// decodeTracking turns one answer into a Tracking or the error it is.
func decodeTracking(httpStatus int, raw []byte) (*Tracking, error) {
	var body trackingBody

	decodeErr := json.Unmarshal(raw, &body)

	if httpStatus < 200 || httpStatus > 299 {
		msg := body.Error
		if msg == "" {
			msg = body.Message
		}

		if decodeErr != nil {
			msg = http.StatusText(httpStatus)
		}

		return nil, newAPIError(httpStatus, int(body.Code), msg)
	}

	if decodeErr != nil {
		return nil, fmt.Errorf("biteship: decode the tracking: %w", decodeErr)
	}

	if body.Success != nil && !*body.Success {
		msg := body.Error
		if msg == "" {
			msg = body.Message
		}

		return nil, newAPIError(httpStatus, int(body.Code), msg)
	}

	tracking := &Tracking{
		ID:          body.ID,
		WaybillID:   body.WaybillID,
		CourierCode: body.Courier.Company,
		Status:      ParseStatus(body.Status),
		History:     make([]Event, 0, len(body.History)),
	}

	if body.Link != nil {
		tracking.Link = *body.Link
	}

	for i, h := range body.History {
		at, err := time.Parse(time.RFC3339Nano, strings.TrimSpace(h.UpdatedAt))
		if err != nil {
			return nil, fmt.Errorf("biteship: history[%d].updated_at %q is not a time: %w", i, h.UpdatedAt, err)
		}

		tracking.History = append(tracking.History, Event{
			Status:    ParseStatus(h.Status),
			Note:      h.Note,
			UpdatedAt: at,
		})
	}

	return tracking, nil
}
