package settlement_importer_v1

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
)

// THE TWO SOURCES' DATE LINE, PER SHOP (the-extension-syncs-shopee-wallet-transactions). A file's key (an md5 of its
// columns) can never equal a synced row's (`shopee:wallet:<id>`), so the two sources are kept apart by time:
//
//   - the FILE LINE — the newest `occurred_at` among the shop's Shopee FILE lines that posted or were already there. A
//     transaction at or before it cannot be synced (BEFORE_FILE_LINE).
//   - the SYNC LINE — the earliest `occurred_at` among the shop's synced lines that posted or were already there. A
//     Shopee file row at or after it is SKIPPED (synced_by_extension).
//
// ⚠ BOTH READS ARE INDEX-BACKED (00006): one probe per upload of the shop through
// uploaded_file_lines_file_at_idx — (uploaded_file_id, occurred_at) over the lines that posted or were already there —
// rather than every line of every upload. The LATERAL keeps it a probe: a plain MAX over the join reads each upload's
// lines.

// lineAtSQL is the newest (DESC) or earliest (ASC) moment of a shop's uploads of one kind. Its WHERE repeats the
// partial index's predicate word for word, so the planner can prove it and use the index.
const lineAtSQL = `
SELECT %s(edge.at) AS at
FROM uploaded_files f
CROSS JOIN LATERAL (
    SELECT l.occurred_at AS at
    FROM uploaded_file_lines l
    WHERE l.uploaded_file_id = f.id
      AND l.outcome IN ('posted', 'existing')
      AND l.occurred_at IS NOT NULL
    ORDER BY l.occurred_at %s
    LIMIT 1
) edge
WHERE f.team_id = ? AND f.shop_id = ? AND f.platform = 'shopee' AND f.kind = ?`

// fileLineAt is the shop's file line — the zero time when it has none.
func (s *Service) fileLineAt(ctx context.Context, teamID, shopID uint64) (time.Time, error) {
	return s.lineAt(ctx, fmt.Sprintf(lineAtSQL, "MAX", "DESC"), teamID, shopID, kindFile)
}

// syncLineAt is the shop's earliest synced transaction — the zero time when it has synced none.
func (s *Service) syncLineAt(ctx context.Context, teamID, shopID uint64) (time.Time, error) {
	return s.lineAt(ctx, fmt.Sprintf(lineAtSQL, "MIN", "ASC"), teamID, shopID, kindExtension)
}

func (s *Service) lineAt(ctx context.Context, query string, teamID, shopID uint64, kind string) (time.Time, error) {
	var at sql.NullTime

	err := s.db.
		WithContext(ctx).
		Raw(query, teamID, shopID, kind).
		Row().
		Scan(&at)
	if err != nil {
		return time.Time{}, err
	}

	if !at.Valid {
		return time.Time{}, nil
	}

	return at.Time, nil
}

// skipSyncedRows is the file side: when the shop has synced, every row at or after its earliest synced transaction is
// SKIPPED, reason synced_by_extension, whatever was decided about it before — the extension brings those rows — and
// ONE WARN line says how many. Older rows are left as they are.
func (s *Service) skipSyncedRows(
	ctx context.Context,
	file *settlement_importer_service_models.UploadedFile,
	records []record,
	log *slog.Logger,
) error {
	syncLine, err := s.syncLineAt(ctx, file.TeamID, file.ShopID)
	if err != nil {
		return err
	}

	if syncLine.IsZero() {
		return nil
	}

	skipped := 0

	for i := range records {
		if records[i].occurredOn.Before(syncLine) {
			continue
		}

		records[i].outcome = outcomeSkipped
		records[i].reason = reasonSyncedByExtension
		records[i].detail = ""
		skipped++
	}

	if skipped > 0 {
		log.WarnContext(ctx, fmt.Sprintf("%d rows from %s on are synced from the extension — skipped",
			skipped, syncLine.In(san_excel_readers.WIB).Format("2006-01-02 15:04:05")),
			"count", len(records), "file", fileToProto(file, s.now()))
	}

	return nil
}
