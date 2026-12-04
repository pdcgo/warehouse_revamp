package main

import (
	"context"
	"time"

	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
	document_v1 "github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
)

// appFileLinker answers app_service's AppFiles from document_service: the files of the apps Root publishes
// (root-publishes-apps-and-the-teams-download-them) are document_service's private APP_FILEs of the root team. The app
// service has already checked the caller's team type is ticked on the app (or that Root manages it); document_service
// checks the file is an app file of the root team — ACTIVE, to read or sign it — and reads, signs or deletes it under its
// own identity.
//
// It calls plain methods, not RPCs — as orderLabelLinker calls LabelURL — because which file a team may open is the app
// service's finding, and must never come from a browser.
type appFileLinker struct {
	documents *document_v1.Service
}

func NewAppFileLinker(documents *document_v1.Service) app_v1.AppFiles {
	return &appFileLinker{documents: documents}
}

func (l *appFileLinker) AppFile(ctx context.Context, documentID string) (app_v1.AppFileInfo, error) {
	file, err := l.documents.AppFile(ctx, documentID)
	if err != nil {
		return app_v1.AppFileInfo{}, err
	}

	return app_v1.AppFileInfo{Filename: file.Filename, SizeBytes: file.SizeBytes, MimeType: file.MimeType}, nil
}

func (l *appFileLinker) AppFileURL(ctx context.Context, documentID, downloadName string) (string, time.Time, error) {
	return l.documents.AppFileURL(ctx, documentID, downloadName)
}

func (l *appFileLinker) AppFileDelete(ctx context.Context, documentIDs ...string) error {
	return l.documents.AppFileDelete(ctx, documentIDs...)
}

// AppIcon and AppIconDelete are the icons' door (apps-get-a-detail-page-an-icon-and-a-markdown-guide): document_service
// checks the id is a confirmed APP_ICON of the root team — a NotFound or InvalidArgument otherwise, which app_service
// answers INVALID_ARGUMENT — and hands back its public URL; the delete takes only app icons.
func (l *appFileLinker) AppIcon(ctx context.Context, documentID string) (app_v1.AppIconInfo, error) {
	icon, err := l.documents.AppIcon(ctx, documentID)
	if err != nil {
		return app_v1.AppIconInfo{}, err
	}

	return app_v1.AppIconInfo{PublicURL: icon.PublicURL}, nil
}

func (l *appFileLinker) AppIconDelete(ctx context.Context, documentIDs ...string) error {
	return l.documents.AppIconDelete(ctx, documentIDs...)
}
