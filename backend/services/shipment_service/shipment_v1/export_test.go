package shipment_v1

import (
	"io"
	"time"

	"github.com/pdcgo/san_receipt_readers"
	"gorm.io/gorm"
)

// NewServiceWithExtract is NewService with the label reader swapped for `extract` — so a test can hold a check
// open, which no real label does for long enough to race against. Compiled into tests only.
func NewServiceWithExtract(extract func(io.Reader) (san_receipt_readers.ReceiptData, error)) *Service {
	s := NewService(nil, nil)
	s.extract = extract

	return s
}

// NewServiceWithClock is NewService with the clock swapped for `now` — so a test can read a kept tracking copy 29 or
// 31 minutes later. Compiled into tests only.
func NewServiceWithClock(db *gorm.DB, tracker Tracker, now func() time.Time) *Service {
	s := NewService(db, tracker)
	s.now = now

	return s
}

// The refusal helpers (refusals.go), for refusals_test.go's table: each one's code, English sentence and case.
var (
	RefuseNotFound                 = notFound
	RefuseCodeExists               = codeExists
	RefuseCodeOfDeletedChannel     = codeOfDeletedChannel
	RefuseDuplicateCode            = duplicateCode
	RefuseBiteshipCodeMalformed    = biteshipCodeMalformed
	RefuseTrackingURLNotHTTPS      = trackingURLNotHTTPS
	RefuseTrackingURLNoResi        = trackingURLNoResi
	RefuseTrackingURLNotWebAddress = trackingURLNotWebAddress
	RefuseResiMalformed            = resiMalformed
	RefuseChecksBusy               = checksBusy
)
