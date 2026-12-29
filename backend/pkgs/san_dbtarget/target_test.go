package san_dbtarget

import (
	"strings"
	"testing"
)

// dsnValue reads one key of a `key=value key=value` DSN. The LAST occurrence wins, as it does for the postgres
// driver, so a zone appended after ours would be read here the way the driver reads it.
func dsnValue(dsn, key string) string {
	value := ""

	for _, field := range strings.Fields(dsn) {
		k, v, found := strings.Cut(field, "=")
		if found && k == key {
			value = v
		}
	}

	return value
}

// THE LOCAL DATABASE IS ON JAKARTA TIME (the-system-runs-on-jakarta-time): the session's calendar is the DSN's
// `TimeZone=Asia/Jakarta`, and nothing adds it to a DSN that lacks it (#562). LocalDSN is the DSN `san migrate`,
// `san seed`, `san user` and every database `san test` and the audit make are opened on — with the env overrides or
// without them, the zone stays.
func TestLocalDSN_IsOnJakartaTime(t *testing.T) {
	cases := []struct {
		name string
		env  map[string]string
	}{
		{
			name: "the dev defaults",
			env: map[string]string{
				"POSTGRES_HOST": "",
				"POSTGRES_PORT": "",
				"POSTGRES_USER": "",
				"POSTGRES_DB":   "",
			},
		},
		{
			name: "every override set",
			env: map[string]string{
				"POSTGRES_HOST": "db.internal",
				"POSTGRES_PORT": "6543",
				"POSTGRES_USER": "someone",
				"POSTGRES_DB":   "warehouse_test_x",
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			for key, value := range tc.env {
				t.Setenv(key, value)
			}

			dsn := LocalDSN()

			zone := dsnValue(dsn, "TimeZone")
			if zone != "Asia/Jakarta" {
				t.Fatalf("LocalDSN's TimeZone = %q, want Asia/Jakarta", zone)
			}

			if tc.env["POSTGRES_DB"] != "" && dsnValue(dsn, "dbname") != tc.env["POSTGRES_DB"] {
				t.Fatalf("LocalDSN ignored POSTGRES_DB: dbname = %q", dsnValue(dsn, "dbname"))
			}
		})
	}
}
