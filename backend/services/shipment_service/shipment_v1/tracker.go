package shipment_v1

import (
	"context"
	"strings"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
)

// Tracker is the one question the tracking read asks of Biteship (an-orders-tracking-is-read-through-biteship) —
// *san_biteship.Client outside a test, a fake that counts calls inside one.
type Tracker interface {
	PublicTracking(ctx context.Context, waybillID, courierCode string) (*san_biteship.Tracking, error)
}

// NewTracker builds the Biteship client from the app's config — the provider both composition roots wire
// (cmd/app_development, cmd/shipment_service). No key → nil: the service then holds no client and the read answers
// NOT_CONFIGURED without a lookup, and nothing else changes. An empty base URL keeps Biteship's own.
func NewTracker(cfg san_biteship.Configuration) Tracker {
	if strings.TrimSpace(cfg.APIKey) == "" {
		return nil
	}

	return san_biteship.New(cfg.APIKey, san_biteship.WithBaseURL(cfg.BaseURL))
}
