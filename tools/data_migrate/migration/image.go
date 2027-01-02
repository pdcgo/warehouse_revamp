package migration

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"time"

	"connectrpc.com/connect"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1/documentv1connect"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
)

// OldAssetURL is the old system's image address, an image id appended as `?id=` — e.g.
// https://pdcgudang.et.r.appspot.com/v1/assets/get (old_asset.url).
type OldAssetURL string

// maxImageBytes is the new system's cap on an uploaded file (document_service's maxSizeFor).
const maxImageBytes = 15 << 20

// fetchRetries and fetchBackoff: an old image answered with a 5xx, or not answered at all, is asked for again up to
// fetchRetries times, waiting fetchBackoff, then twice that, then four times (1s, 2s, 4s) (owner, 2026-12-26). Vars
// only so a test can make the wait short.
var (
	fetchRetries = 3
	fetchBackoff = time.Second
)

// imageExtensions names an uploaded image's file type (mime.ExtensionsByType is not used: on Windows it also answers
// the registry's, `.jfif` first for a JPEG).
var imageExtensions = map[string]string{
	"image/png":  ".png",
	"image/jpeg": ".jpg",
	"image/webp": ".webp",
	"image/gif":  ".gif",
}

// errImageMissing is an old image the old system answered with something other than the image: it is skipped.
var errImageMissing = errors.New("the old system has no such image")

// ImageCopier copies an old product image into the new system: fetched from the old asset address, uploaded through
// document_service as a PRODUCT_IMAGE of the product's team (RequestUpload → PUT → ConfirmUpload), and answered as the
// new public URL and thumbnail.
type ImageCopier struct {
	assetURL       string
	httpClient     *http.Client
	documentClient documentv1connect.DocumentServiceClient
}

func NewImageCopier(assetURL OldAssetURL, documentClient documentv1connect.DocumentServiceClient) *ImageCopier {
	return &ImageCopier{
		assetURL:       strings.TrimRight(string(assetURL), "?"),
		httpClient:     &http.Client{Timeout: time.Minute},
		documentClient: documentClient,
	}
}

// CopyAll copies the old images in order, at most 5 (the new system's gallery; the first is the cover). An image
// the old system does not have, or one over 15 MiB, is skipped with a warning; the old system not answering at all,
// or the new one refusing an upload, stops with an error.
func (c *ImageCopier) CopyAll(ctx context.Context, teamID uint64, oldImageIDs []string) ([]*productv1.ProductImage, error) {
	images := []*productv1.ProductImage{}

	for _, id := range oldImageIDs {
		if len(images) == 5 {
			break
		}

		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}

		image, err := c.Copy(ctx, teamID, id)
		if errors.Is(err, errImageMissing) {
			slog.Warn("old image skipped", "image", id, "err", err)
			continue
		}

		if err != nil {
			return nil, err
		}

		images = append(images, image)
	}

	return images, nil
}

// Copy copies one old image.
func (c *ImageCopier) Copy(ctx context.Context, teamID uint64, oldImageID string) (*productv1.ProductImage, error) {
	data, contentType, err := c.fetch(ctx, oldImageID)
	if err != nil {
		return nil, err
	}

	// The old id names no file type; the stored name gets one from what the bytes are.
	filename := oldImageID + imageExtensions[contentType]

	requested, err := c.documentClient.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       teamID,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PRODUCT_IMAGE,
		ContentType:  contentType,
		SizeBytes:    int64(len(data)),
		Filename:     filename,
	}))
	if err != nil {
		return nil, fmt.Errorf("image %s: requesting the upload: %w", oldImageID, err)
	}

	method := requested.Msg.GetMethod()
	if method == "" {
		method = http.MethodPut
	}

	put, err := http.NewRequestWithContext(ctx, method, requested.Msg.GetUploadUrl(), bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("image %s: %w", oldImageID, err)
	}

	// The headers are signed with the URL: sent back exactly.
	for name, value := range requested.Msg.GetHeaders() {
		put.Header.Set(name, value)
	}

	res, err := c.httpClient.Do(put)
	if err != nil {
		return nil, fmt.Errorf("image %s: uploading: %w", oldImageID, err)
	}

	body, _ := io.ReadAll(io.LimitReader(res.Body, 1024))
	res.Body.Close()

	if res.StatusCode/100 != 2 {
		return nil, fmt.Errorf("image %s: uploading: %s %s", oldImageID, res.Status, body)
	}

	confirmed, err := c.documentClient.ConfirmUpload(ctx, connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: requested.Msg.GetUploadToken(),
	}))
	if err != nil {
		return nil, fmt.Errorf("image %s: confirming the upload: %w", oldImageID, err)
	}

	document := confirmed.Msg.GetDocument()

	return &productv1.ProductImage{Url: document.GetPublicUrl(), ThumbnailUrl: document.GetThumbnailUrl()}, nil
}

// fetch reads one old image: its bytes and content type. A 5xx or no answer is retried (fetchRetries, backing off);
// any other answer that is not the image is final. Still failing, an answer that is not the image is errImageMissing,
// no answer at all an error.
func (c *ImageCopier) fetch(ctx context.Context, oldImageID string) ([]byte, string, error) {
	address := c.assetURL + "?id=" + url.QueryEscape(oldImageID)

	for retry := 0; ; retry++ {
		data, contentType, err := c.fetchOnce(ctx, address)
		if err == nil {
			return data, contentType, nil
		}

		if !retryable(err) || retry == fetchRetries {
			return nil, "", fmt.Errorf("image %s: %w", oldImageID, err)
		}

		wait := fetchBackoff << retry

		slog.Info("old image not fetched, retrying", "image", oldImageID, "retry", retry+1, "of", fetchRetries, "wait", wait, "err", err)

		select {
		case <-ctx.Done():
			return nil, "", ctx.Err()
		case <-time.After(wait):
		}
	}
}

// statusError is the old system answering with a status other than 200.
type statusError struct {
	code int
}

func (e statusError) Error() string {
	return http.StatusText(e.code)
}

// retryable: a 5xx, or no answer at all, may pass on a second try; a 4xx, a file too large or empty will not.
func retryable(err error) bool {
	var status statusError
	if errors.As(err, &status) {
		return status.code >= 500
	}

	return !errors.Is(err, errImageMissing)
}

func (c *ImageCopier) fetchOnce(ctx context.Context, address string) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, "", err
	}

	res, err := c.httpClient.Do(req)
	if err != nil {
		return nil, "", fmt.Errorf("fetching %s: %w", address, err)
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("%w: %s answered %w", errImageMissing, address, statusError{code: res.StatusCode})
	}

	data, err := io.ReadAll(io.LimitReader(res.Body, maxImageBytes+1))
	if err != nil {
		return nil, "", fmt.Errorf("reading %s: %w", address, err)
	}

	if len(data) > maxImageBytes {
		return nil, "", fmt.Errorf("%w: %s is over 15 MiB", errImageMissing, address)
	}

	if len(data) == 0 {
		return nil, "", fmt.Errorf("%w: %s answered nothing", errImageMissing, address)
	}

	contentType, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
	if !strings.HasPrefix(contentType, "image/") {
		contentType = http.DetectContentType(data)
	}

	return data, contentType, nil
}
