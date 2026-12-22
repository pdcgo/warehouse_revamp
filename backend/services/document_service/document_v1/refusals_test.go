package document_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
)

// refusalOf is the DocumentServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *documentv1.DocumentServiceError {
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

		typed, ok := msg.(*documentv1.DocumentServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no DocumentServiceError detail", err)

	return nil
}

// Every helper of refusals.go keeps the refusal's Connect code and its English sentence BYTE FOR BYTE (the sentences
// below are copied from the code before the refusals were typed), and carries its own case with its facts.
func TestRefusalsKeepCodeAndSentence(t *testing.T) {
	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		want     *documentv1.DocumentServiceError
	}{
		{
			"document_not_found", document_v1.RefuseNotFound(), connect.CodeNotFound, "document not found",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_DocumentNotFound{DocumentNotFound: &documentv1.DocumentNotFoundError{}}},
		},
		{
			"share_with_self", document_v1.RefuseShareWithSelf(), connect.CodeInvalidArgument,
			"a document is already readable by the team that owns it",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_ShareWithSelf{ShareWithSelf: &documentv1.ShareWithSelfError{}}},
		},
		{
			"resource_type_unknown", document_v1.RefuseResourceTypeUnknown(documentv1.DocumentResourceType(99)), connect.CodeInvalidArgument,
			"unknown resource type 99",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_ResourceTypeUnknown{
				ResourceTypeUnknown: &documentv1.ResourceTypeUnknownError{ResourceType: documentv1.DocumentResourceType(99)},
			}},
		},
		{
			"order_labels_not_uploaded", document_v1.RefuseOrderLabelsNotUploaded(), connect.CodeInvalidArgument,
			"an order labels file is made by the order service, never uploaded",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_OrderLabelsNotUploaded{OrderLabelsNotUploaded: &documentv1.OrderLabelsNotUploadedError{}}},
		},
		{
			"app_icon_wrong_type", document_v1.RefuseAppIconWrongType(), connect.CodeInvalidArgument,
			"an app icon is a PNG, JPEG or WebP image",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_AppIconWrongType{AppIconWrongType: &documentv1.AppIconWrongTypeError{}}},
		},
		{
			"file_too_large", document_v1.RefuseFileTooLarge(2000, 1000, "app_icon"), connect.CodeInvalidArgument,
			"file too large: 2000 bytes exceeds the 1000-byte limit of its type (app_icon)",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_FileTooLarge{FileTooLarge: &documentv1.FileTooLargeError{
				SizeBytes: 2000, MaxBytes: 1000, ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_ICON,
			}}},
		},
		{
			"upload_token_malformed", document_v1.RefuseUploadTokenMalformed(), connect.CodeInvalidArgument, "malformed token",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_UploadTokenMalformed{UploadTokenMalformed: &documentv1.UploadTokenMalformedError{}}},
		},
		{
			"upload_token_invalid", document_v1.RefuseUploadTokenInvalid(), connect.CodeInvalidArgument, "invalid token",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_UploadTokenInvalid{UploadTokenInvalid: &documentv1.UploadTokenInvalidError{}}},
		},
		{
			"upload_token_expired", document_v1.RefuseUploadTokenExpired(), connect.CodeInvalidArgument, "token expired",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_UploadTokenExpired{UploadTokenExpired: &documentv1.UploadTokenExpiredError{}}},
		},
		{
			"no_pending_upload", document_v1.RefuseNoPendingUpload(), connect.CodeFailedPrecondition, "no pending upload for this token",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_NoPendingUpload{NoPendingUpload: &documentv1.NoPendingUploadError{}}},
		},
		{
			"file_not_uploaded", document_v1.RefuseFileNotUploaded(), connect.CodeFailedPrecondition, "the file was not uploaded to storage",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_FileNotUploaded{FileNotUploaded: &documentv1.FileNotUploadedError{}}},
		},
		{
			"uploaded_file_too_large", document_v1.RefuseUploadedFileTooLarge(1000, "general"), connect.CodeInvalidArgument,
			"the uploaded file exceeds the 1000-byte limit of its type (general)",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_UploadedFileTooLarge{UploadedFileTooLarge: &documentv1.UploadedFileTooLargeError{
				MaxBytes: 1000, ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
			}}},
		},
		{
			"app_icon_not_found", document_v1.RefuseAppIconNotFound(), connect.CodeNotFound,
			"no confirmed app icon has this id — upload it again",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_AppIconNotFound{AppIconNotFound: &documentv1.AppIconNotFoundError{}}},
		},
		{
			"not_an_app_icon", document_v1.RefuseNotAnAppIcon(), connect.CodeInvalidArgument, "the document is not an app icon",
			&documentv1.DocumentServiceError{Err: &documentv1.DocumentServiceError_NotAnAppIcon{NotAnAppIcon: &documentv1.NotAnAppIconError{}}},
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

	// The two exported sentinels the app service may match keep answering errors.Is through the Connect error.
	if !errors.Is(document_v1.RefuseAppIconNotFound(), document_v1.ErrAppIconNotFound) {
		t.Error("app_icon_not_found no longer wraps ErrAppIconNotFound")
	}

	if !errors.Is(document_v1.RefuseNotAnAppIcon(), document_v1.ErrNotAnAppIcon) {
		t.Error("not_an_app_icon no longer wraps ErrNotAnAppIcon")
	}
}
