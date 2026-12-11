package settlement_importer_v1

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"time"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_excel_readers"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_marketplace"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_service_models"
)

// THE TWO SOURCES' DATE LINE, PER SHOP (the-extension-syncs-shopee-wallet-transactions,
// the-extension-syncs-tiktok-statement-transactions). A file's key (an md5 of its columns) can never equal a synced
// row's (`shopee:wallet:<id>`, `tiktok:statement:<id>`), so the two sources are kept apart by time:
//
//   - the FILE LINE — the newest `occurred_at` among the shop's FILE lines of the platform that posted or were already
//     there (TikTok: on its *Order details* sheet only). A synced row at or before it cannot be synced
//     (BEFORE_FILE_LINE).
//   - the SYNC LINE — the earliest `occurred_at` among the shop's synced lines of the platform that posted or were
//     already there. A file row at or after it is SKIPPED (synced_by_extension) — TikTok: an *Order details* row only;
//     its *Withdrawal records* import as before, since the panel lists no withdrawal.
//
// Shopee's line is drawn to the SECOND — its file and its wallet both give the moment. TikTok's is drawn BY JAKARTA DAY:
// its file gives a settled DATE only (midnight in the zone its Reports sheet states, UTC+7 on every Indonesian file), so
// a file row dated D and a row synced at 15:00 on D are the same day, on the same calendar.
//
// ⚠ BOTH READS ARE INDEX-BACKED (00006): one probe per upload of the shop through
// uploaded_file_lines_file_at_idx — (uploaded_file_id, occurred_at) over the lines that posted or were already there —
// rather than every line of every upload. The LATERAL keeps it a probe: a plain MAX over the join reads each upload's
// lines. TikTok's sheet condition filters that probe's rows — a file's few newer *Withdrawal records* lines are stepped
// over — and is never part of the index.

// dateLine is one platform's line: the uploads it is drawn from, the file rows it covers, and how fine it is.
type dateLine struct {
	// uploaded_files.platform.
	platform string
	// The one FILE sheet the line is drawn from and covers — "" = every sheet (a Shopee file has one).
	fileSheet string
	// Compare Jakarta days, not moments.
	byDay bool
}

var (
	shopeeDateLine = dateLine{platform: san_marketplace.ToText(marketplacev1.Marketplace_MARKETPLACE_SHOPEE)}
	tiktokDateLine = dateLine{
		platform:  san_marketplace.ToText(marketplacev1.Marketplace_MARKETPLACE_TIKTOK),
		fileSheet: tiktokOrdersSheet,
		byDay:     true,
	}
)

// dateLineOf is the platform's date line — none for a platform with no sync.
func dateLineOf(platform marketplacev1.Marketplace) (dateLine, bool) {
	switch platform {
	case marketplacev1.Marketplace_MARKETPLACE_SHOPEE:
		return shopeeDateLine, true
	case marketplacev1.Marketplace_MARKETPLACE_TIKTOK:
		return tiktokDateLine, true
	default:
		return dateLine{}, false
	}
}

// onOrBefore is the sync side: a synced row the file line already covers.
func (d dateLine) onOrBefore(at, line time.Time) bool {
	if d.byDay {
		return !jakartaDay(at).After(jakartaDay(line))
	}

	return !at.After(line)
}

// onOrAfter is the file side: a file row the sync line already covers.
func (d dateLine) onOrAfter(at, line time.Time) bool {
	if d.byDay {
		return !jakartaDay(at).Before(jakartaDay(line))
	}

	return !at.Before(line)
}

// text is a line as a person reads it — Shopee's moment, TikTok's day — in Jakarta.
func (d dateLine) text(line time.Time) string {
	if d.byDay {
		return jakartaDay(line).Format(dateLayout)
	}

	return line.In(san_excel_readers.WIB).Format("2006-01-02 15:04:05")
}

// jakartaDay is the calendar day a moment falls on in Jakarta, as a UTC midnight to compare by.
func jakartaDay(t time.Time) time.Time {
	at := t.In(san_excel_readers.WIB)

	return time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, time.UTC)
}

// dayText is a line's Jakarta day, `YYYY-MM-DD` — "" when there is none.
func dayText(line time.Time) string {
	if line.IsZero() {
		return ""
	}

	return jakartaDay(line).Format(dateLayout)
}

// lineAtSQL is the newest (DESC) or earliest (ASC) moment of a shop's uploads of one platform and kind, its lines
// narrowed by an optional sheet condition. Its WHERE repeats the partial index's predicate word for word, so the
// planner can prove it and use the index.
const lineAtSQL = `
SELECT %s(edge.at) AS at
FROM uploaded_files f
CROSS JOIN LATERAL (
    SELECT l.occurred_at AS at
    FROM uploaded_file_lines l
    WHERE l.uploaded_file_id = f.id
      AND l.outcome IN ('posted', 'existing')
      AND l.occurred_at IS NOT NULL%s
    ORDER BY l.occurred_at %s
    LIMIT 1
) edge
WHERE f.team_id = ? AND f.shop_id = ? AND f.platform = ? AND f.kind = ?`

// fileLineAt is the shop's file line — the zero time when it has none. The sheet is a LITERAL from this package's own
// constants, never a caller's text.
func (s *Service) fileLineAt(ctx context.Context, line dateLine, teamID, shopID uint64) (time.Time, error) {
	sheet := ""
	if line.fileSheet != "" {
		sheet = "\n      AND l.sheet = '" + line.fileSheet + "'"
	}

	return s.lineAt(ctx, fmt.Sprintf(lineAtSQL, "MAX", sheet, "DESC"), line.platform, teamID, shopID, kindFile)
}

// syncLineAt is the shop's earliest synced row — the zero time when it has synced none.
func (s *Service) syncLineAt(ctx context.Context, line dateLine, teamID, shopID uint64) (time.Time, error) {
	return s.lineAt(ctx, fmt.Sprintf(lineAtSQL, "MIN", "", "ASC"), line.platform, teamID, shopID, kindExtension)
}

func (s *Service) lineAt(ctx context.Context, query, platform string, teamID, shopID uint64, kind string) (time.Time, error) {
	var at sql.NullTime

	err := s.db.
		WithContext(ctx).
		Raw(query, teamID, shopID, platform, kind).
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

// skipSyncedRows is the file side: when the shop has synced, every row the sync line covers is SKIPPED, reason
// synced_by_extension, whatever was decided about it before — the extension brings those rows — and ONE WARN line says
// how many. Older rows, and rows of a sheet the line does not cover, are left as they are.
func (s *Service) skipSyncedRows(
	ctx context.Context,
	line dateLine,
	file *settlement_importer_service_models.UploadedFile,
	records []record,
	log *slog.Logger,
) error {
	syncLine, err := s.syncLineAt(ctx, line, file.TeamID, file.ShopID)
	if err != nil {
		return err
	}

	if syncLine.IsZero() {
		return nil
	}

	skipped := 0

	for i := range records {
		if line.fileSheet != "" && records[i].sheet != line.fileSheet {
			continue
		}

		if !line.onOrAfter(records[i].occurredOn, syncLine) {
			continue
		}

		records[i].outcome = outcomeSkipped
		records[i].reason = reasonSyncedByExtension
		records[i].detail = ""
		skipped++
	}

	if skipped > 0 {
		log.WarnContext(ctx, fmt.Sprintf("%d rows from %s on are synced from the extension — skipped",
			skipped, line.text(syncLine)),
			"count", len(records), "file", fileToProto(file, s.now()))
	}

	return nil
}
