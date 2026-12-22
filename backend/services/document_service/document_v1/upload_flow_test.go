package document_v1_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"connectrpc.com/connect"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"
)

// The private happy path: request → PUT → confirm → download a short-lived signed URL.
func TestUploadFlow_PrivateDocument(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	ctx := context.Background()

	up, err := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       2,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
		ContentType:  "application/pdf",
		SizeBytes:    12,
		Filename:     "receipt.pdf",
	}))
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}
	if up.Msg.GetMethod() != "PUT" || up.Msg.GetUploadToken() == "" {
		t.Fatalf("bad RequestUpload response: %+v", up.Msg)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("hello, world"))

	conf, err := svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload: %v", err)
	}
	doc := conf.Msg.GetDocument()
	if doc.GetId() == "" || doc.GetPublicUrl() != "" {
		t.Fatalf("private doc should have an id and NO public url: %+v", doc)
	}

	dl, err := svc.GetDownloadUrl(ctx, connect.NewRequest(&documentv1.GetDownloadUrlRequest{
		TeamId: 2, DocumentId: doc.GetId(),
	}))
	if err != nil {
		t.Fatalf("GetDownloadUrl: %v", err)
	}
	if dl.Msg.GetPublic() || dl.Msg.GetExpiresAtUnix() == 0 || dl.Msg.GetUrl() == "" {
		t.Fatalf("private download should be non-public, time-limited, non-empty: %+v", dl.Msg)
	}

	// THE LINK CARRIES THE FILE'S OWN NAME (a-download-keeps-its-files-name), and the storage answers with it: inline,
	// so a PDF still previews, named, so a download is not called after its object key.
	if !strings.Contains(dl.Msg.GetUrl(), "filename=receipt.pdf") {
		t.Fatalf("download url %q does not carry the file's name", dl.Msg.GetUrl())
	}

	parsed, err := url.Parse(dl.Msg.GetUrl())
	if err != nil {
		t.Fatalf("parse the download url: %v", err)
	}

	rec := httptest.NewRecorder()
	docstore.NewLocalFileHandler(cfg).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, docstore.LocalMountPath+
		strings.TrimPrefix(parsed.Path, strings.TrimRight(mustPath(t, cfg.BaseURL), "/")+"/")+"?"+parsed.RawQuery, nil))

	if got := rec.Header().Get("Content-Disposition"); got != `inline; filename=receipt.pdf` {
		t.Fatalf("Content-Disposition = %q, want inline with the file's name", got)
	}

	if rec.Body.String() != "hello, world" {
		t.Fatalf("served %q", rec.Body.String())
	}
}

// mustPath is a base URL's path, so a signed URL can be turned back into the key the file handler serves.
func mustPath(t *testing.T, raw string) string {
	t.Helper()

	parsed, err := url.Parse(raw)
	if err != nil {
		t.Fatalf("parse %q: %v", raw, err)
	}

	return parsed.Path
}

// The public path: a profile picture gets a stable public URL and no expiry.
func TestUploadFlow_PublicImage(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	ctx := context.Background()

	up, err := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       2,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PROFILE_PICTURE,
		ContentType:  "image/png",
		SizeBytes:    4,
		Filename:     "avatar.png",
	}))
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("png!"))

	conf, err := svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload: %v", err)
	}
	if conf.Msg.GetDocument().GetPublicUrl() == "" {
		t.Fatal("public image should have a public url after confirm")
	}

	dl, err := svc.GetDownloadUrl(ctx, connect.NewRequest(&documentv1.GetDownloadUrlRequest{
		TeamId: 2, DocumentId: conf.Msg.GetDocument().GetId(),
	}))
	if err != nil {
		t.Fatalf("GetDownloadUrl: %v", err)
	}
	if !dl.Msg.GetPublic() || dl.Msg.GetExpiresAtUnix() != 0 {
		t.Fatalf("public download should be public with no expiry: %+v", dl.Msg)
	}
}

// A product image (#60/#80) is public like an avatar and MUST be an allowed resource_type — the
// pending row is inserted at RequestUpload, so a missing value in the documents_resource_type_valid
// CHECK fails here with a constraint violation (this is the #80 regression).
func TestUploadFlow_ProductImage(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	ctx := context.Background()

	up, err := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       2,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PRODUCT_IMAGE,
		ContentType:  "image/jpeg",
		SizeBytes:    4,
		Filename:     "product.jpg",
	}))
	if err != nil {
		t.Fatalf("RequestUpload (product image): %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("jpg!"))

	conf, err := svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload (product image): %v", err)
	}
	// Public, so it carries a stable URL — which is exactly what the product row stores.
	if conf.Msg.GetDocument().GetPublicUrl() == "" {
		t.Fatal("product image should have a public url after confirm")
	}
}

// Confirm before the bytes land is a precondition failure, not a success.
func TestConfirmUpload_MissingBytes(t *testing.T) {
	db := san_testdb.DB(t)
	svc, _ := newService(t, db)
	ctx := context.Background()

	up, err := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId: 2, ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
		ContentType: "application/pdf", SizeBytes: 10, Filename: "x.pdf",
	}))
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	// No putBytes — the object was never uploaded.
	_, err = svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("code = %v, want FailedPrecondition", connect.CodeOf(err))
	}

	if refusalOf(t, err).GetFileNotUploaded() == nil {
		t.Fatalf("refusal %v, want file_not_uploaded", refusalOf(t, err))
	}
}

// A forged/garbage token is rejected — the HMAC guards it.
func TestConfirmUpload_ForgedTokenRejected(t *testing.T) {
	db := san_testdb.DB(t)
	svc, _ := newService(t, db)

	_, err := svc.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: "not.a.valid.token",
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("code = %v, want InvalidArgument", connect.CodeOf(err))
	}

	// "not" decodes, so the signature is what fails.
	if refusalOf(t, err).GetUploadTokenInvalid() == nil {
		t.Fatalf("refusal %v, want upload_token_invalid", refusalOf(t, err))
	}
}

// GetDownloadUrl is team-scoped: another team can't fetch a URL for this team's document.
func TestGetDownloadUrl_CrossTeamIsolation(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	ctx := context.Background()

	up, _ := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId: 2, ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
		ContentType: "application/pdf", SizeBytes: 3, Filename: "secret.pdf",
	}))
	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("abc"))
	conf, err := svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload: %v", err)
	}

	// Team 3 asks for team 2's document.
	_, err = svc.GetDownloadUrl(ctx, connect.NewRequest(&documentv1.GetDownloadUrlRequest{
		TeamId: 3, DocumentId: conf.Msg.GetDocument().GetId(),
	}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("cross-team download code = %v, want NotFound", connect.CodeOf(err))
	}

	if refusalOf(t, err).GetDocumentNotFound() == nil {
		t.Fatalf("refusal %v, want document_not_found", refusalOf(t, err))
	}
}

// An over-limit upload is refused up front — on the size the browser DECLARES, before a byte is sent. The ceiling is
// 15 MiB (an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once): exactly that is asked for, one byte more is not.
func TestRequestUpload_TooLarge(t *testing.T) {
	db := san_testdb.DB(t)
	svc, _ := newService(t, db)

	ask := func(size int64) error {
		_, err := svc.RequestUpload(context.Background(), connect.NewRequest(&documentv1.RequestUploadRequest{
			TeamId: 2, ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT,
			ContentType: "application/pdf", SizeBytes: size, Filename: "huge.pdf",
		}))

		return err
	}

	err := ask(15 << 20)
	if err != nil {
		t.Fatalf("a 15 MiB file was refused: %v", err)
	}

	err = ask(15<<20 + 1)
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("code = %v, want InvalidArgument", connect.CodeOf(err))
	}

	tooLarge := refusalOf(t, err).GetFileTooLarge()
	if tooLarge.GetSizeBytes() != 15<<20+1 || tooLarge.GetMaxBytes() != 15<<20 {
		t.Fatalf("refusal %v, want file_too_large of 15 MiB + 1 against 15 MiB", refusalOf(t, err))
	}
}

// A settlement statement is PRIVATE: the settlement importer stores the .xlsx under its content hash, and
// it is read back only through a short-lived signed URL — it lists every order and what the platform took.
func TestUploadFlow_SettlementStatementIsPrivate(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	ctx := context.Background()

	const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

	up, err := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       2,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_SETTLEMENT_STATEMENT,
		ContentType:  xlsx,
		SizeBytes:    2,
		Filename:     "3f2a9c0b7d1e4f5a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c.xlsx",
	}))
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("PK"))

	conf, err := svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload: %v", err)
	}

	doc := conf.Msg.GetDocument()
	if doc.GetResourceType() != documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_SETTLEMENT_STATEMENT ||
		doc.GetPublicUrl() != "" || doc.GetMimeType() != xlsx {
		t.Fatalf("a statement must come back private, typed, and as the xlsx it is: %+v", doc)
	}

	dl, err := svc.GetDownloadUrl(ctx, connect.NewRequest(&documentv1.GetDownloadUrlRequest{
		TeamId: 2, DocumentId: doc.GetId(),
	}))
	if err != nil {
		t.Fatalf("GetDownloadUrl: %v", err)
	}

	if dl.Msg.GetPublic() || dl.Msg.GetExpiresAtUnix() == 0 {
		t.Fatalf("a statement's download must be signed and time-limited: %+v", dl.Msg)
	}
}

// A table export is PRIVATE too (each-supplier-tab-exports-its-own-table): stored as the person who exported it, read back
// only through a signed, expiring link that carries its own name (a-download-keeps-its-files-name). The CHECK of 00010
// takes the new text — an INSERT of a type the constraint does not list fails here.
func TestUploadFlow_TableExportIsPrivate(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	ctx := context.Background()

	const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

	up, err := svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       2,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_TABLE_EXPORT,
		ContentType:  xlsx,
		SizeBytes:    2,
		Filename:     "pemasok-toko-2026-11-07-101500.xlsx",
	}))
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("PK"))

	conf, err := svc.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload: %v", err)
	}

	doc := conf.Msg.GetDocument()
	if doc.GetResourceType() != documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_TABLE_EXPORT ||
		doc.GetPublicUrl() != "" || doc.GetMimeType() != xlsx {
		t.Fatalf("a table export must come back private, typed, and as the xlsx it is: %+v", doc)
	}

	dl, err := svc.GetDownloadUrl(ctx, connect.NewRequest(&documentv1.GetDownloadUrlRequest{
		TeamId: 2, DocumentId: doc.GetId(),
	}))
	if err != nil {
		t.Fatalf("GetDownloadUrl: %v", err)
	}

	if dl.Msg.GetPublic() || dl.Msg.GetExpiresAtUnix() == 0 {
		t.Fatalf("a table export's download must be signed and time-limited: %+v", dl.Msg)
	}
}
