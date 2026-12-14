//go:build raceaudit

package document_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_service_models"
)

// The concurrency audit of AppFileDelete (audit-sql). Like ProfilePictureErase it takes no lock: it deletes files a
// missing key cannot fail on, then the rows by id. Two deletes of one version at the same second (a double click, or
// AppDelete beside AppVersionDelete) must both succeed and leave nothing — no row, no file, no share — and a download
// racing them gets a link or NotFound, never an error of its own.
func TestRace_AppFileDelete_TwiceBesideADownload(t *testing.T) {
	h := san_race.New(t)
	db := h.DB()
	svc, cfg := newService(t, db)

	prefix := fmt.Sprintf("race-app-%d-", time.Now().UnixNano())

	t.Cleanup(func() {
		db.Where("document_id LIKE ?", prefix+"%").Delete(&document_service_models.DocumentShare{})
		db.Where("id LIKE ?", prefix+"%").Delete(&document_service_models.Document{})
	})

	for round := 0; round < 20; round++ {
		var docs []document_service_models.Document

		for i := 0; i < 3; i++ {
			doc := document_service_models.Document{
				ID:           fmt.Sprintf("%s%d-%d", prefix, round, i),
				TeamID:       san_auth.RootTeamID,
				ResourceType: "app_file",
				MimeType:     "application/zip",
				SizeBytes:    3,
				Status:       "active",
			}
			doc.Filename = doc.ID + ".zip"
			doc.ObjectKey = "assets/teams/1/" + doc.ID + ".zip"

			err := db.Create(&doc).Error
			if err != nil {
				t.Fatalf("insert %s: %v", doc.ID, err)
			}

			writeObject(t, cfg, doc.ObjectKey)
			docs = append(docs, doc)
		}

		err := db.Create(&document_service_models.DocumentShare{DocumentID: docs[0].ID, TeamID: 12, GrantedBy: 1}).Error
		if err != nil {
			t.Fatalf("share: %v", err)
		}

		ids := []string{docs[0].ID, docs[1].ID, docs[2].ID}

		res := h.Race(t, racers, func(i int) error {
			if i%2 == 1 {
				_, _, err := svc.AppFileURL(context.Background(), docs[0].ID, "app-1.0.zip")
				if connect.CodeOf(err) == connect.CodeNotFound {
					return nil
				}

				return err
			}

			return svc.AppFileDelete(context.Background(), ids...)
		})

		if res.Failed() > 0 {
			res.Report(t)

			for _, o := range res.Outcomes {
				if o.Err != nil {
					t.Log(o.Err)
				}
			}

			t.Fatalf("round %d: a delete or a download failed — a second delete must succeed, a download read NotFound", round)
		}

		for _, doc := range docs {
			if rowExists(db, doc.ID) || fileExists(cfg, doc.ObjectKey) {
				t.Fatalf("round %d: %s survived two deletes", round, doc.ID)
			}
		}
	}
}
