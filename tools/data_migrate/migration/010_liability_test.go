package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
)

// fakeTeamSideload answers from a map: the old teams by id, nil for one the old database lacks.
type fakeTeamSideload map[uint]*old_model.Team

func (f fakeTeamSideload) GetByID(id uint) (*old_model.Team, error) {
	team, ok := f[id]
	if !ok {
		return nil, nil
	}

	copied := *team

	return &copied, nil
}

// Each old team pair's unpaid invoices are kept in step in Team Balance as system adjustments, netted per pair and
// posted as the difference: an invoice paid in the old system takes the debt back down, a pair paid off comes back
// to 0, and what revamp itself posted is never touched. A pair waits for a team not migrated yet; the root team, a
// deleted team and one the old database lacks are skipped.
func TestMigrateLiabilities(t *testing.T) {
	db := san_testdb.Pool(t)
	revamp := san_testdb.DB(t)
	ctx := context.Background()

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	tag := hex.EncodeToString(buf)
	schema := "dmt_" + tag

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	exec := func(target *gorm.DB, sql string, args ...any) {
		t.Helper()

		err := target.Exec(sql, args...).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	// Team codes are unique in the whole test database: each carries the tag.
	w1, s1, s2 := "W1"+tag, "S1"+tag, "S2"+tag

	teams := fakeTeamSideload{
		1: {ID: 1, Type: "warehouse", Name: "Gudang Satu", TeamCode: w1},
		2: {ID: 2, Type: "selling", Name: "Toko Satu", TeamCode: s1},
		3: {ID: 3, Type: "selling", Name: "Toko Dua", TeamCode: s2},
		4: {ID: 4, Type: "selling", Name: "Toko Lama", TeamCode: "D" + tag, Deleted: true},
		5: {ID: 5, Type: "root", Name: "Root", TeamCode: "R" + tag},
	}

	exec(db, `CREATE SCHEMA `+schema)
	exec(db, `CREATE TABLE `+schema+`.invoices (id bigint PRIMARY KEY, from_team_id bigint, to_team_id bigint, status text, amount numeric)`)
	exec(db, `INSERT INTO `+schema+`.invoices VALUES
		(1, 2, 1, 'not_paid', 100000),
		(2, 2, 1, 'not_paid', 50000),
		(3, 1, 2, 'not_paid', 30000.25),
		(4, 2, 1, 'paid', 999999),
		(5, 3, 1, 'not_paid', 70000),
		(6, 4, 1, 'not_paid', 10000),
		(7, 5, 2, 'not_paid', 5000),
		(8, 99, 1, 'not_paid', 1000),
		(9, 2, 1, 'not_final', 777),
		(10, NULL, 1, 'not_paid', 333)`)

	// The new system: Gudang Satu and Toko Satu migrated, Toko Dua not yet.
	const newW1, newS1, newS2 = 990001, 990002, 990003

	exec(revamp, `INSERT INTO teams (id, type, name, team_code) VALUES (?, 'warehouse', 'Gudang Satu', ?), (?, 'selling', 'Toko Satu', ?)`,
		newW1, w1, newS1, s1)

	// Revamp's own movement between the pair: an order fee Toko Satu owes. The sync never touches it.
	_, err := liability_v1.NewService(revamp, nil, nil, nil).PostEntry(ctx, revamp, liability_v1.Posting{
		DebtorTeamID: newS1, CreditorTeamID: newW1, Amount: 20000,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 1, ActorID: 9,
	})
	if err != nil {
		t.Fatalf("posting revamp's own order fee: %v", err)
	}

	query := liabilitiesQuery
	liabilitiesQuery.Name = schema + ".migrate_liabilities"
	liabilitiesQuery.Query = strings.NewReplacer(" invoices ", " "+schema+".invoices ").Replace(query.Query)
	t.Cleanup(func() { liabilitiesQuery = query })

	const rootID = 7

	run := func() error {
		return migrateLiabilities(ctx, db, revamp, teams, rootID)
	}

	// adjustments is every system adjustment posted, as "<debtor> owes <creditor> <amount> #<number>", oldest first,
	// each checked for root as its actor, stamped as an override.
	adjustments := func() []string {
		t.Helper()

		var rows []struct {
			TeamID         uint64
			CounterpartyID uint64
			Amount         float64
			SourceID       uint64
			ActorID        uint64
			IsOverride     bool
		}

		// The creditor's leg (positive) names both sides.
		err := revamp.Raw(`SELECT team_id, counterparty_id, amount, source_id, actor_id, is_override FROM liability_logs
			WHERE source_type = 'system_adjustment' AND amount > 0 AND team_id BETWEEN 990001 AND 990003 ORDER BY id`).
			Scan(&rows).Error
		if err != nil {
			t.Fatal(err)
		}

		got := []string{}

		for _, row := range rows {
			if row.ActorID != rootID || !row.IsOverride {
				t.Errorf("adjustment #%d posted by %d (override %v), want root %d as an override", row.SourceID, row.ActorID, row.IsOverride, rootID)
			}

			got = append(got, fmt.Sprintf("%d owes %d %.2f #%d", row.CounterpartyID, row.TeamID, row.Amount, row.SourceID))
		}

		return got
	}

	// balance is what `team` is owed by `other` — all causes.
	balance := func(team, other uint64) float64 {
		t.Helper()

		var b float64

		err := revamp.Raw(`SELECT coalesce(sum(balance), 0) FROM liability_balances WHERE team_id = ? AND counterparty_id = ?`, team, other).Scan(&b).Error
		if err != nil {
			t.Fatal(err)
		}

		return b
	}

	acked := func() int64 {
		t.Helper()

		var n int64

		err := db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_liabilities_view_track`).Scan(&n).Error
		if err != nil {
			t.Fatal(err)
		}

		return n
	}

	check := func(step string, want []string, wantAcked int64) {
		t.Helper()

		got := adjustments()
		if strings.Join(got, " | ") != strings.Join(want, " | ") {
			t.Errorf("%s: system adjustments\n got %v\nwant %v", step, got, want)
		}

		if n := acked(); n != wantAcked {
			t.Errorf("%s: %d rows acknowledged, want %d", step, n, wantAcked)
		}
	}

	// 1. Toko Satu owes Gudang Satu 150.000 and is owed 30.000,25 back: one adjustment, the net. The paid and not-final
	//    invoices count for nothing. Toko Dua's debt waits (not migrated); the deleted team's, the root team's and the
	//    unknown team's are skipped (acked); a row with no team never enters the query.
	err = run()
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	want := []string{"990002 owes 990001 119999.75 #1"}
	check("first run", want, 5)

	if b := balance(newW1, newS1); b != 139999.75 {
		t.Errorf("first run: Gudang Satu is owed %.2f by Toko Satu, want 139999.75 (the order fee 20.000 + the old debt)", b)
	}

	// 2. Nothing changed: nothing posted.
	err = run()
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	check("second run", want, 5)

	// 3. An invoice paid in the old system: the debt comes down by it — Gudang Satu gives 50.000 back.
	exec(db, `UPDATE `+schema+`.invoices SET status = 'paid' WHERE id = 2`)

	err = run()
	if err != nil {
		t.Fatalf("run after a payment: %v", err)
	}

	want = append(want, "990001 owes 990002 50000.00 #2")
	check("run after a payment", want, 5)

	// 4. Toko Satu's side paid off: only Gudang Satu's 30.000,25 is left, so the pair turns round.
	exec(db, `UPDATE `+schema+`.invoices SET status = 'paid' WHERE id = 1`)

	err = run()
	if err != nil {
		t.Fatalf("run after the side paid off: %v", err)
	}

	want = append(want, "990001 owes 990002 100000.00 #3")
	check("run after the side paid off", want, 4)

	if b := balance(newW1, newS1); b != -10000.25 {
		t.Errorf("after the side paid off: Gudang Satu is owed %.2f by Toko Satu, want -10000.25 (it owes 30.000,25 less the order fee)", b)
	}

	// 5. Toko Dua migrated: its waiting debt comes in.
	exec(revamp, `INSERT INTO teams (id, type, name, team_code) VALUES (?, 'selling', 'Toko Dua', ?)`, newS2, s2)

	err = run()
	if err != nil {
		t.Fatalf("run after Toko Dua migrated: %v", err)
	}

	want = append(want, "990003 owes 990001 70000.00 #1")
	check("run after Toko Dua migrated", want, 5)

	// 6. The pair paid off entirely: its adjustments come back to 0, and only revamp's order fee is left.
	exec(db, `UPDATE `+schema+`.invoices SET status = 'paid' WHERE id = 3`)

	err = run()
	if err != nil {
		t.Fatalf("run after the pair paid off: %v", err)
	}

	want = append(want, "990002 owes 990001 30000.25 #4")
	check("run after the pair paid off", want, 4)

	if b := balance(newW1, newS1); b != 20000 {
		t.Errorf("after the pair paid off: Gudang Satu is owed %.2f by Toko Satu, want 20000 (revamp's order fee only)", b)
	}
}
