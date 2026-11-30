package san_testdb_test

import (
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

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
