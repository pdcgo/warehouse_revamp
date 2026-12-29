// Package san_testdb gives handler tests a real Postgres with per-test isolation.
//
// Each test gets a *gorm.DB that is already inside a transaction; everything it writes is rolled
// back when the test ends. A handler's own `tx.Transaction(...)` becomes a SAVEPOINT under it, so
// real transactional behaviour is exercised without any test leaking rows into the next.
//
// If no test database is reachable, tests SKIP rather than fail — so `go test ./...` stays green
// on a machine with no Postgres, while CI and local-with-docker run the real thing.
package san_testdb

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// Tests run against a SEPARATE database (`warehouse_test`), never the development database
// ("postgres") the owner reviews on — same Postgres instance, different database. It is created on
// demand (see ensureTestDatabase), and per-test transactions roll back, so it self-cleans.
//
// Its `TimeZone=Asia/Jakarta` is the production calendar (the-system-runs-on-jakarta-time): nothing adds the zone to a
// DSN that lacks it, so a TEST_DATABASE_URL must carry it too, or the tests run on another calendar than production.
const defaultDSN = "host=localhost port=5433 user=user password=password dbname=warehouse_test sslmode=disable TimeZone=Asia/Jakarta"

// The advisory-lock key every test process takes before migrating (see connect). The value is
// arbitrary — its only job is to be the SAME in every process, so that they queue behind each other
// instead of all migrating at once.
const migrationLockKey = 8748301

// seededFirst is the only part of the apply order that MATTERS: team_service seeds team 1 before
// user_service seeds the root user that references it. There is no cross-service FK to enforce that,
// so the order is enforced here exactly as it is in production. inventory_service comes next because its
// 00023 frees the names `suppliers` and `supplier_channels` that supplier_service's 00001 creates
// (the-supplier-gets-its-own-service). Every other service owns its own tables (HARD RULE 3) and can go
// anywhere.
var seededFirst = []string{"team_service", "user_service", "inventory_service"}

// migrationServices lists what to migrate, DISCOVERED FROM THE FILESYSTEM rather than hand-written.
//
// It used to be a literal slice, and it went stale exactly as you would expect: revenue_service (#75)
// shipped with migrations that were never added, so its table did not exist and its tests skipped
// silently. The e2e's copy of this list had the same bug and was fixed the same way (#78). A list that
// must be updated by hand every time a service is born is a bug with a delay on it.
//
// region_service is migrated like every service — and its 00003 seeds the whole country, 91.599 rows
// (the-regions-are-seeded-by-a-migration) — but a test database keeps NONE of them: emptySeededRegions empties the
// table right after. A test that needs regions inserts the handful it actually asserts on; a test seeing the whole
// country would collide with those inserts and couple unit tests to upstream reference data.
func migrationServices(root string) ([]string, error) {
	entries, err := os.ReadDir(filepath.Join(root, "services"))
	if err != nil {
		return nil, err
	}

	seeded := make(map[string]struct{}, len(seededFirst))
	for _, s := range seededFirst {
		seeded[s] = struct{}{}
	}

	out := append([]string(nil), seededFirst...)

	for _, e := range entries {
		if !e.IsDir() || !strings.HasSuffix(e.Name(), "_service") {
			continue
		}

		if _, first := seeded[e.Name()]; first {
			continue
		}

		// A service with no migrations of its own is not an error — it simply has nothing to apply.
		_, statErr := os.Stat(filepath.Join(root, "services", e.Name(), "db_migrations"))
		if statErr != nil {
			continue
		}

		out = append(out, e.Name())
	}

	return out, nil
}

var (
	once    sync.Once
	shared  *gorm.DB
	initErr error
)

func dsn() string {
	if v := os.Getenv("TEST_DATABASE_URL"); v != "" {
		return v
	}

	return defaultDSN
}

// DSN is the test database's connection string — TEST_DATABASE_URL, else the default — for a test that opens its own
// handle through a server opener. Call it after DB(t), which creates and migrates the database or skips the test.
func DSN() string {
	return dsn()
}

// backendRoot walks up from this source file to the directory that HOLDS services/, so migration
// paths resolve no matter which package's tests are running.
//
// ⚠ It looks for services/, NOT for go.mod. It used to look for go.mod, and that broke the moment
// the module was rooted at the repository instead of at backend/ (so tools/san could live at the
// top level): every test using this package failed with "cannot find …/warehouse_revamp/services",
// because the module root and the backend root had stopped being the same directory. The thing this
// function actually needs is the directory the services live in — so that is what it looks for.
func backendRoot() string {
	_, file, _, _ := runtime.Caller(0)
	dir := filepath.Dir(file)

	for {
		info, err := os.Stat(filepath.Join(dir, "services"))
		if err == nil && info.IsDir() {
			return dir
		}

		parent := filepath.Dir(dir)
		if parent == dir {
			return dir
		}

		dir = parent
	}
}

// ensureTestDatabase creates the target database if it does not exist, connecting to the
// maintenance database ("postgres") to do so. Postgres will not auto-create `warehouse_test`, so
// this is what makes a fresh checkout — and CI, where only "postgres" exists — work with no manual
// `createdb`.
func ensureTestDatabase(testDSN string) error {
	cfg, err := pgx.ParseConfig(testDSN)
	if err != nil {
		return err
	}

	// Nothing to create if the DSN already points at the maintenance database.
	if cfg.Database == "" || cfg.Database == "postgres" {
		return nil
	}

	adminCfg := cfg.Copy()
	adminCfg.Database = "postgres"

	admin, err := sql.Open("pgx", stdlib.RegisterConnConfig(adminCfg))
	if err != nil {
		return err
	}
	defer admin.Close()

	_, err = admin.Exec(`CREATE DATABASE "` + cfg.Database + `"`)
	if err != nil {
		// A parallel test package may have created it between our check and this CREATE — success.
		//
		// Postgres says "it is already there" in TWO ways, and they are not interchangeable:
		//
		//   42P04 duplicate_database — it already existed when this CREATE ran.
		//   23505 unique_violation on pg_database_datname_index — two CREATEs raced and this one lost
		//         at the index. This is what an ACTUAL race produces, and only 42P04 was handled.
		//
		// Missing the second was worse than it sounds, because DB() reports any setup failure as "no
		// test database" and SKIPS: the losing process's whole package silently vanished while the run
		// still printed ok. A green suite that ran nothing is the failure mode this package exists to
		// prevent (cf. errMigration below). It needs a fresh database AND parallel packages to bite —
		// i.e. `db reset-test` then `go test ./...`, which is exactly what CI does on every run.
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			if pgErr.Code == "42P04" ||
				(pgErr.Code == "23505" && pgErr.ConstraintName == "pg_database_datname_index") {
				return nil
			}
		}

		return err
	}

	return nil
}

// errMigration marks "the database is there, its migrations are broken" — as opposed to "there is no
// database", which is the only thing DB() is allowed to skip on.
type errMigration struct {
	svc string
	err error
}

func (e errMigration) Error() string {
	return "migrating " + e.svc + ": " + e.err.Error()
}

func (e errMigration) Unwrap() error {
	return e.err
}

func connect() (*gorm.DB, error) {
	err := ensureTestDatabase(dsn())
	if err != nil {
		return nil, err
	}

	// THE SAME CALENDAR AS PRODUCTION (the-system-runs-on-jakarta-time): the DSN's `TimeZone=Asia/Jakarta` sets every
	// test session's zone, as the server's DSN sets its own — a test on another calendar would pass where production is
	// wrong.
	raw, err := sql.Open("pgx", dsn())
	if err != nil {
		return nil, err
	}

	err = raw.Ping()
	if err != nil {
		return nil, err
	}

	// Serialise the migration across PROCESSES, not just goroutines.
	//
	// `once` guards one process; `go test ./...` runs one process PER PACKAGE, in parallel, all against
	// this same database. goose has no cross-process lock of its own, so without this every process
	// reads the version table, every one sees a new migration as unapplied, and every one runs it: the
	// winner records it and the losers die on whatever their own statement already created ("column
	// ... already exists").
	//
	// It only bites when a migration is NEW — against an up-to-date database goose.Up is a no-op and
	// the race has nothing to race over. That is exactly why it hid for so long locally, and exactly
	// why CI would meet it EVERY run: a fresh Postgres service container plus `go test ./...` means
	// every migration is new.
	//
	// The lock is taken on a PINNED connection, not on the pool: pg_advisory_lock is SESSION-scoped, so
	// a lock and an unlock issued through *sql.DB could land on two different connections — leaving the
	// lock held by an idle session forever and every later process waiting on it.
	lockConn, err := raw.Conn(context.Background())
	if err != nil {
		return nil, err
	}

	defer func() {
		_, _ = lockConn.ExecContext(context.Background(), `SELECT pg_advisory_unlock($1)`, migrationLockKey)
		_ = lockConn.Close()
	}()

	_, err = lockConn.ExecContext(context.Background(), `SELECT pg_advisory_lock($1)`, migrationLockKey)
	if err != nil {
		return nil, err
	}

	// Apply every service's migrations (idempotent — a no-op once current). Each service tracks
	// its own <service>_version table, exactly like the real migrator.
	root := backendRoot()

	err = goose.SetDialect("postgres")
	if err != nil {
		return nil, err
	}

	services, err := migrationServices(root)
	if err != nil {
		return nil, err
	}

	for _, svc := range services {
		goose.SetTableName(svc + "_version")

		dir := filepath.Join(root, "services", svc, "db_migrations")

		err = goose.Up(raw, dir)
		if err != nil {
			// A BROKEN MIGRATION IS NOT A MISSING DATABASE. Both used to come back as one error, and
			// DB() skips on any error — so a migration with a syntax error skipped the whole suite
			// while `go test` printed "ok", under a message blaming an absent database. A green run
			// that ran nothing is worse than a red one.
			return nil, errMigration{svc: svc, err: err}
		}
	}

	err = emptySeededRegions(raw)
	if err != nil {
		return nil, err
	}

	return gorm.Open(postgres.New(postgres.Config{Conn: raw}), &gorm.Config{
		TranslateError: true,
		Logger:         logger.Default.LogMode(logger.Silent),
	})
}

// testDatabasePrefix is what every test database's name starts with — warehouse_test, warehouse_test_go, a worker's
// warehouse_test_w1, the templates. `san db` refuses any other name for the same reason.
const testDatabasePrefix = "warehouse_test"

// emptySeededRegions takes out the regions a migration seeded (region_service's 00003 — the whole country), so a test
// database holds only what each test inserts. It runs under the migration lock, once per test process: only a
// migration or a load commits regions here (every test rolls back), so rows found now are the seed's. A table already
// empty is left alone — the usual case, costing one indexed read.
//
// It refuses a database whose name does not say it is a test one: emptying regions where TEST_DATABASE_URL pointed
// at the dev database by mistake would delete the owner's reference data.
func emptySeededRegions(raw *sql.DB) error {
	ctx := context.Background()

	var seeded bool

	err := raw.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM regions)`).Scan(&seeded)
	if err != nil {
		return errMigration{svc: "region_service", err: err}
	}

	if !seeded {
		return nil
	}

	var name string

	err = raw.QueryRowContext(ctx, `SELECT current_database()`).Scan(&name)
	if err != nil {
		return err
	}

	if !strings.HasPrefix(name, testDatabasePrefix) {
		return errors.New("san_testdb: " + name + " holds regions and is not a test database (" + testDatabasePrefix +
			"…) — the test database's regions are emptied after migrating, so point TEST_DATABASE_URL at a test database")
	}

	// TRUNCATE, not DELETE: one step instead of a cascade per row of the self-FK. It waits for any test of another
	// process still holding a transaction on regions, which is a wait, never a deadlock — the lock it waits behind is
	// released by that test's rollback.
	_, err = raw.ExecContext(ctx, `TRUNCATE regions`)
	if err != nil {
		return errMigration{svc: "region_service", err: err}
	}

	return nil
}

// DB returns a transaction-scoped *gorm.DB for one test. Rolled back automatically at test end.
//
// The seeded root team (id 1) and root user (id 1) are present — they come from the migrations
// and survive the rollback, so every test starts from the same baseline the real system boots
// with.
func DB(t *testing.T) *gorm.DB {
	t.Helper()

	tx := Pool(t).Begin()
	if tx.Error != nil {
		t.Fatalf("san_testdb: begin: %v", tx.Error)
	}

	t.Cleanup(func() {
		tx.Rollback()
	})

	return tx
}

// Pool returns the shared *gorm.DB itself — the real connection pool, COMMITTING, with no
// per-test transaction wrapped around it and therefore nothing rolled back at the end.
//
// Almost every test wants DB() instead. Pool exists for CONCURRENCY tests (`san_race`), which
// CANNOT use DB(): two goroutines inside one transaction never block on each other's row locks,
// so a lost update or a deadlock that is real in production is structurally invisible there — the
// test passes and proves nothing. A concurrency test needs independent connections, which means
// independent transactions, which means real commits.
//
// A test using Pool owns its own cleanup. `san_race.New` does that part; prefer it to calling
// Pool directly.
func Pool(t *testing.T) *gorm.DB {
	t.Helper()

	once.Do(func() {
		shared, initErr = connect()
	})

	if initErr != nil {
		// SKIP means exactly one thing: there is no Postgres on this machine — a developer without
		// docker up, which is not their test's fault. Every OTHER setup failure is this repo's fault and
		// must be loud, because skipping turns `go test` green while running nothing at all, and a green
		// run that ran nothing is worse than a red one.
		//
		// This used to be the other way round: skip on anything that was not a broken migration. That
		// catch-all hid two real bugs, and each was invisible until someone went looking —
		//
		//   • a migration with a syntax error (#127) — reported as "no test database", suite skipped;
		//   • a CREATE DATABASE race between parallel test packages (#138) — same message, ten tests
		//     silently gone, and it only bites on a fresh database, which is every CI run.
		//
		// Both were fixed at their source, but the catch-all is what made them SILENT, so it goes too:
		// only an unreachable server skips now. If a third one ever appears, it fails, in the open.
		var connErr *pgconn.ConnectError
		if errors.As(initErr, &connErr) {
			t.Skipf("san_testdb: no test database (%v) — set TEST_DATABASE_URL or run docker compose up -d", initErr)
		}

		t.Fatalf("san_testdb: the database is reachable but setup failed — this is not a missing "+
			"database, and skipping it would run nothing while printing ok: %v", initErr)
	}

	return shared
}
