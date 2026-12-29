package san_testdb_test

import (
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE TESTS RUN ON THE PRODUCTION CALENDAR (the-system-runs-on-jakarta-time): the test DSN's `TimeZone=Asia/Jakarta`
// makes the session Jakarta, as the server's DSN does. An instant at 23:30 UTC is 06:30 WIB the NEXT day, and
// CURRENT_DATE is today in Jakarta, never in UTC.
func TestSession_IsOnTheJakartaCalendar(t *testing.T) {
	db := san_testdb.DB(t)

	var zone string

	err := db.Raw(`SELECT current_setting('TimeZone')`).Scan(&zone).Error
	if err != nil {
		t.Fatal(err)
	}

	if zone != "Asia/Jakarta" {
		t.Fatalf("the session's TimeZone is %q, want Asia/Jakarta — does TEST_DATABASE_URL carry TimeZone=Asia/Jakarta?",
			zone)
	}

	var day string

	err = db.Raw(`SELECT to_char(CAST(TIMESTAMPTZ '2026-11-04 23:30:00+00' AS date), 'YYYY-MM-DD')`).Scan(&day).Error
	if err != nil {
		t.Fatal(err)
	}

	if day != "2026-11-05" {
		t.Fatalf("23:30 UTC on 4 Nov is day %s, want 2026-11-05 — 06:30 WIB", day)
	}

	wib := time.FixedZone("WIB", 7*60*60)
	before := time.Now().In(wib).Format(time.DateOnly)

	var today string

	err = db.Raw(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD')`).Scan(&today).Error
	if err != nil {
		t.Fatal(err)
	}

	after := time.Now().In(wib).Format(time.DateOnly)

	if today != before && today != after {
		t.Fatalf("CURRENT_DATE is %s, the Jakarta day is %s", today, after)
	}
}

// A TEST DATABASE HOLDS NO SEEDED REGIONS (the-regions-are-seeded-by-a-migration). region_service's 00003 seeds the
// whole country into every migrated database — this one too, the version table says so — and san_testdb empties it
// right after, so a test sees only the regions it inserts itself (region_v1's tests insert real codes such as '11',
// which would collide with the seed).
func TestATestDatabaseHoldsNoSeededRegions(t *testing.T) {
	db := san_testdb.DB(t)

	var version int64

	err := db.Raw(`SELECT coalesce(max(version_id), 0) FROM region_service_version`).Scan(&version).Error
	if err != nil {
		t.Fatal(err)
	}

	if version < 3 {
		t.Fatalf("region_service is at version %d — want its seed migration 00003 applied", version)
	}

	var regions int64

	err = db.Raw(`SELECT count(*) FROM regions`).Scan(&regions).Error
	if err != nil {
		t.Fatal(err)
	}

	if regions != 0 {
		t.Fatalf("the test database holds %d regions — want none: the seed migration's rows are emptied after migrating",
			regions)
	}
}
