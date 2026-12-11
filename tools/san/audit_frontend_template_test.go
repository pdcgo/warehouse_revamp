package main

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// THE TEMPLATE IS ONE DATABASE FOR THE MACHINE (#369). Two checkouts — two card worktrees whose migrations differ —
// take turns building it: whichever runs next must see that the template holds the OTHER one's seed and rebuild it,
// never keep it on the word of its own e2e_report/frontend_audit/template.json. On a real Postgres, against a template
// database of its own — never warehouse_test_audit_tpl, which a live audit may be cloning.
func TestAuditTemplateIsKeptOnlyWhenTheDatabaseHoldsThisCheckoutsSeed(t *testing.T) {
	ctx := context.Background()

	admin, err := adminConn(ctx, "")
	if err != nil {
		t.Skipf("no local Postgres (docker compose up -d): %v", err)
	}

	t.Cleanup(func() { _ = admin.Close() })

	tpl := fmt.Sprintf("warehouse_audit_tpl_test_%d", time.Now().UnixNano())

	drop := func() {
		t.Helper()

		_, err := admin.ExecContext(context.Background(), `DROP DATABASE IF EXISTS "`+tpl+`" WITH (FORCE)`)
		if err != nil {
			t.Fatalf("dropping %s: %v", tpl, err)
		}
	}

	// reset is what `san db reset-test --name <template>` does as a build's first step.
	reset := func() {
		t.Helper()

		drop()

		_, err := admin.ExecContext(ctx, `CREATE DATABASE "`+tpl+`"`)
		if err != nil {
			t.Fatalf("creating %s: %v", tpl, err)
		}
	}

	t.Cleanup(func() {
		_, _ = admin.ExecContext(context.Background(), `DROP DATABASE IF EXISTS "`+tpl+`" WITH (FORCE)`)
	})

	checkout := func(migration string) (string, string) {
		t.Helper()

		root := t.TempDir()
		writeFile(t, filepath.Join(root, "backend", "services", "team_service", "db_migrations", "00001_teams.sql"),
			migration)

		fp, err := auditTemplateFingerprint(root)
		if err != nil {
			t.Fatal(err)
		}

		return root, fp
	}

	rootA, fpA := checkout("CREATE TABLE teams ();\n")
	rootB, fpB := checkout("CREATE TABLE teams (code text);\n")

	if fpA == fpB {
		t.Fatal("the two checkouts' fingerprints are the same — the test proves nothing")
	}

	// build is a finished template build: the database made afresh, the seed's ids recorded. The seller's username
	// carries a quote, as a name can.
	build := func(root, fp string, product uint64) {
		t.Helper()

		reset()

		state := &auditTemplateState{Fingerprint: fp, Built: time.Now(), Root: root, Counts: map[string]int{"products": 1},
			IDs: &auditSeedIDs{Products: []uint64{product}, Users: map[string]string{"seller": "o'brien_" + fp}}}

		err := recordAuditTemplate(ctx, root, tpl, state)
		if err != nil {
			t.Fatal(err)
		}
	}

	kept := func(root, fp string) (bool, *auditTemplateState, string) {
		t.Helper()

		ok, state, why, err := auditTemplateDecision(ctx, root, tpl, fp)
		if err != nil {
			t.Fatal(err)
		}

		return ok, state, why
	}

	// B builds the template and keeps it on its next run.
	build(rootB, fpB, 7)

	ok, held, why := kept(rootB, fpB)
	if !ok || held.IDs.Products[0] != 7 {
		t.Fatalf("B's own build is not kept with its ids: kept %v, why %q, state %+v", ok, why, held)
	}

	// A rebuilds it with its own migrations and seed.
	build(rootA, fpA, 9)

	// B runs next: its template.json still says fpB — the database holds A's seed.
	ok, held, why = kept(rootB, fpB)
	if ok {
		t.Fatalf("B keeps the template A rebuilt — it would measure on A's seed (B's ids %+v)", held.IDs)
	}

	if !strings.Contains(why, fpA) || !strings.Contains(why, fpB) {
		t.Fatalf("the rebuild's reason names neither what the template holds nor this checkout's fingerprint: %q", why)
	}

	// A keeps it, with A's ids — the ones the seed made in THIS database.
	ok, held, why = kept(rootA, fpA)
	if !ok || held.IDs.Products[0] != 9 || held.IDs.Users["seller"] != "o'brien_"+fpA {
		t.Fatalf("A's own build is not kept with its ids: kept %v, why %q, state %+v", ok, why, held)
	}

	if line := auditTemplateBuilt(held, rootA); !strings.Contains(line, "by this checkout") {
		t.Fatalf("the kept line does not say this checkout built it: %q", line)
	}

	if line := auditTemplateBuilt(held, rootB); !strings.Contains(line, filepath.ToSlash(rootA)) {
		t.Fatalf("the kept line does not name the checkout that built it: %q", line)
	}

	// A build cut short: `db reset-test` made the database afresh, and the seed never finished.
	reset()

	ok, _, _ = kept(rootA, fpA)
	if ok {
		t.Fatal("A keeps a template whose build never finished")
	}

	// A comment that is not a finished build's state: a bare fingerprint, or a state without the seed's ids.
	for _, comment := range []string{fpA, `{"fingerprint":"` + fpA + `"}`} {
		_, err = admin.ExecContext(ctx, `COMMENT ON DATABASE "`+tpl+`" IS '`+comment+`'`)
		if err != nil {
			t.Fatal(err)
		}

		ok, _, _ = kept(rootA, fpA)
		if ok {
			t.Fatalf("A keeps a template whose comment %q is no finished build", comment)
		}
	}

	// Gone.
	drop()

	ok, _, why = kept(rootA, fpA)
	if ok || !strings.Contains(why, "gone") {
		t.Fatalf("a template database that is gone: kept %v, why %q", ok, why)
	}
}
