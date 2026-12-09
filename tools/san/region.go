package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/urfave/cli/v3"
)

// The pinned upstream sources for region_service's reference data (#113).
//
// Indonesia's administrative regions come from the Kemendagri-official, actively maintained pair by
// cahya dsn (MIT): `wilayah` (the regions) and `wilayah_kodepos` (the postcodes). Same maintainer,
// same 10-digit kode wilayah key, so a kode pos joins cleanly onto its desa row instead of being
// name-matched. External reference data — no clean-slate conflict.
//
// PINNED BY COMMIT SHA, never a branch: `master` moves whenever the government revises the wilayah
// (roughly yearly), and an unpinned fetch would silently change the seed under us. Bumping the
// edition is a deliberate act — change the SHA, re-run, review the diff.
const (
	wilayahSourceRepo = "cahyadsn/wilayah"
	wilayahSourcePath = "db/wilayah.sql"
	wilayahSourceSHA  = "d68e8d5516f969d1905d0b2940f20034becb0db7"

	kodeposSourceRepo = "cahyadsn/wilayah_kodepos"
	kodeposSourcePath = "db/wilayah_kodepos.sql"
	kodeposSourceSHA  = "e007157ccd3b3fdade7277245a35cd9d89fbf15a"

	// The edition BOTH pinned dumps declare in their own header. (The #112 plan cites
	// "300.2.2-2430/2025"; upstream ships this one, and its volume matches the plan's counts.)
	kepmendagriEdition = "Kepmendagri No 300.2.2-2138 Tahun 2025"
)

var (
	// A wilayah tuple: ('11.01.02.2018','Pasi Kuala Ba''u').
	//
	// The name may contain a DOUBLED single quote — SQL's escape for an apostrophe. 475 rows do
	// ("Ba''u", "Tanose''o", …). A name pattern of [^']* silently DROPS every one of them, which is
	// why the alternation below allows '' explicitly, and why parseWilayah cross-checks its row
	// count against the number of tuple lines.
	wilayahTuple = regexp.MustCompile(`\('([0-9.]+)','((?:[^']|'')*)'\)`)

	// A kodepos tuple: ('11.01.01.2001', '23773') — note the space, and that the code may be blank.
	kodeposTuple = regexp.MustCompile(`\('([0-9.]+)',\s*'([0-9]*)'\)`)

	// Every data line in these dumps starts a tuple. Counting these is how we prove the tuple regex
	// above didn't skip anything.
	tupleLine = regexp.MustCompile(`(?m)^\(`)
)

// region is one administrative row on its way to the CSV.
type region struct {
	Code       string
	ParentCode string // empty for a provinsi
	Level      int    // 1=provinsi 2=kabupaten/kota 3=kecamatan 4=desa/kelurahan
	Name       string
	KodePos    string // level 4 only, may be empty where the source has none
}

// defaultRegionSeedPath is where the checked-in seed lives, resolved against the REPO ROOT rather
// than the working directory — so `san region load-seed` finds it wherever it is run from.
//
// It returns "" when the checkout cannot be located, which the flag layer turns into a required
// --file rather than an error at construction time: a --help must not fail because somebody ran
// the binary from outside a checkout.
func defaultRegionSeedPath() string {
	root, err := servicesRoot()
	if err != nil {
		return ""
	}

	return filepath.Join(root, "region_service", "db_migrations", "seed", "regions.csv")
}

// regionSeedMigrationName is region_service's generated migration holding every region of the first edition
// (the-regions-are-seeded-by-a-migration): `build-seed` writes it, nothing else, and nobody edits it by hand. A later
// edition is a diff migration beside it (region_edition.go, a-new-region-edition-is-a-diff-migration).
const regionSeedMigrationName = "00003_seed_regions.sql"

// defaultRegionMigrationPath is where `build-seed` writes the seed migration, resolved against the repository root
// like the CSV. "" when no checkout is found, which leaves the migration unwritten.
func defaultRegionMigrationPath() string {
	root, err := servicesRoot()
	if err != nil {
		return ""
	}

	return filepath.Join(root, "region_service", "db_migrations", regionSeedMigrationName)
}

func regionCommand() *cli.Command {
	return &cli.Command{
		Name:  "region",
		Usage: "region_service reference data (Indonesian wilayah + kode pos)",
		Commands: []*cli.Command{
			{
				Name: "build-seed",
				Usage: "download the PINNED wilayah + kodepos dumps and write the regions CSV seed and the migration " +
					"generated from it (reproducible: same SHAs in, same bytes out) — another edition than the migrations " +
					"hold is written as the next-numbered migration holding only the difference",
				Flags: []cli.Flag{
					&cli.StringFlag{
						Name:  "out",
						Usage: "output CSV path; defaults to the checked-in seed. A relative path is relative to your working directory",
						Value: defaultRegionSeedPath(),
					},
					&cli.StringFlag{
						Name: "migration",
						Usage: "the seed migration; defaults to region_service's " + regionSeedMigrationName + ". Written " +
							"once and never rewritten: another edition goes beside it as the next-numbered " +
							"<n>" + regionDiffMigrationSuffix + " — empty writes the CSV only",
						Value: defaultRegionMigrationPath(),
					},
					&cli.StringFlag{
						Name: "from-csv",
						Usage: "take the edition from this regions CSV (the seed's shape) instead of downloading the pinned " +
							"dumps; it is checked as a download is, then written to --out",
					},
					&cli.StringFlag{
						Name:  "wilayah-sha",
						Usage: "override the pinned cahyadsn/wilayah commit",
						Value: wilayahSourceSHA,
					},
					&cli.StringFlag{
						Name:  "kodepos-sha",
						Usage: "override the pinned cahyadsn/wilayah_kodepos commit",
						Value: kodeposSourceSHA,
					},
				},
				Action: buildRegionSeed,
			},
			{
				Name: "load-seed",
				Usage: "load a regions CSV into a database (idempotent upsert) — region_service's 00003 migration " +
					"already holds the checked-in seed, so this is for a fixture (--replace) or a re-load by hand",
				Flags: []cli.Flag{
					&cli.StringFlag{
						Name:  "file",
						Usage: "path to the generated regions CSV; defaults to the checked-in seed. A relative path is relative to your working directory",
						Value: defaultRegionSeedPath(),
					},
					&cli.BoolFlag{
						Name: "replace",
						Usage: "empty the regions table first, so it holds exactly the file's rows — how a test database swaps the " +
							"migration's whole country for its few fixture rows. Refuses Production",
					},
				},
				Action: loadRegionSeed,
			},
		},
	}
}

// regionInsertBatch is how many rows go in one multi-row INSERT. 1.000 rows x 5 columns = 5.000
// placeholders, comfortably under Postgres's 65.535-parameter ceiling.
const regionInsertBatch = 1000

// loadRegionSeed upserts a regions CSV into `regions`.
//
// Every migrated database already HAS the checked-in seed: region_service's 00003 is generated from the same CSV
// (the-regions-are-seeded-by-a-migration), so on such a database a load of that CSV writes nothing. What this command is
// still for: a test database's fixture (`--replace` — the migration's 91.599 rows out, the fixture's few in), and a
// re-load by hand.
//
// Idempotent: an upsert on the code that skips a row already holding these values, so re-running writes nothing and a
// changed name is updated in place. NOTE: a region REMOVED upstream is not deleted here (without --replace) — a new
// edition's diff migration deletes it (a-new-region-edition-is-a-diff-migration).
func loadRegionSeed(ctx context.Context, cmd *cli.Command) error {
	rows, err := readRegionSeed(cmd.String("file"))
	if err != nil {
		return err
	}

	db, target, err := resolveDatabase(ctx, cmd.String("dsn"))
	if err != nil {
		return err
	}
	defer db.Close()

	return loadRegions(ctx, db, target, rows, cmd.Bool("replace"))
}

// readRegionSeed opens and parses the generated CSV.
func readRegionSeed(path string) ([]region, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("opening seed (run `region build-seed` first): %w", err)
	}
	defer file.Close()

	return readSeedCSV(file)
}

// loadRegions is the work of `region load-seed` on an already-open database — shared with `dev setup` (never
// replacing) and the test templates (replacing: the migration's country out, the fixture in).
func loadRegions(ctx context.Context, db *sql.DB, target string, rows []region, replace bool) error {
	// Emptying the table is a test database's move. Production's address picker reads these rows, so it is refused
	// there outright, as the dev seed is.
	if replace && target == targetProduction {
		return errors.New("region load-seed --replace empties regions — it refuses Production, whose address picker reads them")
	}

	fmt.Printf("loading %d regions into %s\n", len(rows), target)

	started := time.Now()

	// One transaction: a half-loaded country is worse than none, and the self-FK means order matters
	// (the CSV is sorted by code, so parents land before their children). With --replace the emptying is in it too,
	// so a failed load leaves the rows that were there.
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck // rolled back only if Commit did not happen

	if replace {
		var had int

		err = tx.QueryRowContext(ctx, `SELECT count(*) FROM regions`).Scan(&had)
		if err != nil {
			return err
		}

		// TRUNCATE, not DELETE: nothing outside region_service references a region (consumers snapshot, HARD RULE 3),
		// and the self-FK is the table's own, so it empties in one step instead of a cascade per row.
		_, err = tx.ExecContext(ctx, `TRUNCATE regions`)
		if err != nil {
			return err
		}

		fmt.Printf("emptied regions (%d rows)\n", had)
	}

	var written int64

	for start := 0; start < len(rows); start += regionInsertBatch {
		end := min(start+regionInsertBatch, len(rows))

		var n int64

		n, err = insertRegionBatch(ctx, tx, rows[start:end])
		if err != nil {
			return fmt.Errorf("inserting rows %d..%d: %w", start, end, err)
		}

		written += n
	}

	err = tx.Commit()
	if err != nil {
		return err
	}

	fmt.Printf("loaded %d regions in %s — %d written, %d already held these values\n", len(rows),
		time.Since(started).Round(time.Millisecond), written, int64(len(rows))-written)

	return nil
}

// readSeedCSV reads the generated CSV back into region rows, checking the header is the shape this
// loader expects rather than trusting column order.
func readSeedCSV(file io.Reader) ([]region, error) {
	reader := csv.NewReader(file)

	header, err := reader.Read()
	if err != nil {
		return nil, fmt.Errorf("reading seed header: %w", err)
	}

	want := []string{"code", "parent_code", "level", "name", "kode_pos"}
	if strings.Join(header, ",") != strings.Join(want, ",") {
		return nil, fmt.Errorf("seed header is %v, expected %v — regenerate with `region build-seed`", header, want)
	}

	records, err := reader.ReadAll()
	if err != nil {
		return nil, err
	}

	rows := make([]region, 0, len(records))
	for _, r := range records {
		level, convErr := strconv.Atoi(r[2])
		if convErr != nil {
			return nil, fmt.Errorf("kode %q has a non-numeric level %q", r[0], r[2])
		}

		rows = append(rows, region{Code: r[0], ParentCode: r[1], Level: level, Name: r[3], KodePos: r[4]})
	}

	return rows, nil
}

// insertRegionBatch upserts one batch and says how many rows it wrote. Empty parent_code / kode_pos become NULL — "no
// parent" and "no postcode" are absences, not empty strings. A row already holding these values is skipped (the
// WHERE), so a load over the same edition — on a database the seed migration already filled — writes nothing.
func insertRegionBatch(ctx context.Context, tx *sql.Tx, batch []region) (int64, error) {
	values := make([]string, 0, len(batch))
	args := make([]any, 0, len(batch)*5)

	for i, r := range batch {
		base := i * 5
		values = append(values, fmt.Sprintf("($%d,$%d,$%d,$%d,$%d)", base+1, base+2, base+3, base+4, base+5))
		args = append(args, r.Code, nullIfEmpty(r.ParentCode), r.Level, r.Name, nullIfEmpty(r.KodePos))
	}

	query := `
		INSERT INTO regions (code, parent_code, level, name, kode_pos)
		VALUES ` + strings.Join(values, ",") + `
		ON CONFLICT (code) DO UPDATE SET
			parent_code = EXCLUDED.parent_code,
			level       = EXCLUDED.level,
			name        = EXCLUDED.name,
			kode_pos    = EXCLUDED.kode_pos
		WHERE (regions.parent_code, regions.level, regions.name, regions.kode_pos)
			IS DISTINCT FROM (EXCLUDED.parent_code, EXCLUDED.level, EXCLUDED.name, EXCLUDED.kode_pos)`

	res, err := tx.ExecContext(ctx, query, args...)
	if err != nil {
		return 0, err
	}

	return res.RowsAffected()
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}

	return s
}

// buildRegionSeed is the whole pipeline: fetch both pinned dumps (or read --from-csv), parse them, join kode pos onto
// the desa rows, verify the result hangs together, write a deterministic CSV, and generate region_service's migration
// from that CSV — the seed migration when there is none (the-regions-are-seeded-by-a-migration), else the next-numbered
// diff migration for another edition (a-new-region-edition-is-a-diff-migration), else nothing. It is a documented,
// repeatable step — not a one-off manual import.
func buildRegionSeed(ctx context.Context, cmd *cli.Command) error {
	out := cmd.String("out")
	migration := cmd.String("migration")

	regions, postcodes, attached, err := regionEditionSource(ctx, cmd)
	if err != nil {
		return err
	}

	err = validateRegionTree(regions)
	if err != nil {
		return err
	}

	// What the migration takes is decided BEFORE anything is written: a chain of migrations that cannot be read back is
	// refused here, so a refused run leaves the CSV and the migrations as they were.
	var plan regionEditionPlan

	if migration != "" {
		plan, err = planRegionEdition(migration, regions)
		if err != nil {
			return err
		}
	}

	err = writeCSV(out, regions)
	if err != nil {
		return err
	}

	report(regions, postcodes, attached, out)

	if migration == "" {
		return nil
	}

	err = writeRegionMigrationFromCSV(out, migration, plan)
	if err != nil {
		return err
	}

	// A removed code an address or a warehouse still names is said, never a reason to keep it (⚠ my spec).
	reportRemovedRegionCodes(ctx, localDSN(), plan.Diff.Removed)

	return nil
}

// regionEditionSource is the edition `build-seed` writes: the pinned dumps downloaded and joined, or --from-csv read
// back (sorted by code, as the CSV is written). postcodes is nil for a CSV — its kode pos is already on its rows.
func regionEditionSource(ctx context.Context, cmd *cli.Command) ([]region, map[string]string, int, error) {
	fromCSV := cmd.String("from-csv")

	if fromCSV != "" {
		fmt.Printf("region seed — from %s\n", fromCSV)

		regions, err := readRegionSeed(fromCSV)
		if err != nil {
			return nil, nil, 0, err
		}

		sort.Slice(regions, func(i, j int) bool { return regions[i].Code < regions[j].Code })

		attached := 0

		for _, r := range regions {
			if r.Level == 4 && r.KodePos != "" {
				attached++
			}
		}

		return regions, nil, attached, nil
	}

	wilayahSHA := cmd.String("wilayah-sha")
	kodeposSHA := cmd.String("kodepos-sha")

	fmt.Printf("region seed — %s\n", kepmendagriEdition)
	fmt.Printf("  wilayah  %s@%s\n", wilayahSourceRepo, wilayahSHA[:12])
	fmt.Printf("  kodepos  %s@%s\n", kodeposSourceRepo, kodeposSHA[:12])

	wilayahSQL, err := fetchRaw(ctx, wilayahSourceRepo, wilayahSHA, wilayahSourcePath)
	if err != nil {
		return nil, nil, 0, fmt.Errorf("fetching wilayah: %w", err)
	}

	kodeposSQL, err := fetchRaw(ctx, kodeposSourceRepo, kodeposSHA, kodeposSourcePath)
	if err != nil {
		return nil, nil, 0, fmt.Errorf("fetching kodepos: %w", err)
	}

	regions, err := parseWilayah(wilayahSQL)
	if err != nil {
		return nil, nil, 0, err
	}

	postcodes, err := parseKodepos(kodeposSQL)
	if err != nil {
		return nil, nil, 0, err
	}

	attached := attachKodePos(regions, postcodes)

	return regions, postcodes, attached, nil
}

// writeRegionMigrationFromCSV plans the migration from the CSV AS WRITTEN — read back, exactly as
// TestRegionSeedMigrationIsTheCSVInTheTree reads the checked-in file — and writes it, once. want is what the same rows
// planned before the CSV was written: the two must agree, or the CSV did not round-trip.
func writeRegionMigrationFromCSV(csvPath, migration string, want regionEditionPlan) error {
	rows, err := readRegionSeed(csvPath)
	if err != nil {
		return err
	}

	plan, err := planRegionEdition(migration, rows)
	if err != nil {
		return err
	}

	if plan.Path != want.Path || !bytes.Equal(plan.Body, want.Body) {
		return fmt.Errorf("%s does not read back as the rows it was written from — the migration is not written", csvPath)
	}

	written, err := writeRegionEdition(plan)
	if err != nil {
		return err
	}

	switch {
	case plan.Path == "":
		fmt.Printf("unchanged — the migrations (%s) already hold this edition, %d rows; no migration written\n",
			strings.Join(plan.Chain, ", "), plan.Held)
	case plan.Seed && !written:
		fmt.Printf("%s unchanged — it already holds this CSV (%d bytes)\n", plan.Path, len(plan.Body))
	case plan.Seed:
		fmt.Printf("wrote %s (%d bytes)\n", plan.Path, len(plan.Body))
	default:
		fmt.Printf("\na new edition: the migrations (%s) hold %d rows; this one adds %d, changes %d, removes %d\n",
			strings.Join(plan.Chain, ", "), plan.Held, len(plan.Diff.Added), len(plan.Diff.Changed),
			len(plan.Diff.Removed))
		fmt.Printf("wrote %s (%d bytes)\n", plan.Path, len(plan.Body))
	}

	return nil
}

// regionMigrationBatch is how many rows one generated INSERT — and one DELETE of the down — carries: the loader's
// batch, so every statement stays a few tens of KB and the file one row per line.
const regionMigrationBatch = regionInsertBatch

// renderRegionMigration is region_service's seed migration for these rows (the-regions-are-seeded-by-a-migration) —
// generated, never hand-edited. Deterministic: the rows come sorted by code (the CSV's order) and nothing else goes in,
// so the same CSV renders the same bytes on every machine.
//
//	Up    batched INSERT … ON CONFLICT (code) DO UPDATE, skipping a row that already holds these values — a database
//	      `region load-seed` already filled changes nothing
//	Down  deletes exactly the codes the Up inserts, children first (a child's code extends its parent's, so it sorts
//	      after it: the codes walked backwards); 00001's down still drops the table
func renderRegionMigration(rows []region) ([]byte, error) {
	levels := map[int]int{}
	withKodePos := 0

	for _, r := range rows {
		levels[r.Level]++

		if r.KodePos != "" {
			withKodePos++
		}
	}

	var b bytes.Buffer

	fmt.Fprintf(&b, "-- Code generated by `%s` from db_migrations/seed/regions.csv. DO NOT EDIT.\n", regionBuildSeedCommand)
	b.WriteString("--\n")
	fmt.Fprintf(&b, "-- Every region of the seed CSV: %d rows — %d provinsi, %d kabupaten/kota, %d kecamatan, %d desa/kelurahan\n",
		len(rows), levels[1], levels[2], levels[3], levels[4])
	fmt.Fprintf(&b, "-- (%d with a kode pos). Generated, never hand-edited: it is what the command above writes for that CSV,\n",
		withKodePos)
	b.WriteString("-- byte for byte (tools/san TestRegionSeedMigrationIsTheCSVInTheTree). A NEW edition of the regions is a\n")
	b.WriteString("-- NEW migration, the next number; this one never changes once applied\n")
	b.WriteString("-- (the-regions-are-seeded-by-a-migration, docs/technical/development/workflow_decision.md).\n")
	b.WriteString("--\n")
	b.WriteString("-- Up: batched INSERT ... ON CONFLICT (code) DO UPDATE that skips a row already holding these values, so a\n")
	b.WriteString("-- database whose rows `san region load-seed` loaded before this migration existed changes nothing.\n")
	b.WriteString("-- Down: deletes exactly the codes inserted here, children first. 00001's down still drops the table.\n")
	b.WriteString("\n-- +goose Up\n")

	for start := 0; start < len(rows); start += regionMigrationBatch {
		end := min(start+regionMigrationBatch, len(rows))

		b.WriteString("-- +goose StatementBegin\n")
		b.WriteString("INSERT INTO regions (code, parent_code, level, name, kode_pos) VALUES\n")

		for i, r := range rows[start:end] {
			code, err := sqlLiteral(r.Code)
			if err != nil {
				return nil, err
			}

			parent, err := sqlLiteralOrNull(r.ParentCode)
			if err != nil {
				return nil, err
			}

			name, err := sqlLiteral(r.Name)
			if err != nil {
				return nil, err
			}

			kodePos, err := sqlLiteralOrNull(r.KodePos)
			if err != nil {
				return nil, err
			}

			sep := ","
			if i == end-start-1 {
				sep = ""
			}

			fmt.Fprintf(&b, "(%s,%s,%d,%s,%s)%s\n", code, parent, r.Level, name, kodePos, sep)
		}

		b.WriteString("ON CONFLICT (code) DO UPDATE SET\n")
		b.WriteString("    parent_code = EXCLUDED.parent_code,\n")
		b.WriteString("    level       = EXCLUDED.level,\n")
		b.WriteString("    name        = EXCLUDED.name,\n")
		b.WriteString("    kode_pos    = EXCLUDED.kode_pos\n")
		b.WriteString("WHERE (regions.parent_code, regions.level, regions.name, regions.kode_pos)\n")
		b.WriteString("    IS DISTINCT FROM (EXCLUDED.parent_code, EXCLUDED.level, EXCLUDED.name, EXCLUDED.kode_pos);\n")
		b.WriteString("-- +goose StatementEnd\n")
	}

	b.WriteString("\n-- +goose Down\n")

	for start := len(rows); start > 0; start -= regionMigrationBatch {
		end := max(start-regionMigrationBatch, 0)

		b.WriteString("-- +goose StatementBegin\n")
		b.WriteString("DELETE FROM regions WHERE code IN (\n")

		for i := start - 1; i >= end; i-- {
			code, err := sqlLiteral(rows[i].Code)
			if err != nil {
				return nil, err
			}

			sep := ","
			if i == end {
				sep = ""
			}

			fmt.Fprintf(&b, "%s%s\n", code, sep)
		}

		b.WriteString(");\n")
		b.WriteString("-- +goose StatementEnd\n")
	}

	return b.Bytes(), nil
}

// regionBuildSeedCommand is the command the generated migration names as its author.
const regionBuildSeedCommand = "go run ./tools/san region build-seed"

// sqlLiteral quotes s as a standard SQL string, a quote doubled (475 names carry an apostrophe). A value that could
// break the file's one-row-per-line shape (a line break, a NUL) is refused rather than written.
func sqlLiteral(s string) (string, error) {
	if strings.ContainsAny(s, "\r\n\x00") {
		return "", fmt.Errorf("region value %q holds a line break or a NUL — the seed migration cannot carry it", s)
	}

	return "'" + strings.ReplaceAll(s, "'", "''") + "'", nil
}

// sqlLiteralOrNull is sqlLiteral with "" as NULL — the CSV's empty parent_code and kode_pos, as the loader reads them.
func sqlLiteralOrNull(s string) (string, error) {
	if s == "" {
		return "NULL", nil
	}

	return sqlLiteral(s)
}

// checkRegionMigration refuses a seed migration already in the tree that holds something else: a migration never
// changes once applied, so a different CSV is a NEW edition — the next number, planRegionEdition's diff — never an edit
// of this file. Line endings are not content (this checkout converts LF to CRLF on checkout).
func checkRegionMigration(path string, body []byte) error {
	existing, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}

	if err != nil {
		return err
	}

	if bytes.Equal(bytes.ReplaceAll(existing, []byte("\r\n"), []byte("\n")), body) {
		return nil
	}

	return fmt.Errorf("%s already holds another edition of the regions — a migration never changes once applied, so "+
		"a new edition is a NEW migration (the next number, holding only the difference: "+
		"a-new-region-edition-is-a-diff-migration). Nothing was written", path)
}

// writeRegionMigration writes the seed migration unless the same bytes are already there (false: unchanged).
func writeRegionMigration(path string, body []byte) (bool, error) {
	err := checkRegionMigration(path, body)
	if err != nil {
		return false, err
	}

	_, statErr := os.Stat(path)
	if statErr == nil {
		return false, nil
	}

	err = os.MkdirAll(filepath.Dir(path), 0o755)
	if err != nil {
		return false, err
	}

	err = os.WriteFile(path, body, 0o644)
	if err != nil {
		return false, err
	}

	return true, nil
}

// fetchRaw pulls one file at an exact commit from raw.githubusercontent.
func fetchRaw(ctx context.Context, repo, sha, path string) ([]byte, error) {
	url := fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/%s", repo, sha, path)

	reqCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET %s: %s", url, resp.Status)
	}

	return io.ReadAll(resp.Body)
}

// parseWilayah turns the MySQL dump into region rows. The level and the parent are DERIVED from the
// dotted kode ("11" → "11.01" → "11.01.01" → "11.01.01.2001"), which is the whole reason the single
// self-referential table (§4.2 option A) is a near-verbatim load of this source.
func parseWilayah(sql []byte) ([]region, error) {
	matches := wilayahTuple.FindAllSubmatch(sql, -1)

	regions := make([]region, 0, len(matches))
	for _, m := range matches {
		code := string(m[1])
		level := strings.Count(code, ".") + 1

		if level < 1 || level > 4 {
			return nil, fmt.Errorf("kode %q has %d segments — expected 1..4", code, level)
		}

		parent := ""
		if idx := strings.LastIndex(code, "."); idx >= 0 {
			parent = code[:idx]
		}

		regions = append(regions, region{
			Code:       code,
			ParentCode: parent,
			Level:      level,
			// '' is SQL's escaped apostrophe — restore it.
			Name: strings.ReplaceAll(string(m[2]), "''", "'"),
		})
	}

	// The load-bearing check: every tuple line must have produced a row. If upstream changes how it
	// quotes a name, this fails LOUDLY rather than quietly seeding a country with holes in it.
	if lines := len(tupleLine.FindAll(sql, -1)); lines != len(regions) {
		return nil, fmt.Errorf(
			"parsed %d wilayah rows but the dump has %d tuple lines — the tuple regex is dropping rows",
			len(regions), lines,
		)
	}

	// Sorting by code is what makes the CSV deterministic, and it emits parents before children.
	sort.Slice(regions, func(i, j int) bool { return regions[i].Code < regions[j].Code })

	return regions, nil
}

// parseKodepos maps the 10-digit desa kode to its (best-effort, one-per-desa) postcode.
func parseKodepos(sql []byte) (map[string]string, error) {
	matches := kodeposTuple.FindAllSubmatch(sql, -1)

	postcodes := make(map[string]string, len(matches))
	for _, m := range matches {
		code, pos := string(m[1]), string(m[2])
		if pos == "" {
			continue
		}

		postcodes[code] = pos
	}

	if len(postcodes) == 0 {
		return nil, fmt.Errorf("no kodepos rows parsed — the dump format changed")
	}

	return postcodes, nil
}

// attachKodePos joins the postcodes onto the desa (level-4) rows and reports how many landed.
func attachKodePos(regions []region, postcodes map[string]string) int {
	attached := 0

	for i := range regions {
		if regions[i].Level != 4 {
			continue
		}

		if pos, ok := postcodes[regions[i].Code]; ok {
			regions[i].KodePos = pos
			attached++
		}
	}

	return attached
}

// validateRegionTree proves the tree hangs together before it is written: every non-provinsi row's parent must
// exist, and be exactly one level up. A seed with an orphan is a picker that dead-ends.
func validateRegionTree(regions []region) error {
	byCode := make(map[string]region, len(regions))
	for _, r := range regions {
		if _, dup := byCode[r.Code]; dup {
			return fmt.Errorf("duplicate kode %q", r.Code)
		}

		byCode[r.Code] = r
	}

	for _, r := range regions {
		if r.Level == 1 {
			if r.ParentCode != "" {
				return fmt.Errorf("provinsi %q has parent %q", r.Code, r.ParentCode)
			}

			continue
		}

		parent, ok := byCode[r.ParentCode]
		if !ok {
			return fmt.Errorf("kode %q references a parent %q that does not exist", r.Code, r.ParentCode)
		}

		if parent.Level != r.Level-1 {
			return fmt.Errorf(
				"kode %q (level %d) has parent %q at level %d", r.Code, r.Level, parent.Code, parent.Level,
			)
		}
	}

	return nil
}

// writeCSV emits code,parent_code,level,name,kode_pos with a header — the shape #114's migration
// COPYs in. Empty string means NULL (no parent / no postcode).
func writeCSV(out string, regions []region) error {
	err := os.MkdirAll(filepath.Dir(out), 0o755)
	if err != nil {
		return err
	}

	file, err := os.Create(out)
	if err != nil {
		return err
	}
	defer file.Close()

	writer := csv.NewWriter(file)

	err = writer.Write([]string{"code", "parent_code", "level", "name", "kode_pos"})
	if err != nil {
		return err
	}

	for _, r := range regions {
		err = writer.Write([]string{r.Code, r.ParentCode, strconv.Itoa(r.Level), r.Name, r.KodePos})
		if err != nil {
			return err
		}
	}

	writer.Flush()

	return writer.Error()
}

func report(regions []region, postcodes map[string]string, attached int, out string) {
	levels := map[int]int{}
	for _, r := range regions {
		levels[r.Level]++
	}

	desa := levels[4]

	fmt.Printf("\n  provinsi        %6d\n", levels[1])
	fmt.Printf("  kabupaten/kota  %6d\n", levels[2])
	fmt.Printf("  kecamatan       %6d\n", levels[3])
	fmt.Printf("  desa/kelurahan  %6d\n", desa)
	fmt.Printf("  total           %6d\n", len(regions))
	if postcodes == nil {
		fmt.Printf("\n  kode pos: %d of %d desa; %d desa have none\n", attached, desa, desa-attached)
	} else {
		fmt.Printf("\n  kode pos: %d of %d desa (%d source rows); %d desa have none\n",
			attached, desa, len(postcodes), desa-attached)
	}
	fmt.Printf("\nwrote %s\n", out)
}
