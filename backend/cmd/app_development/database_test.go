package main

import (
	"strings"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE SESSION'S CALENDAR COMES FROM THE DSN (the-system-runs-on-jakarta-time): NewDatabase is plain GORM, whose
// postgres driver sets the session's TimeZone from the DSN's `TimeZone=Asia/Jakarta` — and nothing adds the zone, so
// the same DSN without it is on the server's own default (UTC in the Postgres image).
func TestNewDatabase_TheSessionIsOnTheDSNsTimeZone(t *testing.T) {
	san_testdb.DB(t)

	dsn := san_testdb.DSN()

	zone := sessionZone(t, dsn)
	if zone != "Asia/Jakarta" {
		t.Fatalf("NewDatabase's session is on %q, want Asia/Jakarta — does the DSN carry TimeZone=Asia/Jakarta?", zone)
	}

	bare := strings.Replace(dsn, " TimeZone=Asia/Jakarta", "", 1)
	if bare == dsn {
		t.Log("the test DSN names its zone in another form: the half without it is not run")

		return
	}

	zone = sessionZone(t, bare)
	if zone == "Asia/Jakarta" {
		t.Fatalf("a DSN without TimeZone is on Asia/Jakarta too — something adds the zone, or the server's default is " +
			"Jakarta")
	}
}

// sessionZone opens NewDatabase on the DSN and reads its session's TimeZone.
func sessionZone(t *testing.T, dsn string) string {
	t.Helper()

	db, err := NewDatabase(&Config{DatabaseURL: dsn})
	if err != nil {
		t.Fatal(err)
	}

	raw, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}

	defer raw.Close()

	var zone string

	err = db.Raw(`SELECT current_setting('TimeZone')`).Scan(&zone).Error
	if err != nil {
		t.Fatal(err)
	}

	return zone
}
