package app_v1

import (
	"context"
	"path"
	"strings"
	"unicode/utf8"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppVersionDownloadUrl hands back a short-lived signed link to a version's file (the decision's *the download* row):
// the server checks the caller's team type against the app's ticks (Root in the root team: always), then document_service
// signs the link — the bytes never pass through this server. The file downloads as `<app name>-<version>.<ext>`
// (downloadName). NOT_FOUND when the version's app is not shown to the caller, or its file is gone.
func (s *Service) AppVersionDownloadUrl(
	ctx context.Context,
	req *connect.Request[appv1.AppVersionDownloadUrlRequest],
) (*connect.Response[appv1.AppVersionDownloadUrlResponse], error) {
	msg := req.Msg

	v, err := s.viewOf(ctx, msg.GetTeamId())
	if err != nil {
		return nil, err
	}

	if v.none() {
		return nil, versionNotFound()
	}

	db := s.db.WithContext(ctx)

	var versions []app_service_models.AppVersion

	err = db.
		Where("id = ?", msg.GetVersionId()).
		Limit(1).
		Find(&versions).
		Error
	if err != nil {
		return nil, internal(err)
	}

	if len(versions) == 0 {
		return nil, versionNotFound()
	}

	version := versions[0]

	app, err := findApp(db, version.AppID)
	if err != nil {
		return nil, err
	}

	if app == nil || !v.shows(app) {
		return nil, versionNotFound()
	}

	url, expiresAt, err := s.files.AppFileURL(ctx, version.DocumentID, downloadName(app.Name, version.Version, version.Filename))
	if err != nil {
		if connect.CodeOf(err) == connect.CodeNotFound {
			return nil, versionNotFound()
		}

		return nil, internal(err)
	}

	return connect.NewResponse(&appv1.AppVersionDownloadUrlResponse{
		Url:           url,
		ExpiresAtUnix: expiresAt.Unix(),
	}), nil
}

// downloadName is the name a version's file downloads as: `<app name>-<version>.<ext>`, the extension taken from the
// stored filename (`.tar.gz`-style double extensions kept whole). Both halves are CLEANED for a file system: each of
// `/ \ : * ? " < > |` and every control character becomes `-`, and spaces and dots are trimmed off the ends of the
// base name — "San Warehouse: Ext" + "1.2.0" + "build.zip" → "San Warehouse- Ext-1.2.0.zip". An extension longer than
// 16 characters is no extension and is dropped.
func downloadName(appName, version, filename string) string {
	base := strings.Trim(cleanFileChars(appName+"-"+version), " .")
	if base == "" {
		base = "app"
	}

	return base + fileExt(filename)
}

// maxExtLen is the longest extension kept, its dot included.
const maxExtLen = 16

// fileExt is a stored filename's extension, its dot included; "" when it has none. A `.tar` before the last extension
// is kept with it (`.tar.gz`).
func fileExt(filename string) string {
	name := path.Base(strings.ReplaceAll(filename, `\`, "/"))

	ext := path.Ext(name)
	if ext == "" || ext == "." || ext == name {
		return ""
	}

	stem := strings.TrimSuffix(name, ext)

	inner := path.Ext(stem)
	if strings.EqualFold(inner, ".tar") && inner != stem {
		ext = inner + ext
	}

	ext = cleanFileChars(ext)
	if utf8.RuneCountInString(ext) > maxExtLen {
		return ""
	}

	return ext
}

// cleanFileChars turns each character a file system refuses in a name into `-`.
func cleanFileChars(name string) string {
	var b strings.Builder

	for _, r := range name {
		if r < 0x20 || r == 0x7f || strings.ContainsRune(`/\:*?"<>|`, r) {
			b.WriteRune('-')

			continue
		}

		b.WriteRune(r)
	}

	return b.String()
}
