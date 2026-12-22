package document_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW DocumentService REFUSES — one helper per DocumentServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.document.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

var (
	errTokenMalformed  = errors.New("malformed token")
	errTokenInvalid    = errors.New("invalid token")
	errTokenExpired    = errors.New("token expired")
	errNoPendingUpload = errors.New("no pending upload for this token")
	errFileNotUploaded = errors.New("the file was not uploaded to storage")
)

func refuse(code connect.Code, sentence error, err *documentv1.DocumentServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// notFound is a document that is not there, is another team's, or is not confirmed yet — one answer for all three, so
// a caller cannot probe ids to learn what another team holds.
func notFound() error {
	return refuse(connect.CodeNotFound, errDocumentMissing, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_DocumentNotFound{DocumentNotFound: &documentv1.DocumentNotFoundError{}},
	})
}

func shareWithSelf() error {
	return refuse(connect.CodeInvalidArgument, errShareWithSelf, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_ShareWithSelf{ShareWithSelf: &documentv1.ShareWithSelfError{}},
	})
}

func resourceTypeUnknown(resourceType documentv1.DocumentResourceType) error {
	sentence := fmt.Errorf("unknown resource type %v", resourceType)

	return refuse(connect.CodeInvalidArgument, sentence, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_ResourceTypeUnknown{
			ResourceTypeUnknown: &documentv1.ResourceTypeUnknownError{ResourceType: resourceType},
		},
	})
}

func orderLabelsNotUploaded() error {
	return refuse(connect.CodeInvalidArgument, errOrderLabelsAreNotUploaded, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_OrderLabelsNotUploaded{
			OrderLabelsNotUploaded: &documentv1.OrderLabelsNotUploadedError{},
		},
	})
}

func appIconWrongType() error {
	return refuse(connect.CodeInvalidArgument, errAppIconType, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_AppIconWrongType{AppIconWrongType: &documentv1.AppIconWrongTypeError{}},
	})
}

// fileTooLarge is RequestUpload's: the size the upload declared is above its type's cap.
func fileTooLarge(sizeBytes, maxBytes int64, resourceText string) error {
	sentence := fmt.Errorf("file too large: %d bytes exceeds the %d-byte limit of its type (%s)", sizeBytes, maxBytes, resourceText)

	return refuse(connect.CodeInvalidArgument, sentence, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_FileTooLarge{
			FileTooLarge: &documentv1.FileTooLargeError{
				SizeBytes:    sizeBytes,
				MaxBytes:     maxBytes,
				ResourceType: resourceTypeFromText(resourceText),
			},
		},
	})
}

func uploadTokenMalformed() error {
	return refuse(connect.CodeInvalidArgument, errTokenMalformed, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_UploadTokenMalformed{
			UploadTokenMalformed: &documentv1.UploadTokenMalformedError{},
		},
	})
}

func uploadTokenInvalid() error {
	return refuse(connect.CodeInvalidArgument, errTokenInvalid, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_UploadTokenInvalid{UploadTokenInvalid: &documentv1.UploadTokenInvalidError{}},
	})
}

func uploadTokenExpired() error {
	return refuse(connect.CodeInvalidArgument, errTokenExpired, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_UploadTokenExpired{UploadTokenExpired: &documentv1.UploadTokenExpiredError{}},
	})
}

func noPendingUpload() error {
	return refuse(connect.CodeFailedPrecondition, errNoPendingUpload, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_NoPendingUpload{NoPendingUpload: &documentv1.NoPendingUploadError{}},
	})
}

func fileNotUploaded() error {
	return refuse(connect.CodeFailedPrecondition, errFileNotUploaded, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_FileNotUploaded{FileNotUploaded: &documentv1.FileNotUploadedError{}},
	})
}

// uploadedFileTooLarge is ConfirmUpload's: the bytes that landed are above the type's cap.
func uploadedFileTooLarge(maxBytes int64, resourceText string) error {
	sentence := fmt.Errorf("the uploaded file exceeds the %d-byte limit of its type (%s)", maxBytes, resourceText)

	return refuse(connect.CodeInvalidArgument, sentence, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_UploadedFileTooLarge{
			UploadedFileTooLarge: &documentv1.UploadedFileTooLargeError{
				MaxBytes:     maxBytes,
				ResourceType: resourceTypeFromText(resourceText),
			},
		},
	})
}

// appIconNotFound and notAnAppIcon are AppIcon's (a Go method the app service calls in-process): each wraps its exported
// sentinel, so errors.Is(err, ErrAppIconNotFound) / ErrNotAnAppIcon still answers through the Connect error.
func appIconNotFound() error {
	return refuse(connect.CodeNotFound, ErrAppIconNotFound, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_AppIconNotFound{AppIconNotFound: &documentv1.AppIconNotFoundError{}},
	})
}

func notAnAppIcon() error {
	return refuse(connect.CodeInvalidArgument, ErrNotAnAppIcon, &documentv1.DocumentServiceError{
		Err: &documentv1.DocumentServiceError_NotAnAppIcon{NotAnAppIcon: &documentv1.NotAnAppIconError{}},
	})
}
