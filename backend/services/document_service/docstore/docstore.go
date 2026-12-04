// Package docstore is the storage seam for document_service: the Signer/ObjectStore interfaces the
// handlers depend on, plus a local filesystem backend for dev and tests. A cloud backend (GCS/S3)
// implements the same two interfaces and drops in without touching the handlers.
package docstore

import (
	"io"
	"os"
	"path/filepath"
	"time"
)

// Config configures the storage backend and the upload lifecycle.
type Config struct {
	// Dir is the local filesystem root the local backend stores objects under.
	Dir string

	// BaseURL is the public URL of the file endpoint clients PUT to / GET from (the local
	// FileHandler is mounted at BaseURL's path). E.g. "http://localhost:8080/local-storage".
	BaseURL string

	// TokenSecret signs upload tokens (HMAC). Must be non-empty in production.
	TokenSecret string

	// MaxSizeBytes caps an upload; URLTTL is how long an upload/download URL is valid.
	MaxSizeBytes int64
	URLTTL       time.Duration
}

// DefaultMaxSizeBytes is the ceiling on ONE uploaded file: 15 MiB
// (an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once, docs/business/shipment/context_decision.md).
//
// ⚠ ONE CEILING FOR EVERY RESOURCE TYPE BUT ONE. The owner raised it from 10 MiB for the file attached to an order, and
// the raise held for every type — so a payment proof, a product image, a profile picture and an order export may be
// 15 MiB too. The order form states the same number (frontend ReceiptUpload's MAX_BYTES). The one exception is an app
// file (AppFileMaxSizeBytes).
const DefaultMaxSizeBytes = 15 << 20

// AppFileMaxSizeBytes is the ceiling on ONE app file — a version of an app the root team publishes, e.g. the San
// Warehouse Extension's .zip (root-publishes-apps-and-the-teams-download-them, docs/business/apps/context_decision.md:
// "any type, up to 50 MB"). The only type past DefaultMaxSizeBytes, and only Root uploads one (document_v1.maxSizeFor).
const AppFileMaxSizeBytes = 50 << 20

// AppIconMaxSizeBytes is the ceiling on ONE app icon — a square PNG, JPEG or WebP the app list and detail page draw
// (apps-get-a-detail-page-an-icon-and-a-markdown-guide: "up to 1 MB"). Below DefaultMaxSizeBytes, and only Root uploads
// one (document_v1.maxSizeFor).
const AppIconMaxSizeBytes = 1 << 20

// The two prefixes an object moves between: incoming (unconfirmed) → assets (permanent).
const (
	IncomingPrefix = "incoming"
	AssetPrefix    = "assets"
)

// DefaultConfig fills dev-friendly defaults for anything unset.
func DefaultConfig(cfg Config) Config {
	if cfg.Dir == "" {
		cfg.Dir = filepath.Join(os.TempDir(), "warehouse_document_storage")
	}

	if cfg.MaxSizeBytes == 0 {
		cfg.MaxSizeBytes = DefaultMaxSizeBytes
	}

	if cfg.URLTTL == 0 {
		cfg.URLTTL = 15 * time.Minute
	}

	return cfg
}

// Signer mints the URLs clients use to move bytes directly to/from storage.
type Signer interface {
	// SignedPutURL is where the client PUTs the bytes for a not-yet-confirmed object.
	SignedPutURL(key, contentType string) string
	// SignedGetURL is a time-limited URL to read a private object. It carries the file's own NAME
	// (a-download-keeps-its-files-name): the storage answers with `Content-Disposition: inline; filename=…`, so a
	// file the browser cannot show downloads under that name rather than the object key. "" = no name.
	SignedGetURL(key, filename string) string
	// PublicURL is the stable URL of a public object.
	PublicURL(key string) string
}

// ObjectStore is the metadata/lifecycle side: the bytes themselves travel over the signed URLs.
type ObjectStore interface {
	// Stat returns the stored object's size. contentType may be empty (the local backend does not
	// persist it), in which case the caller skips the type check.
	Stat(key string) (size int64, contentType string, err error)
	// Move relocates an object (incoming → assets on confirm).
	Move(srcKey, dstKey string) error
	// Delete removes an object.
	Delete(key string) error
	// Open reads an object's bytes (used to generate a thumbnail from an uploaded image).
	Open(key string) (io.ReadCloser, error)
	// Put writes a derived object (the generated thumbnail).
	Put(key string, r io.Reader) error
}
