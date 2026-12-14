package main

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/pressly/goose/v3"
)

// A NEW EDITION IS A DIFF MIGRATION (a-new-region-edition-is-a-diff-migration) — proved on a scratch CSV pair, never on
// the 91,599-row seed: an old edition the seed migration holds, and a new one that keeps six codes, changes three
// (a desa's name, a provinsi's name, a desa's kode pos to none), removes four (a kecamatan with its two desa, and one
// desa) and adds four (a kecamatan with its desa, a desa, a provinsi). One name carries an apostrophe and a comma.
const oldEditionCSV = `code,parent_code,level,name,kode_pos
11,,1,Aceh,
11.01,11,2,Kabupaten Aceh Selatan,
11.01.01,11.01,3,Bakongan,
11.01.01.2001,11.01.01,4,Keude Bakongan,23773
11.01.01.2002,11.01.01,4,Ujong Mangki,23773
11.01.02,11.01,3,Kluet Utara,
11.01.02.2001,11.01.02,4,Fajar Harapan,23771
11.01.02.2018,11.01.02,4,Pasi Kuala Ba'u,23771
12,,1,Sumatera Utara,
12.01,12,2,Kabupaten Tapanuli Tengah,
12.01.01,12.01,3,Barus,
12.01.01.2001,12.01.01,4,Desa Lama,22564
12.01.01.2002,12.01.01,4,Kampung Tetap,22564
`

const newEditionCSV = `code,parent_code,level,name,kode_pos
11,,1,Aceh,
11.01,11,2,Kabupaten Aceh Selatan,
11.01.01,11.01,3,Bakongan,
11.01.01.2001,11.01.01,4,Keude Bakongan,23773
11.01.01.2002,11.01.01,4,Ujong Mangki Baru,23773
11.01.03,11.01,3,Kluet Selatan,
11.01.03.2001,11.01.03,4,"Ba'u, Hilir",23772
12,,1,Sumatera Utara Baru,
12.01,12,2,Kabupaten Tapanuli Tengah,
12.01.01,12.01,3,Barus,
12.01.01.2002,12.01.01,4,Kampung Tetap,
12.01.01.2003,12.01.01,4,Desa Baru,22564
13,,1,Sumatera Barat,
`

// A third edition after the new one: one more desa, nothing else.
const thirdEditionCSV = newEditionCSV + "13.01,13,2,Kabupaten Agam,\n"

// readEdition writes a scratch CSV into dir and reads it back as `build-seed --from-csv` reads it.
func readEdition(t *testing.T, dir, name, text string) []region {
	t.Helper()

	path := filepath.Join(dir, name)

	err := os.WriteFile(path, []byte(text), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	rows, err := readRegionSeed(path)
	if err != nil {
		t.Fatal(err)
	}

	sort.Slice(rows, func(i, j int) bool { return rows[i].Code < rows[j].Code })

	err = validateRegionTree(rows)
	if err != nil {
		t.Fatal(err)
	}

	return rows
}

func codesOf(rows []region) []string {
	codes := make([]string, 0, len(rows))
	for _, r := range rows {
		codes = append(codes, r.Code)
	}

	return codes
}

// sameEdition fails unless got holds exactly want's rows, value for value.
func sameEdition(t *testing.T, when string, got, want []region) {
	t.Helper()

	if len(got) != len(want) {
		t.Fatalf("%s: %d rows %v — want %d %v", when, len(got), codesOf(got), len(want), codesOf(want))
	}

	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("%s: row %d is %+v — want %+v", when, i, got[i], want[i])
		}
	}
}

// applySection replays one section of a generated migration on an edition.
func applySection(t *testing.T, body []byte, section string, edition []region) []region {
	t.Helper()

	ops, err := parseRegionMigrationSection("the diff", body, section)
	if err != nil {
		t.Fatal(err)
	}

	byCode := map[string]region{}
	for _, r := range edition {
		byCode[r.Code] = r
	}

	applyRegionOps(byCode, ops)

	return sortedRegions(byCode)
}

// The difference sorts every code: added, changed (old and new values), removed — and an unchanged code is in none.
func TestRegionDiffSortsEveryCode(t *testing.T) {
	dir := t.TempDir()
	old := readEdition(t, dir, "old.csv", oldEditionCSV)
	next := readEdition(t, dir, "new.csv", newEditionCSV)

	d := diffRegions(old, next)

	want := map[string][]string{
		"added":   {"11.01.03", "11.01.03.2001", "12.01.01.2003", "13"},
		"changed": {"11.01.01.2002", "12", "12.01.01.2002"},
		"removed": {"11.01.02", "11.01.02.2001", "11.01.02.2018", "12.01.01.2001"},
	}

	var changed []string
	for _, c := range d.Changed {
		if c.Old.Code != c.New.Code || c.Old == c.New {
			t.Errorf("a change %+v → %+v is not one code with other values", c.Old, c.New)
		}

		changed = append(changed, c.New.Code)
	}

	got := map[string][]string{"added": codesOf(d.Added), "changed": changed, "removed": codesOf(d.Removed)}

	for kind, codes := range want {
		if strings.Join(got[kind], " ") != strings.Join(codes, " ") {
			t.Errorf("%s: %v — want %v", kind, got[kind], codes)
		}
	}

	if d.Changed[2].New.KodePos != "" || d.Changed[2].Old.KodePos != "22564" {
		t.Errorf("12.01.01.2002's kode pos change is %q → %q — want 22564 → none", d.Changed[2].Old.KodePos,
			d.Changed[2].New.KodePos)
	}

	if !diffRegions(old, old).empty() || !diffRegions(next, next).empty() {
		t.Error("an edition against itself has a difference")
	}
}

// The diff migration's up takes the old edition to the new one and its down takes the new one back to the old, exactly;
// the upserts go level by level (a new kecamatan before its new desa) and the deletes children first.
func TestRegionDiffMigrationUpAndDownAreTheEditions(t *testing.T) {
	dir := t.TempDir()
	old := readEdition(t, dir, "old.csv", oldEditionCSV)
	next := readEdition(t, dir, "new.csv", newEditionCSV)

	body, _, err := renderRegionDiffMigration(old, next)
	if err != nil {
		t.Fatal(err)
	}

	again, _, err := renderRegionDiffMigration(old, next)
	if err != nil || !bytes.Equal(body, again) {
		t.Fatalf("two renders of the same editions differ (%v)", err)
	}

	sameEdition(t, "the up over the old edition", applySection(t, body, "Up", old), next)
	sameEdition(t, "the down over the new edition", applySection(t, body, "Down", next), old)

	text := string(body)

	if !strings.HasPrefix(text, regionGeneratedHeader+"\n") {
		t.Errorf("the diff does not open with the generated header:\n%s", text[:200])
	}

	up, down, _ := strings.Cut(text, "\n-- +goose Down\n")

	// The up: one upsert per level that has rows (1, 3, 4 — no kabupaten changed), then one delete.
	if n := strings.Count(up, regionInsertHead+"\n"); n != 3 {
		t.Errorf("the up has %d upserts — want 3, one per level with rows", n)
	}

	kec := strings.Index(up, "('11.01.03','11.01',3,'Kluet Selatan',NULL)")
	desa := strings.Index(up, "('11.01.03.2001','11.01.03',4,'Ba''u, Hilir','23772')")

	if kec < 0 || desa < 0 || kec > desa {
		t.Errorf("the new kecamatan at %d, its new desa at %d — want both, the kecamatan's statement first", kec, desa)
	}

	if !strings.Contains(up, "('12.01.01.2002','12.01.01',4,'Kampung Tetap',NULL)") {
		t.Error("the up does not set 12.01.01.2002's kode pos to NULL")
	}

	if !strings.Contains(up, regionDeleteHead+"\n'12.01.01.2001',\n'11.01.02.2018',\n'11.01.02.2001',\n'11.01.02'\n);\n") {
		t.Errorf("the up's delete is not the removed codes, children first:\n%s", up)
	}

	if !strings.Contains(down, regionDeleteHead+"\n'13',\n'12.01.01.2003',\n'11.01.03.2001',\n'11.01.03'\n);\n") {
		t.Errorf("the down's delete is not the added codes, children first:\n%s", down)
	}

	if !strings.Contains(down, "('12',NULL,1,'Sumatera Utara',NULL)") {
		t.Error("the down does not put 12's old name back")
	}

	_, _, err = renderRegionDiffMigration(old, old)
	if err == nil {
		t.Error("a diff of an edition against itself rendered — want it refused")
	}
}

// A row line reads back as written: quotes doubled, NULL as none, a comma inside a name; a line it cannot read is
// refused, never skipped.
func TestRegionTupleReadsBack(t *testing.T) {
	for _, r := range []region{
		{Code: "11", Level: 1, Name: "Aceh"},
		{Code: "11.01.03.2001", ParentCode: "11.01.03", Level: 4, Name: "Ba'u, Hilir (O''o)", KodePos: "23772"},
		{Code: "12.01.01.2002", ParentCode: "12.01.01", Level: 4, Name: "NULL"},
	} {
		line, err := regionTupleLine(r)
		if err != nil {
			t.Fatal(err)
		}

		for _, tail := range []string{"", ","} {
			got, err := parseRegionTuple(line + tail)
			if err != nil || got != r {
				t.Errorf("%q read back as %+v (%v) — want %+v", line+tail, got, err, r)
			}
		}
	}

	for _, bad := range []string{
		"('11',NULL,1,'Aceh')",
		"('11',NULL,x,'Aceh',NULL)",
		"('11',NULL,1,'Aceh,NULL)",
		"('11',NULL,1,'Aceh',NULL);",
	} {
		_, err := parseRegionTuple(bad)
		if err == nil {
			t.Errorf("%q read back — want it refused", bad)
		}
	}

	body := []byte("-- x\n\n-- +goose Up\n-- +goose StatementBegin\n" + regionInsertHead + " VALUES\n('11',NULL,1,'Aceh',NULL\n" +
		"-- +goose StatementEnd\n\n-- +goose Down\n")

	_, err := parseRegionMigrationSection("broken.sql", body, "Up")
	if err == nil {
		t.Error("a broken row line in a migration was skipped — want it refused")
	}
}

// scratchRegionMigrations is a region_service migrations folder holding the seed migration for an edition: with schema,
// beside region_service's real 00001 and 00002 (a database test); without, beside stand-ins for them and an unrelated
// later 00004, so the next number is counted from disk.
func scratchRegionMigrations(t *testing.T, seed []region, schema bool) string {
	t.Helper()

	dir := t.TempDir()

	body, err := renderRegionMigration(seed)
	if err != nil {
		t.Fatal(err)
	}

	err = os.WriteFile(filepath.Join(dir, regionSeedMigrationName), body, 0o644)
	if err != nil {
		t.Fatal(err)
	}

	if !schema {
		for _, name := range []string{"00001_create_regions.sql", "00002_regions_kode_pos_index.sql",
			"00004_a_later_schema_change.sql"} {
			err = os.WriteFile(filepath.Join(dir, name), []byte("-- +goose Up\nSELECT 1;\n-- +goose Down\nSELECT 1;\n"), 0o644)
			if err != nil {
				t.Fatal(err)
			}
		}

		return dir
	}

	// A real database's: region_service's own schema migrations, copied.
	realDir, err := migrationsDir("region_service")
	if err != nil {
		t.Fatal(err)
	}

	for _, name := range []string{"00001_create_regions.sql", "00002_regions_kode_pos_index.sql"} {
		raw, readErr := os.ReadFile(filepath.Join(realDir, name))
		if readErr != nil {
			t.Fatal(readErr)
		}

		err = os.WriteFile(filepath.Join(dir, name), raw, 0o644)
		if err != nil {
			t.Fatal(err)
		}
	}

	return dir
}

func listDir(t *testing.T, dir string) string {
	t.Helper()

	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}

	var names []string

	for _, e := range entries {
		info, infoErr := e.Info()
		if infoErr != nil {
			t.Fatal(infoErr)
		}

		names = append(names, fmt.Sprintf("%s:%d:%d", e.Name(), info.Size(), info.ModTime().UnixNano()))
	}

	return strings.Join(names, " ")
}

// Another edition is written as the NEXT-numbered migration beside the seed, the seed untouched; the same edition again
// — or the edition the seed already holds — writes nothing; a third edition is the number after that, read from the
// seed and the diff before it.
func TestANewEditionIsWrittenAsTheNextMigration(t *testing.T) {
	scratch := t.TempDir()
	old := readEdition(t, scratch, "old.csv", oldEditionCSV)
	next := readEdition(t, scratch, "new.csv", newEditionCSV)
	third := readEdition(t, scratch, "third.csv", thirdEditionCSV)

	dir := scratchRegionMigrations(t, old, false)
	seedPath := filepath.Join(dir, regionSeedMigrationName)

	seedBytes, err := os.ReadFile(seedPath)
	if err != nil {
		t.Fatal(err)
	}

	// The edition the seed holds: nothing to write.
	plan, err := planRegionEdition(seedPath, old)
	if err != nil || plan.Path != "" || plan.Held != len(old) {
		t.Fatalf("the seed's own edition: plan %q held %d (%v) — want nothing written, %d held", plan.Path, plan.Held,
			err, len(old))
	}

	// Another edition: the next number after 00004, holding the difference.
	plan, err = planRegionEdition(seedPath, next)
	if err != nil {
		t.Fatal(err)
	}

	if filepath.Base(plan.Path) != "00005"+regionDiffMigrationSuffix || plan.Seed {
		t.Fatalf("another edition is planned as %q (seed %v) — want 00005%s", plan.Path, plan.Seed, regionDiffMigrationSuffix)
	}

	written, err := writeRegionEdition(plan)
	if err != nil || !written {
		t.Fatalf("writing the diff: written %v, err %v", written, err)
	}

	after, err := os.ReadFile(seedPath)
	if err != nil || !bytes.Equal(after, seedBytes) {
		t.Fatal("writing a new edition changed the seed migration")
	}

	steps, err := regionEditionChain(seedPath)
	if err != nil {
		t.Fatal(err)
	}

	if len(steps) != 2 {
		t.Fatalf("the chain is %d migrations — want the seed and the diff", len(steps))
	}

	sameEdition(t, "the edition the seed and the diff hold", steps[1].After, next)

	// The same edition twice: nothing written, the folder exactly as it was.
	before := listDir(t, dir)

	plan, err = planRegionEdition(seedPath, next)
	if err != nil || plan.Path != "" {
		t.Fatalf("the same edition twice: plan %q (%v) — want nothing", plan.Path, err)
	}

	written, err = writeRegionEdition(plan)
	if err != nil || written || listDir(t, dir) != before {
		t.Fatalf("the same edition twice wrote something (written %v, err %v)", written, err)
	}

	// A diff migration is never overwritten.
	_, err = writeRegionEdition(regionEditionPlan{Path: steps[1].Path, Body: []byte("-- x\n")})
	if err == nil {
		t.Fatal("a diff migration was overwritten — want it refused")
	}

	// A third edition: the number after the diff, the difference from the edition the seed AND the diff hold.
	plan, err = planRegionEdition(seedPath, third)
	if err != nil {
		t.Fatal(err)
	}

	if filepath.Base(plan.Path) != "00006"+regionDiffMigrationSuffix || len(plan.Diff.Added) != 1 ||
		len(plan.Diff.Changed) != 0 || len(plan.Diff.Removed) != 0 {
		t.Fatalf("a third edition: %q with %d added, %d changed, %d removed — want 00006, 1 added", plan.Path,
			len(plan.Diff.Added), len(plan.Diff.Changed), len(plan.Diff.Removed))
	}

	// No seed yet: the seed migration itself, the whole edition.
	empty := t.TempDir()

	plan, err = planRegionEdition(filepath.Join(empty, regionSeedMigrationName), old)
	if err != nil || !plan.Seed {
		t.Fatalf("no seed migration: plan %+v (%v) — want the seed", plan.Path, err)
	}

	// A file of the chain that is not generated is refused, not read.
	err = os.WriteFile(filepath.Join(dir, "00007"+regionDiffMigrationSuffix), []byte("-- +goose Up\nSELECT 1;\n"), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	_, err = planRegionEdition(seedPath, third)
	if err == nil || !strings.Contains(err.Error(), "generated header") {
		t.Fatalf("a hand-written diff migration in the chain: err %v — want it refused", err)
	}
}

// `san region build-seed --from-csv` end to end: the CSV of another edition writes the CSV and the next-numbered diff
// migration; run again it writes no migration. The removed-codes report finds no dev database here (an unreachable
// port) and says so instead of failing.
func TestBuildSeedFromCSVWritesTheDiffOnce(t *testing.T) {
	scratch := t.TempDir()
	old := readEdition(t, scratch, "old.csv", oldEditionCSV)

	dir := scratchRegionMigrations(t, old, false)
	seedPath := filepath.Join(dir, regionSeedMigrationName)
	out := filepath.Join(scratch, "regions.csv")

	newPath := filepath.Join(scratch, "new.csv")

	err := os.WriteFile(newPath, []byte(newEditionCSV), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	t.Setenv("POSTGRES_HOST", "127.0.0.1")
	t.Setenv("POSTGRES_PORT", "1")

	run := func() {
		t.Helper()

		err := regionCommand().Run(context.Background(), []string{"region", "build-seed", "--from-csv", newPath,
			"--out", out, "--migration", seedPath})
		if err != nil {
			t.Fatal(err)
		}
	}

	run()

	diffPath := filepath.Join(dir, "00005"+regionDiffMigrationSuffix)

	_, err = os.Stat(diffPath)
	if err != nil {
		t.Fatalf("build-seed --from-csv wrote no diff migration: %v", err)
	}

	written, err := readRegionSeed(out)
	if err != nil {
		t.Fatal(err)
	}

	sameEdition(t, "the CSV build-seed wrote", written, readEdition(t, scratch, "check.csv", newEditionCSV))

	migrations := func() []string {
		entries, err := os.ReadDir(dir)
		if err != nil {
			t.Fatal(err)
		}

		var names []string
		for _, e := range entries {
			names = append(names, e.Name())
		}

		return names
	}

	first := strings.Join(migrations(), " ")
	diffBytes, _ := os.ReadFile(diffPath)

	run()

	again, _ := os.ReadFile(diffPath)
	if strings.Join(migrations(), " ") != first || !bytes.Equal(again, diffBytes) {
		t.Fatalf("the same CSV twice wrote a migration: %s → %s", first, strings.Join(migrations(), " "))
	}
}

// THE ROUND TRIP ON A REAL DATABASE, its own (never warehouse_test, which other packages' tests share, and never the
// dev database): region_service's schema, a seed migration of the old edition and the diff to the new one. Up holds the
// new edition value for value, again changes nothing, down holds the old one exactly; over load-seed's rows of the new
// edition the diff rewrites none of them; a database holding only a fixture migrates up and down without an error;
// and a removed code an address column still names is counted.
func TestRegionDiffMigrationOnARealDatabase(t *testing.T) {
	ctx := context.Background()

	admin, err := adminConn(ctx, "")
	if err != nil {
		t.Skipf("no local Postgres (docker compose up -d): %v", err)
	}

	t.Cleanup(func() { _ = admin.Close() })

	name := fmt.Sprintf("warehouse_region_diff_test_%d", time.Now().UnixNano())

	_, err = admin.ExecContext(ctx, `CREATE DATABASE "`+name+`"`)
	if err != nil {
		t.Fatalf("creating %s: %v", name, err)
	}

	t.Cleanup(func() {
		_, _ = admin.ExecContext(context.Background(), `DROP DATABASE IF EXISTS "`+name+`" WITH (FORCE)`)
	})

	t.Setenv("POSTGRES_DB", name)

	db, err := openDatabase(ctx, localDSN(), name)
	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { _ = db.Close() })

	scratch := t.TempDir()
	old := readEdition(t, scratch, "old.csv", oldEditionCSV)
	next := readEdition(t, scratch, "new.csv", newEditionCSV)

	dir := scratchRegionMigrations(t, old, true)
	seedPath := filepath.Join(dir, regionSeedMigrationName)

	plan, err := planRegionEdition(seedPath, next)
	if err != nil {
		t.Fatal(err)
	}

	if filepath.Base(plan.Path) != "00004"+regionDiffMigrationSuffix {
		t.Fatalf("the diff is planned as %s — want 00004", plan.Path)
	}

	_, err = writeRegionEdition(plan)
	if err != nil {
		t.Fatal(err)
	}

	// goose's version table and dialect, as `san migrate` sets them for region_service; the folder is the scratch one.
	_, err = prepareMigrations("region_service")
	if err != nil {
		t.Fatal(err)
	}

	table := func() []region {
		t.Helper()

		rows, err := db.QueryContext(ctx, `SELECT code, coalesce(parent_code, ''), level, name, coalesce(kode_pos, '')
			FROM regions ORDER BY code`)
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()

		var out []region

		for rows.Next() {
			var r region

			err = rows.Scan(&r.Code, &r.ParentCode, &r.Level, &r.Name, &r.KodePos)
			if err != nil {
				t.Fatal(err)
			}

			out = append(out, r)
		}

		if rows.Err() != nil {
			t.Fatal(rows.Err())
		}

		return out
	}

	// Each row's physical version: a row an UPDATE rewrote — even to the same values — gets a new xmin and ctid.
	fingerprint := func(codes []string) string {
		t.Helper()

		var fp string

		err := db.QueryRowContext(ctx, `SELECT md5(coalesce(string_agg(code || '@' || xmin::text || '@' || ctid::text,
			',' ORDER BY code), '')) FROM regions WHERE code = ANY (string_to_array($1, ','))`,
			strings.Join(codes, ",")).Scan(&fp)
		if err != nil {
			t.Fatal(err)
		}

		return fp
	}

	up := func() {
		t.Helper()

		err := goose.UpContext(ctx, db, dir)
		if err != nil {
			t.Fatal(err)
		}
	}

	downToSeed := func() {
		t.Helper()

		err := goose.DownToContext(ctx, db, dir, 3)
		if err != nil {
			t.Fatal(err)
		}
	}

	// 1. Up: the new edition, value for value. Again: nothing rewritten.
	up()
	sameEdition(t, "after up", table(), next)

	upped := fingerprint(codesOf(next))

	up()

	if fingerprint(codesOf(next)) != upped {
		t.Fatal("a second up rewrote regions")
	}

	// 2. Down: the old edition back, exactly. Up again: the new one.
	downToSeed()
	sameEdition(t, "after the diff's down", table(), old)

	up()
	sameEdition(t, "after up again", table(), next)

	// 3. load-seed of the NEW edition before the diff ran (a dev database loaded by hand): the diff only deletes the
	// removed codes — every row of the new edition is left as load-seed wrote it.
	downToSeed()

	err = loadRegions(ctx, db, targetLocal, next, false)
	if err != nil {
		t.Fatal(err)
	}

	loaded := fingerprint(codesOf(next))

	up()
	sameEdition(t, "load-seed of the new edition, then the diff", table(), next)

	if fingerprint(codesOf(next)) != loaded {
		t.Fatal("over load-seed's rows of the new edition the diff rewrote some of them")
	}

	// 4. A test database: only a fixture of the old edition (a kecamatan the new edition removes, with one desa; a
	// provinsi it renames). Up and down run without an error; a row whose parent the fixture lacks is skipped.
	downToSeed()

	fixture := []region{old[0], old[1], old[5], old[6], old[8]} // 11, 11.01, 11.01.02, 11.01.02.2001, 12

	err = loadRegions(ctx, db, targetLocal, fixture, true)
	if err != nil {
		t.Fatal(err)
	}

	up()

	gotCodes := strings.Join(codesOf(table()), " ")
	if gotCodes != "11 11.01 11.01.03 11.01.03.2001 12 13" {
		t.Fatalf("the fixture after the diff's up holds %s — want 11 11.01 11.01.03 11.01.03.2001 12 13", gotCodes)
	}

	downToSeed()

	gotCodes = strings.Join(codesOf(table()), " ")
	if gotCodes != "11 11.01 11.01.02 11.01.02.2001 11.01.02.2018 12" {
		t.Fatalf("the fixture after the diff's down holds %s — want 11 11.01 11.01.02 11.01.02.2001 11.01.02.2018 12",
			gotCodes)
	}

	// 5. A removed code still used: no column holds a region code yet; then one table's two columns do.
	d := diffRegions(old, next)

	uses, columns, err := removedRegionCodesInUse(ctx, db, d.Removed)
	if err != nil || columns != 0 || len(uses) != 0 {
		t.Fatalf("before any address table: %d columns, uses %v (%v) — want none", columns, uses, err)
	}

	_, err = db.ExecContext(ctx, `CREATE TABLE probe_addresses (id BIGSERIAL PRIMARY KEY, desa_code TEXT NOT NULL,
		kecamatan_code VARCHAR(20) NOT NULL);
		INSERT INTO probe_addresses (desa_code, kecamatan_code) VALUES
			('11.01.02.2001', '11.01.02'), ('11.01.02.2001', '11.01.01'), ('11.01.01.2001', '11.01.01')`)
	if err != nil {
		t.Fatal(err)
	}

	uses, columns, err = removedRegionCodesInUse(ctx, db, d.Removed)
	if err != nil {
		t.Fatal(err)
	}

	got := fmt.Sprint(uses)
	if columns != 2 || got != "[{public.probe_addresses desa_code 2} {public.probe_addresses kecamatan_code 1}]" {
		t.Fatalf("the removed codes in use: %d columns, %s — want 2 columns, desa_code 2 and kecamatan_code 1", columns, got)
	}
}
