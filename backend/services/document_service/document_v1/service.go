// Package document_v1 implements warehouse.document.v1.DocumentService.
//
// The bytes never pass through here: RequestUpload issues a PUT URL, the client uploads directly,
// ConfirmUpload verifies and promotes the object. Every RPC is team-scoped except ConfirmUpload,
// whose capability is the server-signed upload token.
package document_v1

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1/documentv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"
)

type Service struct {
	db     *gorm.DB
	signer docstore.Signer
	store  docstore.ObjectStore
	cfg    docstore.Config
}

var _ documentv1connect.DocumentServiceHandler = (*Service)(nil)

// NewService builds the DocumentService on the local filesystem backend (Config defaults filled).
// A cloud backend would swap the signer/store here and change nothing else.
func NewService(db *gorm.DB, cfg docstore.Config) *Service {
	cfg = docstore.DefaultConfig(cfg)

	return &Service{
		db:     db,
		signer: docstore.NewLocalSigner(cfg),
		store:  docstore.NewLocalStore(cfg),
		cfg:    cfg,
	}
}

const (
	statusPending = "pending"
	statusActive  = "active"
)

// resource types, as stored in the `resource_type` TEXT column.
const (
	resourceGeneral        = "general"
	resourceProfilePicture = "profile_picture"
	resourceProductImage   = "product_image"
	// An order's shipping receipt — image or PDF, and PRIVATE (see isPublic below).
	resourceOrderReceipt = "order_receipt"
	// Proof that a payment between two teams left a bank (a-payment-must-carry-proof). PRIVATE — a
	// transfer slip names an account number — and the ONE type routinely read by a team that does not
	// own it, through a share.
	resourcePaymentProof = "payment_proof"
	// A marketplace settlement statement, stored by the settlement importer. Private.
	resourceSettlementStatement = "settlement_statement"
	// An order list exported as .xlsx (one-export-is-the-list-as-a-file). Private: it names buyers and phones.
	resourceOrderExport = "order_export"
	// A screen's table exported as .xlsx — a supplier page tab's (each-supplier-tab-exports-its-own-table). Private.
	resourceTableExport = "table_export"
	// Several orders' labels merged into one PDF for the warehouse that prints them
	// (a-warehouse-prints-the-labels-of-orders-it-ships). Private, and written only by StoreOrderLabels — never uploaded.
	resourceOrderLabels = "order_labels"
	// One version of an app the root team publishes — e.g. the San Warehouse Extension's .zip
	// (root-publishes-apps-and-the-teams-download-them). Private, filed under the root team, uploaded only by Root
	// (requireAppFileUploader), up to AppFileMaxSizeBytes, and read by other teams only through AppFileURL. Never swept.
	resourceAppFile = "app_file"
	// An app's icon (apps-get-a-detail-page-an-icon-and-a-markdown-guide) — a PNG, JPEG or WebP up to
	// AppIconMaxSizeBytes. PUBLIC like a profile picture (the app service copies its URL onto the app), filed under the
	// root team and uploaded only by Root — the same gate as an app file (requireAppFileUploader). Never swept.
	resourceAppIcon = "app_icon"
)

var errOrderLabelsAreNotUploaded = errors.New("an order labels file is made by the order service, never uploaded")

// errAppFilesAreRootsOwn: an app file or icon is Root's, in the root team — the root team's Administrator passes every
// request policy (the interceptor's root-team bypass), so the handler narrows what the proto cannot say.
var errAppFilesAreRootsOwn = errors.New("an app file or icon is uploaded only by Root, in the root team")

// requireAppFileUploader refuses an APP_FILE or APP_ICON upload unless Root makes it in the root team. RequestUpload's
// policy admits every team role and, through the root-team bypass, the root team's Administrator; for an app's files
// only Root manages (root-publishes-apps-and-the-teams-download-them), so the rest is PermissionDenied. Every other
// type is untouched.
func requireAppFileUploader(ctx context.Context, teamID uint64, resourceText string) error {
	if resourceText != resourceAppFile && resourceText != resourceAppIcon {
		return nil
	}

	if teamID != san_auth.RootTeamID || san_auth.GetScope(ctx) != san_auth.RootTeamID ||
		san_auth.GetCallerRole(ctx) != role_basev1.Role_ROLE_ROOT {
		return connect.NewError(connect.CodePermissionDenied, errAppFilesAreRootsOwn)
	}

	return nil
}

// maxSizeFor is the most bytes one file of a resource type may hold — checked on the size RequestUpload is told and
// again on the bytes ConfirmUpload finds. An app file may be up to docstore.AppFileMaxSizeBytes (50 MiB — an
// extension's .zip), an app icon up to docstore.AppIconMaxSizeBytes (1 MiB); every other type keeps the one ceiling,
// the configured MaxSizeBytes (docstore.DefaultMaxSizeBytes, 15 MiB, unless a config says otherwise).
func (s *Service) maxSizeFor(resourceText string) int64 {
	switch resourceText {
	case resourceAppFile:
		return docstore.AppFileMaxSizeBytes
	case resourceAppIcon:
		return docstore.AppIconMaxSizeBytes
	}

	return s.cfg.MaxSizeBytes
}

// appIconTypes are the image types an app icon may be (the decision's *the icon* row: "a square PNG, JPG or WebP").
var appIconTypes = []string{"image/png", "image/jpeg", "image/webp"}

var errAppIconType = errors.New("an app icon is a PNG, JPEG or WebP image")

// requireContentType holds a type's own content types — today only an app icon's — on the type the browser declares
// (RequestUpload) and on the bytes that land (ConfirmUpload sniffs them with http.DetectContentType, which knows the
// three). Every other type takes any content type. InvalidArgument for anything else.
func requireContentType(resourceText, contentType string) error {
	if resourceText != resourceAppIcon {
		return nil
	}

	mediaType, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(contentType)), ";")

	if !slices.Contains(appIconTypes, strings.TrimSpace(mediaType)) {
		return connect.NewError(connect.CodeInvalidArgument, errAppIconType)
	}

	return nil
}

func resourceTypeToText(t documentv1.DocumentResourceType) (string, error) {
	switch t {
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL:
		return resourceGeneral, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PROFILE_PICTURE:
		return resourceProfilePicture, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PRODUCT_IMAGE:
		return resourceProductImage, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT:
		return resourceOrderReceipt, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF:
		return resourcePaymentProof, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_SETTLEMENT_STATEMENT:
		return resourceSettlementStatement, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_EXPORT:
		return resourceOrderExport, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_TABLE_EXPORT:
		return resourceTableExport, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_LABELS:
		// The merged labels are the order service's answer (StoreOrderLabels), so RequestUpload refuses the type: a
		// browser could otherwise store any file under the name of a print it never made.
		return "", errOrderLabelsAreNotUploaded
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_FILE:
		// Uploaded, but only by Root in the root team — RequestUpload's requireAppFileUploader holds that.
		return resourceAppFile, nil
	case documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_ICON:
		// The same gate as an app file, and only a PNG, JPEG or WebP (requireContentType).
		return resourceAppIcon, nil
	default:
		return "", fmt.Errorf("unknown resource type %v", t)
	}
}

func resourceTypeFromText(text string) documentv1.DocumentResourceType {
	switch text {
	case resourceGeneral:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL
	case resourceProfilePicture:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PROFILE_PICTURE
	case resourceProductImage:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PRODUCT_IMAGE
	case resourceOrderReceipt:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT
	case resourcePaymentProof:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF
	case resourceSettlementStatement:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_SETTLEMENT_STATEMENT
	case resourceOrderExport:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_EXPORT
	case resourceTableExport:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_TABLE_EXPORT
	case resourceOrderLabels:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_LABELS
	case resourceAppFile:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_FILE
	case resourceAppIcon:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_ICON
	default:
		return documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_UNSPECIFIED
	}
}

// isPublic reports whether a resource type is served at a stable public URL (an <img src>) rather
// than a short-lived signed one. Product images and avatars are shown inline, so they are public.
//
// An ORDER RECEIPT is NOT: it names a buyer and an address, so it is read through a signed URL by
// somebody who belongs to the team, exactly as a GENERAL document is. Neither is a PAYMENT PROOF —
// a transfer slip names an account number, and it is reachable by a second team through a share,
// which a stable public URL would make meaningless. Nor an APP FILE: it is read only by the teams its app is shown to,
// through a fresh signed link each time (AppFileURL). An APP ICON is public, like an avatar: the app list draws it.
func isPublic(text string) bool {
	return text == resourceProfilePicture || text == resourceProductImage || text == resourceAppIcon
}

var errDocumentMissing = errors.New("document not found")

func notFound() error {
	return connect.NewError(connect.CodeNotFound, errDocumentMissing)
}
